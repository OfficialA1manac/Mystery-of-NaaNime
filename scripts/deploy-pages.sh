#!/usr/bin/env bash
# Test, build and publish dist/ to the gh-pages branch (GitHub Pages serves it at
# https://officiala1manac.github.io/Mystery-of-NaaNime/ within ~1 minute).
set -euo pipefail
cd "$(dirname "$0")/.."
npm test
npm run build
REMOTE=$(git remote get-url origin)
SHA=$(git rev-parse --short HEAD)
TMP=$(mktemp -d)
cp -r dist/. "$TMP"/ && touch "$TMP/.nojekyll"
cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="${GIT_AUTHOR_NAME:-Elijah Webb}" -c user.email="${GIT_AUTHOR_EMAIL:-OfficialA1manac@users.noreply.github.com}" commit -q -m "Deploy $SHA"
git push -q -f "$REMOTE" gh-pages
echo "deployed $SHA"
