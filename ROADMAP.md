# Roadmap

The weekly update takes the first item under **Next** (see `MAINTENANCE.md`). Reorder, add or delete items any time.

## Next
- Similar-deck data: only with Moxfield's written permission (they have no public API). Until then EDHREC, which already aggregates public Moxfield and Archidekt lists, covers it.
- Build a deck: pick a partner automatically when the best pair covers clearly more of your collection.
- Card tracker: group cards by set and show which sets you own the most of.
- Overview: a printable one-page deck sheet (decklist, curve, game plan) for game night.
- Playtest: track the mulligan decisions and show which opening hands lose most often.
- Decklist: show each card's job tags on the image tiles.
- Guide: short animated tour for first-time users.

## Done
- 2026-12-17: Biggest weakness at the top of the Plan (weaknessOf, weaknessPanel, wkChip): lowest scorecard grade (Clock and Win rate only lead when nothing else is below A) and worst 4-player matchup from simReport.types; plan swaps that answer it get a Weakness chip, matched the same way as the Roast. Read-only, nothing stored. tests/weak1.js.
- 2026-12-16: Share Build codes (shareCode/readShareCode: RF1. + base64url deflate-raw JSON, values clamped on read; sharePanel, shareImportPanel) and pod playtest (podPanel, runPod: per-archetype results vs the other decks' deckArch, blended 60/40 with power). tests/share2.js.
- 2026-12-16: Dual grade headline (dualGrade, powerParts, synergyScore), Play pattern summary (feelStats.pattern, F.l5, patternHtml, sameness), Optimize for Power / Fun & Variance (d.optFor, ctx.opt in cardWorth, prompt line). tests/dual1.js. Budget rule now uses price tiers (cards.json price is a tier 1-4, not dollars).
- 2026-12-16: One set of recommendations (planVerdict on every tab and under chat replies), constraints detected from the list (listRules: polymorph, no tutors, no combos, companion, budget; Settings chips, d.ruleOff), EDHREC Average Deck per commander (tools/edh_avg.py, avg in edh shards, avgOf, avgPanel). tests/recs1.js.
- 2026-12-15: Land fetching in the playtest: FETCH_RE (sentence-scoped) for library fetches incl. fetchOpp (one per opponent), handLand (lands from hand), landDrop (extra land drops); ramp+removal cards resolve both (hitWith). Same pattern tags ramp in tools/build_db.py.
- 2026-12-14: Commander update of Dec 14: Griselbrand and Sylvan Primordial unbanned, Game Changers +10/-4, new Permanent Fast Mana group (flag F, hand list in tools/build_db.py), brackets renamed (Battlecruiser, Clash, High-Power, Unlimited) with the new limits (B3 no fast mana, no combos; B4 6 GCs, 3 fast mana, no MLD). Old goalBr 4 migrates to 5 (d.brV).
- 2026-12-09: Target bracket per deck (Settings, default No limit): plan blocks adds that break it and swaps out cards over it (Game Changers, mass land denial, extra turns, two-card combos), Claude prompts carry the rules, playtest table follows the bracket. tests/bracket1.js.
- 2026-12-09: Skips survive Re-analyze (they were wiped before), recent lost skips recovered from undo history, Declined button always shown.
- 2026-12-09: Playstyle picker shows each option's playtested win rates and power (same shuffles as the list now); the strongest is Recommended and becomes the default plan. tests/paths1.js.
- 2026-12-09: Declined list rechecked by today's planner: each card says whether it makes the plan now, with "Bring back the ones worth it"; revived cards get a fresh cut and stay revived after reload.
- 2026-12-08: Playtest variety: 15 opponent archetypes (added Tribal, Reanimator, Artifacts, Enchantress, Landfall), random seats with play/draw, London mulligans, opponents that stumble or draw well and vary their lists, no repeat opponents in a pod, table mix from logged games; fixed opponents getting full-speed boards on turns 1–3; recalibrated.
- 2026-12-07: Declined list to bring skipped cards back; v54 fixes (deleted decks during Re-analyze, review keeps as locks, combo halves, other decks' commanders).
- 2026-12-07: Built to win: no power/bracket/budget limits; plan split into From your collection (whole collection checked) and Worth buying, with win-rate, power, rank and job impact; per-swap playtests steer the plan; plan and playtest settle instead of chasing each other; Consider a card; Card of the day per-deck fit.
- 2026-12-07: One clear plan (six swaps, one reason each, all sources in one ranking), re-plan on collection changes, UI pass.
- 2026-12-04: Playtest casts the partner (second commander) too.
- 2026-12-04: Partners, five new opponent types, splurge picks, build filters, guide and FAQ, weekly updates.
