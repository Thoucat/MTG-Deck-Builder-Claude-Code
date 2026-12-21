#!/usr/bin/env bash
# Monthly data refresh (MAINTENANCE.md, "Monthly data refresh"): card data from Scryfall, EDHREC pages and Commander Spellbook combos for the
# most popular commanders, and images for newly recommended cards. Run from the repository root.
# Needs network access to api.scryfall.com, data.scryfall.io, cards.scryfall.io, json.edhrec.com
# and backend.commanderspellbook.com, plus Python 3 with Pillow, and Node with Playwright for the smoke test.
set -euo pipefail
cd "$(dirname "$0")/.."
WORK="${TMPDIR:-/tmp}/decklab-refresh"; mkdir -p "$WORK"

echo "== Scryfall oracle cards"
# Scryfall's bulk-data object now gives jsonl_download_uri (gzipped JSON Lines, one card per line) and no longer
# download_uri (one JSON array). Take the new field, fall back to the old one; every reader below accepts both forms.
read -r URI EXT < <(curl -sf -A "DeckLab/1.0" -H "Accept: application/json" https://api.scryfall.com/bulk-data/oracle-cards | python3 -c '
import json, sys
j = json.load(sys.stdin)
if j.get("jsonl_download_uri"): print(j["jsonl_download_uri"], "jsonl.gz")
elif j.get("download_uri"): print(j["download_uri"], "json")
else: sys.exit("Scryfall bulk-data answer has no download link: " + ", ".join(sorted(j)))')
ORACLE="$WORK/oracle.$EXT"
curl -sf -A "DeckLab/1.0" -o "$ORACLE" "$URI"
python3 tools/build_db.py "$ORACLE" .

echo "== EDHREC + Commander Spellbook (up to ${EDH_COUNT:-3700} commanders with ${EDH_MIN_DECKS:-20}+ decks; about 50 minutes)"
rm -rf .edh_cache   # always fetch fresh pages on a refresh
python3 tools/edh_top.py "${EDH_COUNT:-3700}"
python3 tools/edh_trim.py   # smaller lists for commanders outside the top 1,000, so the artifact stays under its size limit
python3 tools/edh_toplist.py

echo "== New cards (last 90 days)"
python3 tools/news.py "$ORACLE"

echo "== Images for newly recommended cards"
python3 tools/images_new.py "$ORACLE" "${IMG_MAX:-400}"

echo "== Data date"
TODAY=$(date -u +%F)
sed -i -E "s/const DATA_DATE = new Date\('[0-9-]+T00:00:00Z'\);/const DATA_DATE = new Date('${TODAY}T00:00:00Z');/" index.html
grep -q "DATA_DATE = new Date('${TODAY}" index.html

echo "== Card roles"
# build_db.py keeps the Claude-read roles (tools/roles_claude*.json, flag K); this shows how far the patterns drift from them
python3 tools/retag.py --check | tail -12

echo "== Artifact limits (512 files, 250 MB)"
N=$( (ls index.html changelog.json cards.json texts.json; ls edh img) | wc -l )
echo "about $N published files"; [ "$N" -lt 500 ] || { echo "too many files for one artifact version"; exit 1; }
du -ch index.html *.json edh img | tail -1

echo "== Smoke test"
node -r ./tests/serve-hook.js tests/smoke.js
echo "Refresh done: $TODAY"
