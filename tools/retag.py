"""Re-read every card's roles in cards.json from texts.json with tools/tagger.py (no download needed), or --check the
patterns against the roles Claude read (tools/roles_claude.json): per-role agreement before Claude's roles are applied.
Run from the repository root:  python3 tools/retag.py [--check]
"""
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tagger import tags_for, final_tags, claude_roles, claude_read, ROLES
rows = json.load(open('cards.json')); texts = {n: t for n, t in json.load(open('texts.json'))}
def text_of(r):
    t = texts.get(r[0], '')
    return t.rsplit('\n[', 1)[0] if t.endswith(']') else t   # drop the [P/T] or [Loyalty] line texts.json adds
if '--check' in sys.argv:
    cl = {k: v for k, (v, full) in claude_roles().items() if full}; by = {}
    for r in rows: by.setdefault(r[0].split(' // ')[0].lower(), r)
    old = {r[0]: set((r[7] or '').split(',')) for r in rows}
    print(f'{"role":12} {"claude":>6} {"cards.json":>14} {"patterns":>14}   (hits / missed / extra)')
    for k in ROLES:
        a = b = None; st = {'b': [0, 0, 0], 'a': [0, 0, 0]}
        for name, t in cl.items():
            r = by.get(name)
            if not r: continue
            want = k in t
            for key, have in (('b', k in old[r[0]]), ('a', k in tags_for(r[0], r[3], text_of(r)))):
                st[key][0] += want and have; st[key][1] += want and not have; st[key][2] += have and not want
        print(f'{k:12} {st["a"][0]+st["a"][1]:6} {"/".join(map(str, st["b"])):>14} {"/".join(map(str, st["a"])):>14}')
    sys.exit(0)
changed = 0
for r in rows:
    t = ','.join(final_tags(r[0], r[3], text_of(r)))
    fl = r[5].replace('K', '') + ('K' if claude_read(r[0]) else '')   # K: roles read by Claude, so the app doesn't ask again
    if t != r[7] or fl != r[5]: changed += 1; r[7] = t; r[5] = fl
with open('cards.json', 'w') as o:
    o.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
print(f'{changed} of {len(rows)} cards got new roles')
