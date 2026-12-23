#!/bin/bash
# Rebuild Text to Handwriting and copy it into projects/handwriting.
#   bash tools/update-handwriting.sh [path to the handwriting project]
# It builds in a temporary folder: the handwriting project isn't changed, and its test photos and
# private data/fingerprint.key are never copied. This website has a key of its own, kept between updates.
set -euo pipefail
site="$(cd "$(dirname "$0")/.." && pwd)"
src="${1:-$HOME/Documents/text_to_handwriting_model}"
out="$site/projects/handwriting"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

rsync -a --exclude .git --exclude .venv --exclude /dist --exclude /data --exclude /models --exclude /examples \
  --exclude __pycache__ --exclude .pytest_cache "$src/" "$tmp/build/"
mkdir -p "$tmp/build/data"
rsync -a "$src/data/presets" "$tmp/build/data/"
if [ -f "$out/app.zip" ]; then unzip -qo "$out/app.zip" data/fingerprint.key -d "$tmp/build"; fi

(cd "$tmp/build" && PYTHONDONTWRITEBYTECODE=1 "$src/.venv/bin/python" -m deploy.build_web --without-tests)

if [ -f "$src/data/fingerprint.key" ] && cmp -s "$src/data/fingerprint.key" "$tmp/build/data/fingerprint.key"; then
  echo "Stopped: this would publish the private key." >&2; exit 1
fi
# The joined-up reader and word list were made from GNHK, whose licence (CC BY 4.0) asks for credit on the page.
page="$tmp/build/dist/website/index.html"
if ! grep -q GNHK "$page"; then
  credit='<p>The joined-up handwriting reader and word list were made from <a href="https://goodnotes.com/gnhk">GNHK</a> by Alex W. C. Lee, Jonathan Chung and Marco Lee (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, adapted).</p>'
  sed -i.bak "s|^</footer>|  $credit\n</footer>|" "$page" && rm "$page.bak"
  grep -q GNHK "$page" || { echo "Stopped: couldn't add the GNHK credit to the page." >&2; exit 1; }
fi
mkdir -p "$out"
rsync -a --delete "$tmp/build/dist/website/" "$out/"
echo "Updated $out"
python3 "$site/tools/add-back-arrow.py"
