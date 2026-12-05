# Game — todo

## v0.1 (done)
- [x] Scaffold Vite/React/TS PWA, manifest, offline service worker, icons
- [x] Story engine: tracks, conditions, effects, prologue, chapters, Cost break, owner handoff + Turning Point, recap, chapter linter
- [x] Wallet connect (EIP-6963) + on-chain ownership (batched ownerOf) + Echo mode
- [x] Sync from NaaNime-Collection (characters, live art with game bridge)
- [x] DRAFT content: Rai + Sora prologues, Chapter 0 for both, turning points
- [x] Screens: title, roster, character home (art/story/stats/lore), prologue, reader, turning point
- [x] Unit tests + e2e play-through on a phone viewport against a local chain

## Next
- [ ] Creator: rewrite/approve DRAFT prologues + Chapter 0s; sync new characters as they're finished
- [ ] Hosting: make repo public + GitHub Pages, or Cloudflare Pages (free, private repo OK)
- [ ] Save server (free tier): wallet-signed saves keyed by token, ownerOf check, so progress follows the NFT across devices
- [ ] AI narrator for side chapters (canon prompt + output validation against the engine schema)
- [ ] Arc I "The Breach" chapters + shared arc events
- [ ] Skirmishes (tap / double-tap fights using the art states)
