#!/usr/bin/env bash
# Regenerate the embedded feedback cache for the demo script using the configured live provider.
# Placeholder: the server exposes a prewarm helper in later milestones; until then this verifies
# the seed file parses as JSON.
set -euo pipefail
cd "$(dirname "$0")/.."
SEED="server/internal/content/cache_seed.json"
if [ -f "$SEED" ]; then
  python3 -m json.tool "$SEED" >/dev/null && echo "seed-cache: $SEED is valid JSON"
else
  echo "seed-cache: $SEED not found (nothing to do)"
fi
