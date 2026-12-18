"""Builds the EDHREC + Commander Spellbook snapshot for the most popular commanders.

Writes edh/index.json ({commander key: [name, decks, shard]}) and edh/NN.json shards
({key: {name, decks, cards:[[name, inclusion%, synergy, section]], themes, combos:[...]}}).
The app loads the index, then only the shard for the commander in front of it.

Usage: python3 tools/edh_top.py [count=1000] [--add]   (run from the repository root)
  count   how many commanders to look at, most popular first (each one kept needs EDH_MIN_DECKS decks, default 20)
  --add   keep the commanders already in edh/ and only fetch new ones (the monthly refresh does a full run)
"""
import json, os, re, sys, time, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from edh_avg import add_avg

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]; ADD = '--add' in sys.argv
N = int(ARGS[0]) if ARGS else 1000
MIN_DECKS = int(os.environ.get('EDH_MIN_DECKS', 20))   # below this, EDHREC's numbers are mostly noise
OUT = 'edh'; CACHE = '.edh_cache'; SHARDS = 64
os.makedirs(OUT, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (deck-lab snapshot)'}
rows = json.load(open('cards.json'))
cards = {r[0]: r for r in rows}
front = {r[0].split(' // ')[0]: r for r in rows}

def slug(n):
    n = unicodedata.normalize('NFKD', n.split(' // ')[0]).encode('ascii', 'ignore').decode()   # Glóin -> Gloin
    return re.sub(r'[^a-z0-9]+', '-', n.lower().replace("'", '').replace(',', '')).strip('-')
def h(s):
    x = 5381
    for ch in s.encode('utf-8'): x = ((x * 33) ^ ch) & 0xffffffff
    return x % SHARDS

def get(url, body=None, cache=None, tries=4):
    if cache and os.path.exists(cache) and time.time() - os.path.getmtime(cache) < 5 * 86400:
        return json.load(open(cache))
    for a in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                         headers={**UA, **({'Content-Type': 'application/json'} if body else {})})
            with urllib.request.urlopen(req, timeout=90) as r: j = json.load(r)
            if cache: json.dump(j, open(cache, 'w'))
            time.sleep(0.8); return j
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): return None
            time.sleep(3 + a * 5)
        except Exception:
            time.sleep(3 + a * 5)
    return None

# 1. which commanders: EDHREC's top lists, then the most-played cards that can be commanders
names = []
if os.path.exists('edhrec.json'):   # commanders someone asked for by name stay in the snapshot
    names += [v['name'] for v in json.load(open('edhrec.json')).get('commanders', {}).values()]
if os.path.exists('tools/commanders_extra.txt'):
    names += [l.strip() for l in open('tools/commanders_extra.txt') if l.strip()]
for period in ('year', 'month', 'week'):
    j = get(f'https://json.edhrec.com/pages/commanders/{period}.json') or {}
    for cl in j.get('container', {}).get('json_dict', {}).get('cardlists', []):
        names += [v['name'] for v in cl['cardviews']]
for r in sorted((r for r in rows if 'C' in r[5] and r[8]), key=lambda r: r[8]):
    names.append(r[0])
shards = {i: {} for i in range(SHARDS)}; index = {}
if ADD:   # start from the snapshot already in edh/
    old = json.load(open(f'{OUT}/index.json')); index = old['commanders']
    for i in range(SHARDS): shards[i] = json.load(open(f'{OUT}/{i:02d}.json'))
seen = set(index); todo = []
for n in names:
    k = n.lower()
    if k in seen or (n not in cards and n not in front): continue
    seen.add(k); todo.append(n)
    if len(todo) + len(index) >= N: break
print('commanders to fetch', len(todo), '(already in edh/:', len(index), ')', file=sys.stderr, flush=True)

def fetch(cmd):
    key = cmd.lower(); s = slug(cmd)
    page = get(f'https://json.edhrec.com/pages/commanders/{s}.json', cache=f'{CACHE}/{s}.json')
    if not page or 'container' not in page: print('skip', cmd, file=sys.stderr); return None
    jd = page['container']['json_dict']; total = (jd.get('card') or {}).get('num_decks') or 0
    if total < MIN_DECKS: return None
    seen_c = {}
    for cl in jd.get('cardlists', []):
        for v in cl.get('cardviews', []):
            n = v['name']
            if n in seen_c or (n not in cards and n.split(' // ')[0] not in front): continue
            inc = round(100 * v.get('num_decks', 0) / max(1, v.get('potential_decks', 0) or 1))
            seen_c[n] = [n, inc, round(v.get('synergy', 0) or 0, 2), cl.get('tag', '')]
    themes = [[t.get('value') or t.get('slug'), t.get('count')] for t in ((page.get('panels') or {}).get('taglinks') or [])][:8]
    lst = sorted((x for x in seen_c.values() if x[1] >= 3), key=lambda x: -x[1])   # the long tail (<3%) adds size, not signal
    # combos: everything Commander Spellbook finds in the commander plus the cards its players run
    body = {'commanders': [{'card': cmd, 'quantity': 1}], 'main': [{'card': x[0], 'quantity': 1} for x in lst]}
    res = get('https://backend.commanderspellbook.com/find-my-combos', body, cache=f'{CACHE}/combo_{s}.json')
    combos = []
    if res:
        r = res.get('results', {})
        for x in r.get('included', []) + r.get('almostIncluded', []):
            uses = [u['card']['name'] for u in x['uses']]
            if len(uses) > 4: continue
            combos.append({'cards': uses, 'makes': [p['feature']['name'] for p in x['produces']][:3], 'bracket': x.get('bracketTag'),
                           'pop': x.get('popularity') or 0,
                           'needs': [t.get('template', {}).get('name') for t in x.get('requires', [])][:2] if x.get('requires') else [],
                           'how': (x.get('description') or '')[:220]})
    uniq = {}
    for c in sorted(combos, key=lambda c: -c['pop']): uniq.setdefault(tuple(sorted(c['cards'])), c)
    inc = {x[0]: x[1] for x in lst}
    # most useful first: pieces that many of this commander's decks already run, then popularity
    combos = sorted(uniq.values(), key=lambda c: (-min(inc.get(n, 0) for n in c['cards'] if n != cmd) if [n for n in c['cards'] if n != cmd] else 0, -c['pop']))[:40]
    entry = {'name': cmd, 'decks': total, 'cards': lst, 'themes': themes, 'combos': combos}
    add_avg(get, s, key, entry, lambda n: n in cards or n.split(' // ')[0] in front, CACHE)   # EDHREC's Average Deck (tools/edh_avg.py)
    return key, entry

# four at a time: each worker still waits between its own requests
with ThreadPoolExecutor(4) as ex:
    for i, res in enumerate(ex.map(fetch, todo)):
        if res:
            key, entry = res; sh = h(key); shards[sh][key] = entry; index[key] = [entry['name'], entry['decks'], sh]
        if i % 100 == 0: print(i, todo[i], 'kept so far', len(index), file=sys.stderr, flush=True)

for i, v in shards.items():
    json.dump(v, open(f'{OUT}/{i:02d}.json', 'w'), separators=(',', ':'))
json.dump({'at': old['at'] if ADD else time.strftime('%Y-%m-%d'), 'shards': SHARDS, 'commanders': index}, open(f'{OUT}/index.json', 'w'), separators=(',', ':'))
tot = sum(os.path.getsize(f'{OUT}/{i:02d}.json') for i in range(SHARDS))
print('wrote', len(index), 'commanders,', round(tot / 1e6, 1), 'MB', file=sys.stderr)
