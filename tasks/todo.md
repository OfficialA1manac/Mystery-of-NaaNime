# Game — todo

## v0.1 (done)
- [x] Scaffold Vite/React/TS PWA, manifest, offline service worker, icons
- [x] Story engine: tracks, conditions, effects, prologue, chapters, Cost break, owner handoff + Turning Point, recap, chapter linter
- [x] Wallet connect (EIP-6963) + on-chain ownership (batched ownerOf) + Echo mode
- [x] Sync from NaaNime-Collection (characters, live art with game bridge)
- [x] DRAFT content: Rai + Sora prologues, Chapter 0 for both, turning points
- [x] Screens: title, roster, character home (art/story/stats/lore), prologue, reader, turning point
- [x] Unit tests + e2e play-through on a phone viewport against a local chain

## v0.2 (done)
- [x] Wallet + NFT required to play; Echo removed; founder Creator preview until the contract is deployed
- [x] Cinematic player: camera shots, animated sets (gatehouse, harbour, clock shop, sky, margin), cut-outs with power FX, subtitles, timed decisions, remember notices, title + ending cards, procedural score
- [x] Cinematic prologue; chapters re-staged; tests for staging; e2e covers gate, preview, both chapters, on-chain sale handoff
- [x] GitHub Pages deploy + CI workflow

## v0.3 (done)
- [x] First-person engine (Three.js): touch joystick + look, desktop keys, collisions, targeting, billboard characters
- [x] Zones: Gatehouse (Inubosaki), Minamisato (Onomichi), Kurogane Clocks, the cliff
- [x] Powers in the world (stop time, unwrite, gravity, fold), clues that unlock choices, talking, Redactor fights
- [x] Chapter 0s restructured into play + cutscene; lint + e2e for both (ALL PASSED), gameplay footage

## v0.4 (done)
- [x] Persistent World (one renderer), zone prewarm, adaptive DPR/quality, bloom, GPU sea/rain, IBL
- [x] Instant start: tap character → in-world prologue → chapter opens playable; auto next chapter; pause menu
- [x] 3P over-shoulder camera with back sprites; sprint, crouch, vision cones, takedowns, waypoints
- [x] e2e + footage

## v0.5 (done)
- [x] PBR surface library + shadows + modelled props in all four zones
- [x] Redactors redesigned as real-object 3D monsters (Typist, Censor, Shredder) with paper-burst deaths
- [x] e2e ALL PASSED + footage

## Next
- [ ] Creator: rewrite/approve DRAFT prologues + Chapter 0s; sync new characters as they're finished
- [ ] Save server (free tier): wallet-signed saves keyed by token, ownerOf check, so progress follows the NFT across devices
- [ ] AI narrator for side chapters (canon prompt + output validation against the engine schema)
- [ ] Arc I "The Breach" chapters + shared arc events
- [ ] Skirmishes (tap / double-tap fights using the art states)
