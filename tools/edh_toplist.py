"""Writes edh/top.json: for every commander in the EDHREC snapshot, its 120 most-played cards, so the app can rank
commanders against a collection without loading every shard. Run after tools/edh_top.py, from the repository root."""
import json, os
idx = json.load(open('edh/index.json')); names = []; pos = {}; out = {}
def nid(n):
    if n not in pos: pos[n] = len(names); names.append(n)
    return pos[n]
for i in range(idx.get('shards', 64)):
    p = f'edh/{i:02d}.json'
    if not os.path.exists(p): continue
    for k, v in json.load(open(p)).items():
        cards = sorted((c for c in v['cards'] if c[3] != 'lands' or c[1] < 90), key=lambda c: -c[1])[:120]
        out[k] = [v['name'], v['decks'], [[nid(c[0]), c[1], round(c[2], 2)] for c in cards], [t[0] for t in (v.get('themes') or [])[:4]]]
json.dump({'at': idx.get('at'), 'names': names, 'cmd': out}, open('edh/top.json', 'w'), separators=(',', ':'))
print('edh/top.json:', len(out), 'commanders,', len(names), 'cards,', os.path.getsize('edh/top.json') // 1024, 'KB')
