# Lessons
- The game reads the collection; it never writes to it. Character identity comes from NaaNime-Collection via sync.
- Test server must serve .css/.webmanifest with correct MIME, or screenshots look unstyled while real hosts are fine.
- e2e text checks: use textContent, not innerText (CSS uppercase changes innerText).
- GitHub Actions on this account is blocked by a billing lock; deploy with npm run deploy (gh-pages push), which Pages serves without Actions.
- No NFT images in menus or any display outside story scenes (title, roster, character page, turning point, app icon use backdrops and the character sigil emblem). NFT art files are not shipped with the game.
- Automation taps must fire pointerdown (HUD buttons act on pointerdown, not click).
- Fast projectiles need swept collision; slow frames skip thin targets.
- After a fight win the story takes over ~1.4s later: wait for the first-person view to close before checking the next scene.
