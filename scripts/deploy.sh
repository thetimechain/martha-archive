#!/usr/bin/env bash
# Deploys to fly. Refuses when photographs are missing, because the image holds
# whatever is in public/episode-images and would replace the live ones.
set -euo pipefail
cd "$(dirname "$0")/.."
fly=$(command -v fly || command -v flyctl) || { echo "Install flyctl and sign in first." >&2; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit or discard your changes first." >&2; exit 1; }
[ "$(git rev-parse HEAD)" = "$(git ls-remote origin refs/heads/main | cut -f1)" ] || { echo "This is not the latest main." >&2; exit 1; }
[ ! -L public/episode-images ] || { echo "public/episode-images is a link, which a deploy does not follow." >&2; exit 1; }
mkdir -p public/episode-images/medium
here=$(find public/episode-images/medium -maxdepth 1 -type f -size +0 | wc -l | tr -d ' ')
live=$("$fly" ssh console --app martha -C "ls /app/public/episode-images/medium" 2>/dev/null | tr -d '\r' | grep -cE '\.(jpg|jpeg|png|webp)$' || true)
[ "${live:-0}" -gt 0 ] || { echo "Could not count the photographs on the live site." >&2; exit 1; }
[ "$here" -ge "$live" ] || { echo "$here photographs here, $live on the live site. Run scripts/pull-photos.sh first." >&2; exit 1; }
echo "$here photographs here, $live on the live site"
"$fly" deploy --remote-only --app martha "$@"
