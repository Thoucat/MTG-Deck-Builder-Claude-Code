"""One-time move from imgs/NN.json shards (base64 data URLs) to one WebP file per card face in img/.

img/<slug>.webp is the front face, img/<slug>.2.webp the back face of a double-faced card.
img/index.json is {"cards": [every card key with an image], "back": [keys that also have a back face]}.
A deck then downloads only the cards it shows (about 25 KB each) instead of whole 6 MB shards.
Usage (from the repository root): python3 tools/split_images.py
"""
import base64, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from imgslug import slug
OUT = 'img/'; os.makedirs(OUT, exist_ok=True)
cards, back, seen = [], [], {}
for i in range(32):
    p = f'imgs/{i:02d}.json'
    if not os.path.exists(p): continue
    for k, faces in json.load(open(p)).items():
        s = slug(k)
        if s in seen and seen[s] != k: sys.exit(f'two cards share the file name {s}: {seen[s]!r} and {k!r}')
        seen[s] = k; cards.append(k)
        for n, u in enumerate(faces[:2]):
            open(f'{OUT}{s}{".2" if n else ""}.webp', 'wb').write(base64.b64decode(u.split(',', 1)[1]))
        if len(faces) > 1: back.append(k)
json.dump({'cards': sorted(cards), 'back': sorted(back)}, open(OUT + 'index.json', 'w'), separators=(',', ':'))
print(len(cards), 'cards,', len(back), 'with a back face')
