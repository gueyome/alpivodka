#!/usr/bin/env bash
# Write dist-pages/ with only the files a direct upload should serve.
#
# `wrangler pages deploy` (Direct Upload) does not read .assetsignore. It
# skips a fixed list only: _worker.js, _redirects, _headers, _routes.json,
# functions, **/.DS_Store, **/node_modules, **/.git, .wrangler. Uploading
# the repository root therefore publishes README.md, test/, and the dotfiles.
#
# Wrangler compiles Pages Functions from functions/ in the current working
# directory (the repository root), not from the directory passed to
# `pages deploy`. This script does not copy functions/ into dist-pages/.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/dist-pages"

rm -rf "$dest"
mkdir -p "$dest"

cp -a \
  "$root/index.html" \
  "$root/404.html" \
  "$root/styles.css" \
  "$root/app.js" \
  "$root/robots.txt" \
  "$root/sitemap.xml" \
  "$root/favicon.ico" \
  "$root/favicon.svg" \
  "$root/apple-touch-icon.png" \
  "$dest/"

cp -a "$root/assets" "$dest/assets"
