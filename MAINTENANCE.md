# Weekly update: how changes are made, vetted and published

A scheduled Claude Code session runs this every week. It makes **one small, useful improvement** to the app,
vets it, and publishes it only if every check passes. The app's owner can steer it by editing `ROADMAP.md`.

## 1. Pick the work
1. Read `ROADMAP.md`. Take the first item under **Next** that isn't marked done. If the list is empty, pick the most
   valuable fix from what the checks below turn up (a failing test, a page error, a confusing suggestion).
2. Keep the change small: something that fits in one session and can be explained in a few lines.
3. Never: add external network calls from the page, collect or send anyone's data, change the artifact's capabilities
   or sharing, weaken the planner's rules (locks, no cut twice, short jobs, land count), or remove features.

## 2. Make the change
- Work on a branch `weekly/YYYY-MM-DD`.
- Follow the code's existing style (single `index.html`, plain JS, CSS tokens on `:root`, light and dark themes).
- Add or update a test in `tests/` for whatever changed.

## 3. Vet it (all must pass)
Run from the repository root:

    node -r ./tests/serve-hook.js tests/regress.js      # every deck, tab, playtest, build page, guide, phone width
    node -r ./tests/serve-hook.js tests/smoke.js        # a brand-new user's first deck
    node -r ./tests/serve-hook.js tests/feat3.js tests/fixtures

Then audit the diff yourself, line by line:
- **Correctness:** could this throw for a deck with no commander, two commanders, an empty collection, or a signed-out user?
- **Saved data:** people's accounts hold data saved by older versions (playtest reports, plans, settings). Any new field must be optional when read, or the old data must be upgraded in `fixDeck`. A crash on load shows only "Loading your decks…" and nothing else.
- **Suggestions:** dump the plan for the fixture decks before and after (`planRows`), and check no swap got worse
  or contradicts another.
- **Safety:** no new hosts, no `eval`, values from data or Claude are escaped (`esc()`), no secrets.
- **EDHREC snapshot:** every commander with 20+ decks on EDHREC (3,392 on 2026-12-18; `EDH_MIN_DECKS`). Commanders outside the 1,000 most-played keep 220 cards and 15 combos (`tools/edh_trim.py`), and the planner trusts a sample under 100 decks less (`edhRel`). `edh/` is about 63 MB, so it goes up in its own publish call.
- **Size:** the published files stay under 250 MB in total (`du -ch index.html *.json edh img`). An artifact version holds at most **512 files**, so card images are 400 packs (`img/pNNN.webp`, about 15 cards each, grouped by color identity then popularity; `tools/imgpack.py`). Keep the file count under 512 (`find . -path ./.git -prune -o -path ./build -prune -o -type f -print | wc -l`, minus tests/tools/docs that are not published). A publish takes at most 256 files per call, so packs go up in two batches, with `img/index.json`, before the `index.html` that uses them.

If anything fails and can't be fixed in the session, stop: don't merge or publish, and report why.

## 4. Publish
1. Add an entry at the top of `changelog.json` (date, a short title, 1–4 plain-language items). This feeds the app's
   Patch notes page (in the menu).
2. Mark the roadmap item done (move it under **Done** with the date).
3. Merge the branch into `main` and push.
4. Read the artifact (https://claude.ai/artifact/NV1i7PKTS83QuqGPqnhymb), then publish `index.html` with `url` set to
   it and `files` for anything else that changed (`changelog.json` always). Never pass `capabilities`.
5. Report: what changed, the test results, and anything left for next week.

## Monthly data refresh
A scheduled session runs this on the 2nd of each month, so friends don't get stale prices, missing new cards
or old EDHREC picks. It never merges or publishes on its own.
1. Branch `refresh/YYYY-MM`, then run `bash tools/refresh.sh` (Scryfall cards, EDHREC + average decks, combos,
   new-card images, DATA_DATE, role drift report, file-count check, smoke test).
2. Run the three checks in section 3, plus `tests/estimate1.js` and `tests/cmdatk1.js`.
3. New cards get roles from the patterns only. If a popular new card (in an EDHREC average deck) reads wrong,
   add Claude's reading to `tools/roles_claude_core.json` and re-run `python3 tools/retag.py`.
4. Add a changelog entry ("Card data refreshed to <date>"), push the branch, open a PR, and report the
   numbers (cards, commanders, new images, file count). The owner approves the merge and the publish.
