"""Adds card images for the cards the app is likely to recommend and that are not bundled yet.

Which cards: every commander in the EDHREC snapshot, every card played in at least MIN_INC% (40%) of a
snapshot commander's decks, every combo piece, and the most-played cards overall.
Images are resized to 300px wide WebP and stored in imgs/NN.json shards (base64 data URLs),
with imgs/index.json listing every card that has one.

Usage (from the repository root): python3 tools/images_new.py <scryfall oracle-cards .jsonl.gz or .json> [max_new=1500]
"""
import base64, gzip, io, json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

SRC = sys.argv[1]; MAX_NEW = int(sys.argv[2]) if len(sys.argv) > 2 else 1500
MIN_INC = 40; TOP_RANK = 1500; OUT = 'imgs/'; W = 300   # 300px wide is what the card popup shows
norm = lambda n: re.split(r'\s+//?\s+', n)[0].replace('’', "'").replace('‘', "'").strip().lower()
def h(s):
    x = 5381
    for ch in s.encode('utf-8'): x = ((x * 33) ^ ch) & 0xffffffff
    return x % 32

have = set(json.load(open(OUT + 'index.json'))) if os.path.exists(OUT + 'index.json') else set()
want = {}   # key -> priority (lower first)
idx = json.load(open('edh/index.json'))
for k, (name, decks, sh) in idx['commanders'].items(): want[norm(name)] = 0
for i in range(idx.get('shards', 64)):
    p = f'edh/{i:02d}.json'
    if not os.path.exists(p): continue
    for v in json.load(open(p)).values():
        for n, inc, syn, sec in v['cards']:
            if inc >= MIN_INC: want[norm(n)] = min(want.get(norm(n), 9), 1 if inc >= 50 else 2)
        for c in v.get('combos', [])[:15]:
            for n in c['cards']: want[norm(n)] = min(want.get(norm(n), 9), 2)
rows = json.load(open('cards.json'))
for r in sorted((r for r in rows if r[8]), key=lambda r: r[8])[:TOP_RANK]:
    if 'Basic' not in r[3]: want[norm(r[0])] = min(want.get(norm(r[0]), 9), 3)
if os.path.exists('news.json'):   # new cards that are already getting played
    for n, rel, st in json.load(open('news.json'))['cards']:
        r = next((x for x in rows if x[0] == n), None)
        if r and r[8] and r[8] <= 8000: want[norm(n)] = min(want.get(norm(n), 9), 2)
# stay well inside the published app's 256 MB limit: stop adding once the images reach BUDGET_MB
BUDGET_MB = float(os.environ.get('IMG_BUDGET_MB', '190'))
cur_mb = sum(os.path.getsize(f'{OUT}{i:02d}.json') for i in range(32) if os.path.exists(f'{OUT}{i:02d}.json')) / 1e6
room = max(0, int((BUDGET_MB - cur_mb) * 1e6 / 30000))   # about 30 KB per image
todo = sorted((k for k in want if k not in have), key=lambda k: want[k])[:min(MAX_NEW, room)]
if not room: print('image budget reached (%.0f MB); add no images' % cur_mb, file=sys.stderr)
keys = set(todo)

op = gzip.open if SRC.endswith('.gz') else open
with op(SRC, 'rt', encoding='utf-8') as fh:
    first = fh.read(1); fh.seek(0)
    cards = json.load(fh) if first == '[' else (json.loads(l) for l in fh if l.strip())
    urls = {}
    for c in cards:
        k = norm(c['name'])
        if k not in keys or k in urls or c.get('layout') in ('art_series', 'token'): continue
        u = [c['image_uris']['normal']] if c.get('image_uris') else [f['image_uris']['normal'] for f in c.get('card_faces', []) if f.get('image_uris')]
        if u: urls[k] = u
print('wanted', len(want), 'missing', len(set(want) - have), 'fetching', len(urls), file=sys.stderr, flush=True)

def get(u):
    for a in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'DeckLab/1.0', 'Accept': 'image/*'}), timeout=30).read()
            im = Image.open(io.BytesIO(d)).convert('RGB'); im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
            b = io.BytesIO(); im.save(b, 'WEBP', quality=66, method=5); return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
        except Exception:
            time.sleep(1 + a * 2)
    return None
def job(kv):
    k, us = kv; time.sleep(0.1); return k, [x for x in map(get, us) if x]

shards = {i: (json.load(open(f'{OUT}{i:02d}.json')) if os.path.exists(f'{OUT}{i:02d}.json') else {}) for i in range(32)}
added = []; touched = set()
with ThreadPoolExecutor(4) as ex:
    for n, (k, out) in enumerate(ex.map(job, sorted(urls.items())), 1):
        if out: shards[h(k)][k] = out; added.append(k); touched.add(h(k))
        if n % 200 == 0: print(n, file=sys.stderr, flush=True)
for i in touched:
    json.dump(shards[i], open(f'{OUT}{i:02d}.json', 'w'), separators=(',', ':'))
json.dump(sorted(have | set(added)), open(OUT + 'index.json', 'w'))
tot = sum(os.path.getsize(f'{OUT}{i:02d}.json') for i in range(32))
print('added', len(added), 'images; total', round(tot / 1e6, 1), 'MB; largest shard',
      round(max(os.path.getsize(f'{OUT}{i:02d}.json') for i in range(32)) / 1e6, 2), 'MB', file=sys.stderr)
