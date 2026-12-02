"""Builds edhrec.json for the app: per-commander EDHREC card lists (inclusion, synergy) and Commander Spellbook combos
that can be built from each deck plus the player's collection. Usage: edh_build.py <lab data dir> <out file>"""
import json, glob, sys, time, re, urllib.request, os
D, OUT = sys.argv[1], sys.argv[2]
CACHE = os.path.join(os.path.dirname(OUT) or '.', '.edh_cache'); os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (deck-lab personal snapshot)'}
cards = {r[0]: r for r in json.load(open('/home/user/mtg-deck-assistant/cards.json'))}
def slug(n): return re.sub(r'[^a-z0-9]+', '-', n.split(' // ')[0].lower().replace("'", '')).strip('-')
def get(url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers={**UA, **({'Content-Type': 'application/json'} if body else {})})
    with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)
decks = []
for f in glob.glob(D + '/deck_*.json'):
    d = json.load(open(f)); decks.append(d.get('data', d))
coll = json.load(open(D + '/collection.json')); coll = coll.get('data', coll)
owned = [n for n, q in coll['items']]
out = {'at': time.strftime('%Y-%m-%d'), 'commanders': {}, 'combos': {}}
for d in decks:
    cmd = d['cards']['cmd'][0]['name']; key = cmd.lower()
    if key in out['commanders']: continue
    page = get(f'https://json.edhrec.com/pages/commanders/{slug(cmd)}.json'); time.sleep(1)
    jd = page['container']['json_dict']; total = jd.get('card', {}).get('num_decks') or 0
    seen = {}
    for cl in jd['cardlists']:
        for v in cl['cardviews']:
            n = v['name']
            if n in seen or n not in cards and n.split(' // ')[0] not in cards: continue
            inc = round(100 * v.get('num_decks', 0) / max(1, v.get('potential_decks', 0) or 1))
            seen[n] = [n, inc, round(v.get('synergy', 0), 2), cl.get('tag', '')]
    themes = [[t.get('value') or t.get('slug'), t.get('count')] for t in (page.get('panels', {}).get('taglinks') or [])][:8]
    out['commanders'][key] = {'name': cmd, 'decks': total, 'cards': sorted(seen.values(), key=lambda x: -x[1]), 'themes': themes}
    # combos: what can be built from the deck, its maybeboard and every card the player owns in these colors
    ci = set(cards[cmd][4]) if cmd in cards else set()
    pool = {c['name'] for c in d['cards']['main'] + d['cards']['maybe']} | {n for n in owned if n in cards and set(cards[n][4]) <= ci}
    pool |= {x[0] for x in seen.values()}   # EDHREC staples too, so "one card away" can point at popular cards
    body = {'commanders': [{'card': c['name'], 'quantity': 1} for c in d['cards']['cmd']], 'main': [{'card': n, 'quantity': 1} for n in sorted(pool)]}
    r = get('https://backend.commanderspellbook.com/find-my-combos', body)['results']; time.sleep(1)
    combos = []
    for x in (r.get('included', []) + r.get('almostIncluded', [])):
        uses = [u['card']['name'] for u in x['uses']]
        if len(uses) > 4: continue
        combos.append({'cards': uses, 'makes': [p['feature']['name'] for p in x['produces']][:3], 'bracket': x.get('bracketTag'), 'pop': x.get('popularity') or 0,
                       'needs': [t.get('template', {}).get('name') for t in x.get('requires', [])][:2] if x.get('requires') else [], 'how': (x.get('description') or '')[:400]})
    combos.sort(key=lambda c: -c['pop'])
    uniq = {}
    for c in combos: uniq.setdefault(tuple(sorted(c['cards'])), c)   # the same cards can combo several ways; keep the most popular
    # most useful first: fewest cards missing from deck + collection, then popularity
    have = {c['name'] for c in d['cards']['main'] + d['cards']['cmd']} | set(owned)
    out['combos'][key] = sorted(uniq.values(), key=lambda c: (sum(1 for n in c['cards'] if n not in have), -c['pop']))[:80]
    print(cmd, total, 'decks,', len(seen), 'cards,', len(combos), 'combos', file=sys.stderr)
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, os.path.getsize(OUT), 'bytes', file=sys.stderr)
