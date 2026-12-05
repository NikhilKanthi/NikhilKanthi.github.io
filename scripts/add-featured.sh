#!/bin/bash
# Adds photos from your computer to the rotating "Featured" slideshow on photos.html.
#
#   scripts/add-featured.sh ~/Desktop/chicago-river-at-dusk.jpg ~/Desktop/blue-ridge.jpg
#
# Each photo is resized to at most 2400px on its long side (with macOS's built-in `sips`),
# stripped of location and camera metadata, saved into img/featured/, and published.
# The file name becomes the caption: "chicago-river-at-dusk.jpg" → "Chicago river at dusk".
# To remove a photo, delete it from img/featured/ and run: scripts/add-featured.sh --publish
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p img/featured

for src in "$@"; do
  [ "$src" = "--publish" ] && continue
  [ -f "$src" ] || { echo "Not a file: $src"; exit 1; }
  name=$(basename "$src" | tr '[:upper:] ' '[:lower:]-' | sed 's/\.[^.]*$//')
  dest="img/featured/$(date +%Y-%m-%d)-$name.jpg"
  # Re-encoding to a fresh JPEG drops EXIF data such as GPS location.
  sips -s format jpeg -s formatOptions 82 -Z 2400 "$src" --out "$dest" >/dev/null
  echo "Added $dest"
done

node scripts/fetch-feeds.mjs >/dev/null 2>&1 || true   # refresh data/featured.json locally
git add img/featured
git commit -qm "Update featured photos" || { echo "Nothing new to publish."; exit 0; }
git push -q origin main
echo "Published. The site updates in about a minute."
