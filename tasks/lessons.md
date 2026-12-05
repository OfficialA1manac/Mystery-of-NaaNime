# Lessons
- The game reads the collection; it never writes to it. Character identity comes from NaaNime-Collection via sync.
- Test server must serve .css/.webmanifest with correct MIME, or screenshots look unstyled while real hosts are fine.
- e2e text checks: use textContent, not innerText (CSS uppercase changes innerText).
- GitHub Actions on this account is blocked by a billing lock; deploy with npm run deploy (gh-pages push), which Pages serves without Actions.
