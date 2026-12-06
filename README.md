# NaaNime's Adversarial Evolution

A decision-based anime story game for phone and web. Every playable character is a **NaaNime NFT** on Flare. Owners make the choices, outcomes are not preset, and when an NFT is sold the new owner continues the story from where the last owner left it.

Season 1: **The Missing Page** (story: `OfficialA1manac/NaaNime-Collection` → `world/STORY.md`).

## Play
- **Owners:** open the game in a wallet browser (Bifrost, MetaMask), connect, pick a character you hold.
- Tap your character and you're in their world straight away — first person by default, third person with the `1P/3P` button.
- Controls (phone): left thumb move (push to the edge to sprint), right thumb look, prompt button to act, Crouch, power buttons. Desktop: WASD, mouse drag, E act, Q/R powers, Space attack, Shift sprint, C crouch, V camera, Esc pause.
- Installable to the home screen (PWA); works offline after the first visit.

## How it fits together
| Repo | Role |
|---|---|
| `NaaNime-Collection` | The NFTs: character data, lore, art, metadata. **Source of truth for who the characters are.** |
| `nftgen` | The generator that makes the art and metadata. |
| `Mystery-of-NaaNime` (this) | The game. Reads the collection; never writes to it. |

## Develop
```
npm install
npm run sync-characters -- ../naanime-collection   # pull released characters + live art
npm run dev
npm test                                            # engine, content and ownership tests
npm run build                                       # static site in dist/ (any static host)
```
End-to-end on a phone-sized screen against a local chain with a deployed NaAnime contract:
`node scripts/e2e-play.mjs --url … --rpc … --contract 0x… --owner 0x… --buyer 0x…`
Test against any deployment without changing code: open the game with `?chain=114&contract=0x…`.

## Writing content
- **Characters:** identity/lore/stats come from the collection; game-only data (powers as abilities, Cost track, 3 prologue questions, turning points) lives in `src/content/characters.ts`.
- **Chapters:** plain data in `src/content/chapters/*.ts` — nodes with text, choices, conditions and effects. `npm test` lints every chapter (broken links, dead ends, unreachable nodes) and walks every path to an ending.
- **Art in scenes:** a node's `art: 'rest' | 'power' | 'second'` drives the character's real NFT art (blue/purple for Rai, rock orbit/teleport for Sora).

## Systems
Tracks per token (travel with the NFT): Chapter progress · Alignment (Guardian ↔ Unwritten ↔ Usurper) · personal Cost (Rai: Memory Integrity, Sora: Echoes; past its break point the character is changed for good) · Mastery 1–5 per power · Bonds · Threads · a log of key choices.
New owner → "Previously on…" recap of every earlier owner's key choices + one **Turning Point**. Each of the 3 editions is its own story.
