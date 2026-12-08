"""Card images are published as packs: img/pNNN.webp, each the WebP files of about 15 cards laid end to end.

Why packs: an artifact version may hold at most 512 files, so one file per card (6,000+) cannot be published,
and the old 32 shards of 6 MB made a deck download about 185 MB. Cards are packed by color identity, then by
EDHREC rank, so a deck's cards share few packs: a deck downloads about 15 MB the first time, then the browser
keeps them.

img/index.json: {"packs": N, "cards": [card keys], "loc": [[pack, offset, length(, back face length)], ...]}
(loc[i] belongs to cards[i]; a back face starts right after its front face). The page reads a pack once and
cuts each card out of it (imgSrc() in index.html).

Usage (from the repository root):
  python3 tools/imgpack.py unpack [dir=build/img]   one WebP per face: <slug>.webp, back face <slug>.2.webp
  python3 tools/imgpack.py pack [dir=build/img] [packs=400]   rebuild img/ from that folder
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__)); from imgslug import slug
OUT = 'img/'

def unpack(d='build/img'):
    os.makedirs(d, exist_ok=True)
    idx = json.load(open(OUT + 'index.json')); packs = {}
    names = {}
    for k, l in zip(idx['cards'], idx['loc']):
        if l[0] not in packs: packs[l[0]] = open(f'{OUT}p{l[0]:03d}.webp', 'rb').read()
        b = packs[l[0]]; s = slug(k); names[s] = k
        open(f'{d}/{s}.webp', 'wb').write(b[l[1]:l[1] + l[2]])
        if len(l) > 3: open(f'{d}/{s}.2.webp', 'wb').write(b[l[1] + l[2]:l[1] + l[2] + l[3]])
    json.dump(names, open(f'{d}/names.json', 'w'), separators=(',', ':'))
    print(len(idx['cards']), 'cards unpacked to', d)

def pack(d='build/img', n=400):
    names = json.load(open(f'{d}/names.json'))   # slug -> card key
    rows = {r[0].lower(): r for r in json.load(open('cards.json'))}
    def order(k):
        r = rows.get(k); ci = r[4] if r else ''; rank = (r[8] if r else 0) or 10 ** 6
        return (len(ci), ci, rank, k)
    keys = sorted(names.values(), key=order)
    face = lambda k, b: f'{d}/{slug(k)}{".2" if b else ""}.webp'
    size = {k: os.path.getsize(face(k, 0)) + (os.path.getsize(face(k, 1)) if os.path.exists(face(k, 1)) else 0) for k in keys}
    per = sum(size.values()) / n
    for f in os.listdir(OUT):
        if f.startswith('p') and f.endswith('.webp'): os.remove(OUT + f)
    loc, p, acc, buf, done = [], 0, 0, bytearray(), 0
    def flush():
        open(f'{OUT}p{p:03d}.webp', 'wb').write(buf)
    for k in keys:
        a = open(face(k, 0), 'rb').read(); l = [p, len(buf), len(a)]; buf += a
        if os.path.exists(face(k, 1)):
            b = open(face(k, 1), 'rb').read(); l.append(len(b)); buf += b
        loc.append(l); acc += size[k]
        if acc >= per * (p + 1) and p < n - 1:
            flush(); p += 1; buf = bytearray()
    if buf: flush()
    json.dump({'packs': p + 1, 'cards': keys, 'loc': loc}, open(OUT + 'index.json', 'w'), separators=(',', ':'))
    print(len(keys), 'cards in', p + 1, 'packs,', round(sum(size.values()) / 1e6, 1), 'MB')

if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in ('pack', 'unpack'): sys.exit(__doc__)
    if a[0] == 'unpack': unpack(*a[1:2])
    else: pack(a[1] if len(a) > 1 else 'build/img', int(a[2]) if len(a) > 2 else 400)
