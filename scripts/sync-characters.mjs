// Pull released characters from the NaaNime-Collection repo into the game, read-only.
// usage: node scripts/sync-characters.mjs [path to NaaNime-Collection checkout]   (default ../naanime-collection)
//
// Writes:
//   src/content/collection.json        character data + collection/contract settings (generated, do not edit)
//   public/characters/<NNN-slug>/      art.html (live NFT art, + a message listener so the game can drive it),
//                                      portrait.jpg (1024). The 12 MB wallet GIFs stay in the collection.
// The game never writes back into the collection repo.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COL = resolve(process.argv[2] || join(ROOT, '..', 'naanime-collection'));
if (!existsSync(join(COL, 'release.json'))) { console.error(`not a NaaNime-Collection checkout: ${COL}`); process.exit(1); }

const rel = JSON.parse(readFileSync(join(COL, 'release.json'), 'utf8'));
const C = rel.collection;

// Lets the game set the art state (rest / power / second) — the NFT file itself stays untouched.
const BRIDGE = `<style>#hint{display:none!important}</style><script>addEventListener('message',function(e){var d=e.data||{};if(d.naanime==='level'&&typeof setLevel==='function')setLevel(d.level);if(d.naanime==='double'&&typeof double==='function')double();if(d.naanime==='single'&&typeof single==='function')single();});</script>`;

const characters = [];
for (const r of rel.releases) {
  const stem = `${String(r.number).padStart(3, '0')}-${r.slug}`;
  const ch = JSON.parse(readFileSync(join(COL, 'characters', `${stem}.json`), 'utf8'));
  const out = join(ROOT, 'public', 'characters', stem);
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const html = readFileSync(join(COL, 'docs', 'media', `${stem}.html`), 'utf8');
  writeFileSync(join(out, 'art.html'), html.replace('</body>', BRIDGE + '</body>'));
  // 1024 portrait for cards (the 2048 still is more than a phone needs)
  execFileSync('python3', ['-c', `from PIL import Image; Image.open(r'${join(COL, 'docs', 'media', `${stem}.png`)}').convert('RGB').resize((1024,1024), Image.LANCZOS).save(r'${join(out, 'portrait.jpg')}', quality=88)`]);
  // Transparent full-body cut-out for cinematic scenes, from the render sources (x8 art + figure matte).
  const SRC = { 'kurogane-rai': ['x8_eyes.png', 'matte.png'], 'amane-sora': ['x8_ink.png', 'rocks-x8/matte.png'] }[r.slug];
  let cutout = null;
  if (SRC && existsSync(join(COL, 'source', stem, SRC[0]))) {
    execFileSync('python3', ['-c', `
from PIL import Image, ImageFilter
im = Image.open(r'${join(COL, 'source', stem, SRC[0])}').convert('RGB')
m = Image.open(r'${join(COL, 'source', stem, SRC[1])}').convert('L').point(lambda v: 0 if v > 127 else 255).filter(ImageFilter.GaussianBlur(1.2))
im.putalpha(m); bb = m.getbbox(); im = im.crop(bb)
h = 1600; w = round(im.size[0] * h / im.size[1])
im.resize((w, h), Image.LANCZOS).save(r'${join(out, 'cutout.png')}', optimize=True)
`]);
    cutout = `characters/${stem}/cutout.png`;
  }
  // Sora's orbiting stones as sprites for scenes
  if (existsSync(join(COL, 'source', stem, 'rocks-x4', 'props.png'))) {
    execFileSync('python3', ['-c', `
import json
from PIL import Image
a = Image.open(r'${join(COL, 'source', stem, 'rocks-x4', 'props.png')}'); j = json.load(open(r'${join(COL, 'source', stem, 'rocks-x4', 'props.json')}'))
for i, p in enumerate(j['props'][:6]):
    s = a.crop((p['x'], p['y'], p['x'] + p['w'], p['y'] + p['h'])); s.thumbnail((220, 220)); s.save(r'${out}/rock%d.png' % i, optimize=True)
`]);
  }
  characters.push({
    id: r.slug, number: r.number, stem, title: r.title, name: r.name, rarity: r.rarity, origin: !!r.origin,
    lore: ch.lore, abilities: ch.abilities, stats: ch.stats,
    art: { html: `characters/${stem}/art.html`, png: `characters/${stem}/portrait.jpg`, cutout },
    rocks: existsSync(join(out, 'rock0.png')) ? Array.from({ length: 6 }, (_, i) => `characters/${stem}/rock${i}.png`).filter((_, i) => existsSync(join(out, `rock${i}.png`))) : [],
    tokenIds: Array.from({ length: C.editionsPerCharacter }, (_, i) => (r.number - 1) * C.editionsPerCharacter + i + 1),
  });
}

const out = {
  generatedFrom: 'OfficialA1manac/NaaNime-Collection release.json',
  collection: {
    name: C.name, symbol: C.symbol, editionsPerCharacter: C.editionsPerCharacter, totalCharacters: C.totalCharacters,
    founder: C.founder, site: C.externalURL, contract: C.contract || null,
  },
  characters,
};
writeFileSync(join(ROOT, 'src', 'content', 'collection.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`synced ${characters.length} characters from ${COL}`);
