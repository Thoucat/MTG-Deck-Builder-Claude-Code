# Spellbook Deck Lab

A Commander (EDH) deck builder published as a claude.ai artifact: https://claude.ai/artifact/NV1i7PKTS83QuqGPqnhymb

## Files
- `index.html`: the whole app (a single page).
- `cards.json`, `texts.json`: Commander-legal card snapshot from Scryfall, built by `tools/build_db.py`.
- `edhrec.json`: EDHREC per-commander card lists plus Commander Spellbook combos, built by `tools/edh_build.py`.
- `imgs/`: bundled card images (`tools/images.py`).

## Rebuilding the data
1. Card data: download Scryfall's "Oracle Cards" bulk file (`.jsonl.gz`), then `python3 tools/build_db.py oracle.jsonl.gz .`
2. EDHREC and combos: export the app's saved data to a folder (collection.json and deck_*.json), then `python3 tools/edh_build.py <that folder> edhrec.json`

## Tests
Serve the folder locally (`python3 -m http.server 8765`), then run each `tests/*.js` with Node and Playwright, passing a folder of saved app data, for example `node tests/scen.js data/`.
