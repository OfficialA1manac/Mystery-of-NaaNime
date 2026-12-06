// Pull released characters from the NaaNime-Collection repo into the game, read-only.
// usage: node scripts/sync-characters.mjs [path to NaaNime-Collection checkout]   (default ../naanime-collection)
//
// Writes:
//   src/content/collection.json        character data + collection/contract settings (generated, do not edit)
//   public/characters/<NNN-slug>/      cutout.png (+ rock sprites) used only inside story scenes.
//                                      NFT images (art page, GIF, stills) are never shown in menus, so they aren't copied.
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


const characters = [];
for (const r of rel.releases) {
  const stem = `${String(r.number).padStart(3, '0')}-${r.slug}`;
  const ch = JSON.parse(readFileSync(join(COL, 'characters', `${stem}.json`), 'utf8'));
  const out = join(ROOT, 'public', 'characters', stem);
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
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
    // Back view for third person: the mirrored silhouette, each row filled with that row's main clothing/hair
    // colour (skin and line art left out), softly shaded. A 2D stand-in until real 3D models exist.
    execFileSync('python3', ['-c', `
import numpy as np
from PIL import Image, ImageFilter
im = Image.open(r'${join(out, 'cutout.png')}').convert('RGBA'); a = np.asarray(im).astype(np.float32)
rgb, al = a[..., :3], a[..., 3]
h, w = al.shape
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
mx, mn = rgb.max(-1), rgb.min(-1)
skin = (r > 150) & (r > g + 12) & (g > b) & (mx - mn > 25) & (mx - mn < 110)
line = mx < 40
use = (al > 200) & ~skin & ~line
out = np.zeros_like(rgb)
last = np.array([40, 40, 50], np.float32)
band = 14
for y in range(h):
    ys = slice(max(0, y - band), min(h, y + band + 1))
    m = use[ys]
    if m.sum() > 20:
        last = np.median(rgb[ys][m], axis=0)
    out[y] = last
# the back of the head is all hair: rows above the shoulders take the hair colour
widths = (al > 128).sum(1)
top = int(np.argmax(widths > 0))
# the neck is the narrowest row between the top of the head and the upper chest
lo, hi = top + int(h * 0.06), top + int(h * 0.24)
shoulder = lo + int(np.argmin(widths[lo:hi])) + int(h * 0.01)
hair = np.median(rgb[top:top + max(4, (shoulder - top) // 4)][use[top:top + max(4, (shoulder - top) // 4)]], axis=0)
out[:shoulder] = hair
# bare skin below the shoulders (arms, legs) stays skin, a little darker; everything else is clothing colour
sk = skin.copy(); sk[:shoulder] = False
skin_col = np.median(rgb[sk], axis=0) if sk.sum() > 50 else np.array([200, 160, 140], np.float32)
out[sk] = skin_col * 0.85
# soften the bands vertically so details don't read as stripes
from scipy.ndimage import gaussian_filter1d
out = gaussian_filter1d(out, 6, axis=0)
# shading: darker at the edges and toward the bottom, like light from above
xs = np.linspace(-1, 1, w)[None, :, None]
edge = 1 - 0.35 * (np.abs(xs) ** 2)
yy = np.linspace(0, 1, h)[:, None, None]
out = out * (0.92 - 0.18 * yy) * edge
out = np.clip(out, 0, 255)
res = np.dstack([out, al]).astype(np.uint8)
img = Image.fromarray(res, 'RGBA').transpose(Image.FLIP_LEFT_RIGHT)
img = img.filter(ImageFilter.GaussianBlur(1.5))
img.putalpha(Image.fromarray(al.astype(np.uint8)).transpose(Image.FLIP_LEFT_RIGHT))
img.save(r'${join(out, 'back.png')}', optimize=True)
`]);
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
    art: { cutout, back: cutout ? `characters/${stem}/back.png` : null },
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
