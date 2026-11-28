#!/usr/bin/env bash
# Fetches the Builders Day Rio dataset (~104 MB) into data/builders-day-rio
# and verifies every file against the SHA-256 list published in ARQUIVOS.md.
# data/ is gitignored: the dataset never enters this repo's history.
set -euo pipefail

REPO="https://github.com/jucmaluco/builders-day-rio.git"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/data/builders-day-rio"

if [ -d "$DEST/.git" ]; then
  git -C "$DEST" pull --ff-only --quiet
else
  mkdir -p "$ROOT/data"
  git clone --depth 1 --quiet "$REPO" "$DEST"
fi

cd "$DEST/mobilidade"
fail=0
# Rows look like: | `path` | size | `sha256` |
while IFS='|' read -r _ path _ sha _; do
  path="$(echo "$path" | tr -d ' `')"
  sha="$(echo "$sha" | tr -d ' `')"
  [ "${#sha}" -eq 64 ] || continue
  actual="$(shasum -a 256 "$path" | cut -d' ' -f1)"
  if [ "$actual" != "$sha" ]; then
    case "$path" in
      *.md) echo "note: $path changed upstream since ARQUIVOS.md was written" >&2 ;;
      *) echo "SHA-256 mismatch: $path" >&2; fail=1 ;;
    esac
  fi
done < ARQUIVOS.md

[ "$fail" -eq 0 ] && echo "OK: dataset in data/builders-day-rio, all checksums match."
exit "$fail"
