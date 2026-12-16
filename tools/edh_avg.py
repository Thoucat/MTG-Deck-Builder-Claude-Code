"""Adds EDHREC's "Average Deck" to each commander in the edh/ snapshot.

For every commander in edh/index.json it reads https://json.edhrec.com/pages/average-decks/<slug>.json
and stores shard[key]['avg'] = list of entries: an int is an index into that commander's 'cards' list
(compact, since most average-deck cards are already there), a string is a card name, and [name, n]
is a basic land with its count. edh_top.py calls add_avg() too, so a full refresh keeps it.

Usage: python3 tools/edh_avg.py   (run from the repository root)
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))

BASICS = {'Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes', 'Snow-Covered Plains', 'Snow-Covered Island',
          'Snow-Covered Swamp', 'Snow-Covered Mountain', 'Snow-Covered Forest'}

def avg_list(page, entry, known):
    """page: the average-decks JSON; entry: the shard entry (with 'cards'); known(name) -> bool for card-db names"""
    deck = (page or {}).get('deck') or {}
    cmds = {c.lower() for c in deck.get('commander') or []}
    idx = {x[0]: i for i, x in enumerate(entry['cards'])}
    out = []
    for typ, lst in (deck.get('cards') or {}).items():
        for name, q in lst:
            if name.lower() in cmds: continue
            if name in BASICS: out.append([name, q]); continue
            if name in idx: out.append(idx[name])
            elif known(name): out.append(name)
    return out if len(out) >= 40 else None

def add_avg(get, slug, key, entry, known, cache_dir):
    page = get(f'https://json.edhrec.com/pages/average-decks/{slug}.json', cache=f'{cache_dir}/avg_{slug}.json')
    a = avg_list(page, entry, known)
    if a: entry['avg'] = a
    return bool(a)

if __name__ == '__main__':
    import urllib.request, re, unicodedata
    CACHE = '.edh_cache'; os.makedirs(CACHE, exist_ok=True)
    UA = {'User-Agent': 'Mozilla/5.0 (deck-lab snapshot)'}
    def get(url, cache=None, tries=4):
        if cache and os.path.exists(cache) and time.time() - os.path.getmtime(cache) < 5 * 86400:
            return json.load(open(cache))
        for a in range(tries):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r: j = json.load(r)
                if cache: json.dump(j, open(cache, 'w'))
                time.sleep(0.4); return j
            except urllib.error.HTTPError as e:
                if e.code in (403, 404): return None
                time.sleep(3 + a * 5)
            except Exception:
                time.sleep(3 + a * 5)
        return None
    def slug(n):
        n = unicodedata.normalize('NFKD', n.split(' // ')[0]).encode('ascii', 'ignore').decode()
        return re.sub(r'[^a-z0-9]+', '-', n.lower().replace("'", '').replace(',', '')).strip('-')
    rows = json.load(open('cards.json')); names = {r[0] for r in rows} | {r[0].split(' // ')[0] for r in rows}
    known = lambda n: n in names or n.split(' // ')[0] in names
    ix = json.load(open('edh/index.json')); shards = {}
    ok = 0
    for i, (key, (name, decks, sh)) in enumerate(ix['commanders'].items()):
        if sh not in shards: shards[sh] = json.load(open(f'edh/{sh:02d}.json'))
        e = shards[sh].get(key)
        if not e: continue
        s = slug(name)
        if '+' in key or ' + ' in name: continue   # partner pairs have no single average deck
        if add_avg(get, s, key, e, known, CACHE): ok += 1
        if i % 50 == 0: print(i, name, ok, file=sys.stderr, flush=True)
    for sh, v in shards.items(): json.dump(v, open(f'edh/{sh:02d}.json', 'w'), separators=(',', ':'))
    print('average decks for', ok, 'of', len(ix['commanders']), file=sys.stderr)
