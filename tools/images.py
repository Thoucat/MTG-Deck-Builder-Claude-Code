import json, gzip, re, glob, io, time, base64, os, sys, urllib.request
from PIL import Image
S='/tmp/claude-0/-home-user/78fe3794-ec62-540f-ac19-c5dcd48e11b0/scratchpad/'
OUT='/home/user/mtg-deck-assistant/imgs/'; os.makedirs(OUT, exist_ok=True)
norm=lambda n: re.split(r'\s+//?\s+', n)[0].replace('’',"'").replace('‘',"'").strip().lower()
names=set()
for f in glob.glob(S+'readback4/lab/*.json'):
    raw=json.load(open(f)); d=raw.get('data',raw)
    if 'items' in d: names.update(n for n,_ in d['items'])
    if 'cards' in d:
        for sec in d['cards'].values(): names.update(c['name'] for c in sec)
        for s in d.get('suggestions',[]): names.add(s['card']); s.get('replaces') and names.add(s['replaces'])
keys={norm(n) for n in names}
urls={}
with gzip.open(S+'sf/oracle.jsonl.gz','rt') as fh:
    for line in fh:
        c=json.loads(line)
        if c.get('legalities',{}).get('commander') not in ('legal','banned'): continue
        k=norm(c['name']); faces=[norm(x) for x in c['name'].split(' // ')]
        hit = k if k in keys else next((f for f in faces if f in keys), None)
        if not hit or hit in urls and ' // ' not in c['name'] and False: continue
        if not hit: continue
        u=[]
        if c.get('image_uris'): u=[c['image_uris']['normal']]
        elif c.get('card_faces'): u=[f['image_uris']['normal'] for f in c['card_faces'] if f.get('image_uris')]
        if u and (hit not in urls or k==hit): urls[hit]=u
print('names',len(keys),'with images',len(urls),'missing',sorted(keys-set(urls))[:10], flush=True)
def h(s):
    x=5381
    for ch in s.encode('utf-8'): x=((x*33)^ch)&0xffffffff
    return x%32
shards={i:{} for i in range(32)}
n=0
for k,us in sorted(urls.items()):
    out=[]
    for u in us:
        for attempt in range(4):
            try:
                req=urllib.request.Request(u,headers={'User-Agent':'DeckLab/1.0','Accept':'image/*'})
                data=urllib.request.urlopen(req,timeout=30).read(); break
            except Exception as e:
                time.sleep(1+attempt*2); data=None
        time.sleep(0.08)
        if not data: continue
        im=Image.open(io.BytesIO(data)).convert('RGB'); im=im.resize((336, round(im.height*336/im.width)), Image.LANCZOS)
        b=io.BytesIO(); im.save(b,'WEBP',quality=72,method=5)
        out.append('data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode())
    if out: shards[h(k)][k]=out
    n+=1
    if n%100==0: print(n, flush=True)
tot=0
for i,v in shards.items():
    p=f'{OUT}{i:02d}.json'; json.dump(v,open(p,'w'),separators=(',',':')); tot+=os.path.getsize(p)
print('done', n, 'total MB', round(tot/1e6,1), flush=True)
