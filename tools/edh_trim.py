"""Keeps the EDHREC snapshot small enough for the artifact (a version holds at most 256 MiB): for commanders outside the
1,000 most-played, keeps their 220 most-played cards (none that fewer than two decks run) and their 15 most useful
combos with shorter descriptions. The average deck still lists every card (by name when it isn't kept).
Usage: python3 tools/edh_trim.py   (after tools/edh_top.py, from the repository root)
"""
import json
ix = json.load(open('edh/index.json')); shards = ix.get('shards', 64)
big = set(k for k, v in sorted(ix['commanders'].items(), key=lambda kv: -kv[1][1])[:1000])
before = after = 0
for i in range(shards):
    p = f'edh/{i:02d}.json'; m = json.load(open(p)); before += len(json.dumps(m, separators=(',', ':')))
    for k, v in m.items():
        if k in big: continue
        old = v['cards']; keep = [c for c in old if c[1] * v['decks'] >= 200][:220]   # already sorted by inclusion
        pos = {c[0]: j for j, c in enumerate(keep)}
        if v.get('avg'):
            v['avg'] = [(pos[old[a][0]] if old[a][0] in pos else old[a][0]) if isinstance(a, int) else a for a in v['avg']]
        v['cards'] = keep
        v['combos'] = [{**c, 'how': c.get('how', '')[:160]} for c in (v.get('combos') or [])[:15]]
    s = json.dumps(m, separators=(',', ':')); after += len(s); open(p, 'w').write(s)
print(f'edh shards {before/1e6:.1f} MB -> {after/1e6:.1f} MB')
