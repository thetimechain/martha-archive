#!/usr/bin/env bash
# Every check CI runs that needs no fresh database, in parallel.
# Browser checks need a running site: BASE_URL (default http://127.0.0.1:8080).
set -u
cd "$(dirname "$0")/.."
export BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
logs=$(mktemp -d); trap 'rm -rf "$logs"' EXIT
names=(typecheck test test:budgets)
if curl -fsS -m 5 "$BASE_URL/health" >/dev/null 2>&1; then
  names+=(test:ops test:a11y)
else
  echo "✗ no site at $BASE_URL: start one with 'pnpm dev' to run test:ops and test:a11y"
  missing=1
fi
declare -A pids
for n in "${names[@]}"; do pnpm -s "$n" >"$logs/$n" 2>&1 & pids[$n]=$!; done
failed=${missing:-0}
for n in "${names[@]}"; do
  if wait "${pids[$n]}"; then echo "✓ $n"; else echo "✗ $n"; tail -40 "$logs/$n"; failed=1; fi
done
exit "$failed"
