#!/usr/bin/env bash
# Copies the episode photographs from the live site into public/episode-images.
# They are not in git, and a deploy ships whatever is on disk.
set -euo pipefail
cd "$(dirname "$0")/.."
fly=$(command -v fly || command -v flyctl) || { echo "Install flyctl and sign in first." >&2; exit 1; }
dir=public/episode-images/medium
mkdir -p "$dir"
list=$(mktemp); trap 'rm -f "$list"' EXIT
"$fly" ssh console --app martha -C "ls /app/$dir" 2>/dev/null | tr -d '\r' | grep -E '^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$' | sort -u > "$list" || true
[ -s "$list" ] || { echo "The live site listed no photographs." >&2; exit 1; }
while read -r f; do [ -s "$dir/$f" ] || echo "$f"; done < "$list" |
  xargs -r -P 12 -I{} sh -c 'curl -fsS -m 60 -o "$1/$2.part" "https://martha.fly.dev/static/episode-images/medium/$2" && mv "$1/$2.part" "$1/$2"' _ "$dir" {}
echo "$(wc -l < "$list" | tr -d ' ') photographs on the live site, all in $dir"
