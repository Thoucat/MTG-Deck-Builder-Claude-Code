# Spellbook Deck Lab

A Commander (EDH) deck builder published as a claude.ai artifact: https://claude.ai/artifact/NV1i7PKTS83QuqGPqnhymb

Paste a decklist (and optionally your collection), and the app grades the deck, suggests a plan of swaps with
the card each one replaces and why, playtests it against different deck types in 2-, 3- and 4-player games,
and lets Claude analyze, review and chat about it. Each signed-in person's decks and collection are private.

## Files
- `index.html`: the whole app (a single page).
- `cards.json`, `texts.json`: Commander-legal card snapshot from Scryfall (`tools/build_db.py`).
- `edh/`: EDHREC card lists and Commander Spellbook combos for the ~400 most popular commanders, one small
  file per group of commanders, plus `edh/index.json` (`tools/edh_top.py`).
- `edh/top.json`: each snapshot commander's 120 most-played cards, for ranking commanders against a collection (`tools/edh_toplist.py`).
- `news.json`: cards first printed in the last 90 days (`tools/news.py`).
- `img/`: bundled card images, one WebP per card face (`<slug>.webp`, back face `<slug>.2.webp`), listed in `img/index.json` (`tools/images_new.py`; file names from `tools/imgslug.py`, which must match `imgSlug()` in `index.html`).

## Refreshing the data
`tools/refresh.sh` does everything: downloads Scryfall's Oracle Cards file, rebuilds the card data, fetches
EDHREC and Commander Spellbook data, adds images for newly recommended cards, updates the data date in
`index.html`, and runs the smoke test. It needs network access to api.scryfall.com, data.scryfall.io,
cards.scryfall.io, json.edhrec.com and backend.commanderspellbook.com.

Commanders listed in `tools/commanders_extra.txt` are always included in the EDHREC snapshot.

## Tests
The suites drive the app in Playwright. `tests/serve-hook.js` serves the files from disk, so no web server
is needed:

    node -r ./tests/serve-hook.js tests/smoke.js
    node -r ./tests/serve-hook.js tests/scen.js <folder of saved app data>

Most suites take a folder of saved app data (`collection.json`, `deck_*.json`) as their argument.

## Data sources
Card data and images: [Scryfall](https://scryfall.com). Popularity and synergy: [EDHREC](https://edhrec.com).
Combos: [Commander Spellbook](https://commanderspellbook.com). Magic: The Gathering is © Wizards of the Coast;
this is unofficial Fan Content.
