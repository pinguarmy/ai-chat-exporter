#!/bin/bash
# Build the Chrome/Edge and Firefox packages with WXT, plus the source archive
# Firefox AMO requires for review.
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/generate-i18n-chunks.mjs --check

for browser in chrome firefox; do
  npx wxt build -b "$browser"
  node scripts/verify-build.js "$browser"
done

rm -f ai-chat-exporter.zip ai-chat-exporter-firefox.zip ai-chat-exporter-source.zip
(cd build/chrome-mv3 && zip -qr ../../ai-chat-exporter.zip .)
(cd build/firefox-mv3 && zip -qr ../../ai-chat-exporter-firefox.zip .)

# The source archive is built from HEAD, so a dirty tree would not match the
# browser packages. Development builds may skip it.
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree is dirty: skipping ai-chat-exporter-source.zip (commit first for a release build)." >&2
else
  version="$(node -p "require('./package.json').version")"
  git archive --format=zip --prefix="ai-chat-exporter-${version}-source/" HEAD -o ai-chat-exporter-source.zip
fi

ls -lh ai-chat-exporter*.zip
