# CONTEXT — NaaNime's Adversarial Evolution (game)

## Decisions (Dec 2026, creator)
- Separate repo `OfficialA1manac/Mystery-of-NaaNime` (private). Game title in UI: "NaaNime's Adversarial Evolution".
- Play gate: **must connect a wallet holding a NaaNime NFT** (no Echo mode). Before the contract is deployed, the founder wallet gets a Creator preview of every character.
- Gameplay: **first person + cutscenes** (creator choice, Dec 6): Three.js world; you move/look/act as the character; story moments cut to cinematics. Player does a balance of exploring + clues, powers to solve things, fights (Redactors), talking to characters — all tied to the owner's choices.
  - `node.play {zone, objective, actions[{at,label,power?,choice?|goal?|effects?,say?}], fight?, spawn?}`: in-world actions take the node's choices; clues set flags that unlock later choices; fights advance on win. Lint guarantees every choice has an in-world action.
  - Zones (`src/game3d/zones.ts`) are modelled on real places: Minamisato = Onomichi (Hiroshima), Gatehouse/cliff = Inubosaki Lighthouse (Chiba). Region → real-place map: docs/locations.md.
  - Controls: left thumb joystick, right thumb look, prompt button to act, power buttons (Rai Sapphire/Violet, Sora Gravity/Fold), attack in fights. Desktop: WASD/arrows, E, Q, R, Space.
  - `?debug` exposes window.__world (goto/walk/state) for automated play and footage (scripts/e2e-fp.mjs --walk --video).
- Presentation in cutscenes: **cinematic** (TLOU-style): scenes play out beat by beat with camera shots (wide/medium/close), procedural animated sets, full-body cut-outs with power effects, subtitles, WebAudio score/ambience, timed decisions where silence is the default, "X will remember that." notices.
- Hosting: GitHub Pages (repo public) — https://officiala1manac.github.io/Mystery-of-NaaNime/ — Deploy with `npm run deploy` (tests, builds, force-pushes dist to gh-pages). GitHub Actions is blocked by an account billing lock, so the workflow is manual-only for now.
- Narration: **hybrid** — creator writes main arcs/key choices; an AI narrator writes side chapters inside canon (not built yet; `Chapter.kind: 'side'` reserved).
- Editions: **separate stories** — each token id has its own save.
- Platform: **web app first, installable (PWA)**; store apps later from the same code (Capacitor).

- **v0.4 (Dec 6): "load instantly, 1P with 3P option, TLOU/GTA-style play"**
  - Tap a character → you're in their 3D world at once (HUD paints first; the world builds the next task). Prologue = inner-voice questions over the live world; chapters open playable (Rai `feel`, Sora `stones`); the next chapter starts on its own. No character home screen; the pause menu (❚❚ / Esc) holds camera, sound, choices so far, lore, save & quit.
  - One persistent `World` (one WebGL renderer) per session (`GameSession`); every zone the character visits is built + shader-compiled in the background (`prewarm`), so scene changes don't hitch. Adaptive DPR/quality (bloom on high) held near 60 fps; GPU sea + rain; image-based lighting; no per-frame allocations; coalesced pointer events for look.
  - Camera: 1P default, 3P over-the-shoulder (button `1P/3P`, key V) using the character's generated back sprite.
  - Play: sprint (stick past its rim / Shift), crouch (C), Redactor vision cones + awareness, stealth takedown from behind, aim assist, GTA-style waypoints with distance on objectives, TLOU-style beacons, Clue/Spotted/Takedown toasts. `?fps` shows the frame readout.

- **v0.5 (Dec 6): realistic graphics + Redactors built from real objects**
  - `src/game3d/materials.ts`: procedural PBR surfaces (colour + normal + roughness maps): wood floor, yakisugi siding, plaster, asphalt with puddles, concrete, painted/chipped steel, brushed steel, cloth, grass, rock, kawara tiles. Generated once, cached.
  - Real-time shadows: one shadow-casting key light per zone (moon through the lantern glass / over the street / through the shop window / over the headland), PCF soft; on low quality they refresh every 3rd frame. `lit()` marks meshes.
  - Zones rebuilt with modelled props: Fresnel lens + cast-iron pedestal + diamond astragals + copper dome (Inubosaki); gabled kawara roofs, noren, paper lanterns, AC units, bicycle, concrete poles with transformers, curved street lamps (spot lights), vending machines with drinks, torii with curved kasagi, stone steps (Onomichi); grandfather clock with pendulum, bezelled wall clocks, extruded gears, magnifier lamp, pocket watch, bookshelf carcass, sash window, display counter, rug (clock shop); lathe tower with gallery/lantern/dome, wind-swayed instanced grass, volcanic rocks, timber fence (cliff).
  - `src/game3d/monsters.ts`: three 3D Redactors, all real objects, animated, shadow-casting, burst into paper on death: **Typist** (empty white coat full of TV static, typewriter head with moving carriage, coiled phone-cord neck, fountain-pen-nib fingers dripping ink), **Censor** (floating chained book stack, top book opens as a jaw of redacted pages, camera-lens eye, swinging padlock, orbiting pages), **Shredder** (paper shredder on four desk-lamp legs with springs, spinning cutter rollers, shredded strips, power-cord tail). Spawn order typist → shredder → censor. Dev turntable: `npx vite` → /dev/monsters.html?kind=censor&alert=1.

## Architecture
- Vite + React + TS, static build (`base: './'`), no backend yet.
- `src/engine/` pure story engine (types, engine, save stores). Fully unit-tested.
- `src/content/` characters (game side) + chapters as data. `collection.json` is GENERATED by `scripts/sync-characters.mjs` from NaaNime-Collection.
- `src/chain/` EIP-6963 wallet connect (identity only) + ownership via public RPC: totalSupply + batched ownerOf (≤300 tokens). Contract from collection `release.json → collection.contract`, or `?chain=&contract=&rpc=` override.
- Saves: `LocalSaveStore` (this device) keyed `<chainId>:<contract>:<tokenId>` (creator preview: `preview:<characterId>`).
- Scenes: `node.scene {set, shot, cast[{id,pos,state}], focus, clocks}` carries over between nodes (`resolveScene`); `node.timer {seconds, default}`; beats "[Name] line" = dialogue. Sets drawn in `src/ui/scene/backdrop.ts`; score in `audio.ts`; cut-outs made at sync from collection `source/`.
- Live art: the NFT's own interactive HTML in an iframe; sync injects a postMessage bridge (`{naanime:'level', level}`) and hides the tap hint. NFT files themselves are untouched.

## Not built yet (next)
- Game server for saves (so buyers continue on any device) with wallet-signature auth + on-chain ownerOf check; signed save hash anchored to metadata.
- AI narrator endpoint for side chapters (needs an API key, server-side).
- Arc I chapters; shared arc events; hosting (free GitHub Pages needs the repo public, or Cloudflare Pages free on a private repo).

## Verified
- v0.4: 17 unit tests + e2e-fp (instant start, sprint, 1P↔3P, crouch, takedown, both chapters, pause) ALL PASSED; click → prologue painted in 2 ms.
- 16 unit tests (+1 live-chain test with env vars) — every chapter path ends.
- e2e on 390×844: connect → owned tokens read on-chain → prologue → Chapter 0 end → token transferred on-chain → buyer gets Turning Point + recap and continues → Echo. ALL PASSED.
