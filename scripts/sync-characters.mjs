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
  characters.push({
    id: r.slug, number: r.number, stem, title: r.title, name: r.name, rarity: r.rarity, origin: !!r.origin,
    lore: ch.lore, abilities: ch.abilities, stats: ch.stats,
    art: { html: `characters/${stem}/art.html`, png: `characters/${stem}/portrait.jpg` },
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
