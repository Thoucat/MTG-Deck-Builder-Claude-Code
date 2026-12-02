import json, gzip, re, io, time, base64, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
S='/tmp/claude-0/-home-user/78fe3794-ec62-540f-ac19-c5dcd48e11b0/scratchpad/'
P='/home/user/mtg-deck-assistant/'; OUT=P+'imgs/'
norm=lambda n: re.split(r'\s+//?\s+', n)[0].replace('’',"'").replace('‘',"'").strip().lower()
have=set(json.load(open(OUT+'index.json')))
rows=json.load(open(P+'cards.json')); e=json.load(open(P+'edhrec.json')); want=set()
for v in e['commanders'].values(): want|={norm(c[0]) for c in v['cards']}
for v in e['combos'].values():
    for c in v: want|={norm(x) for x in c['cards']}
for ci in ['WB','G','BRG','W']:
    ok=sorted([r for r in rows if r[8] and 'B' not in r[5] and set(r[4])<=set(ci) and 'Basic' not in r[3]], key=lambda r:r[8])
    want|={norm(r[0]) for r in ok[:250]}
want|={norm(n) for n in json.load(open(S+'recnames.json'))}
keys=want-have
urls={}
with gzip.open(S+'sf2/oracle.jsonl.gz','rt') as fh:
    for line in fh:
        c=json.loads(line); k=norm(c['name'])
        if k not in keys or c.get('layout') in ('art_series','token'): continue
        u=[c['image_uris']['normal']] if c.get('image_uris') else [f['image_uris']['normal'] for f in c.get('card_faces',[]) if f.get('image_uris')]
        if u and k not in urls: urls[k]=u
print('want',len(keys),'found',len(urls),'missing',sorted(keys-set(urls))[:8], flush=True)
def get(u):
    for a in range(4):
        try:
            d=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'DeckLab/1.0','Accept':'image/*'}),timeout=30).read()
            im=Image.open(io.BytesIO(d)).convert('RGB'); im=im.resize((336, round(im.height*336/im.width)), Image.LANCZOS)
            b=io.BytesIO(); im.save(b,'WEBP',quality=72,method=5); return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
        except Exception as ex: time.sleep(1+a*2)
    return None
def job(kv):
    k,us=kv; time.sleep(0.1); return k,[x for x in map(get,us) if x]
def h(s):
    x=5381
    for ch in s.encode('utf-8'): x=((x*33)^ch)&0xffffffff
    return x%32
shards={i:json.load(open(f'{OUT}{i:02d}.json')) for i in range(32)}
n=0; added=[]
with ThreadPoolExecutor(4) as ex:
    for k,out in ex.map(job, sorted(urls.items())):
        n+=1
        if out: shards[h(k)][k]=out; added.append(k)
        if n%100==0: print(n, flush=True)
tot=0
for i,v in shards.items():
    p=f'{OUT}{i:02d}.json'; json.dump(v,open(p,'w'),separators=(',',':')); tot+=os.path.getsize(p)
idx=sorted(have|set(added)); json.dump(idx,open(OUT+'index.json','w'))
print('added',len(added),'index',len(idx),'total MB',round(tot/1e6,1),'max shard MB',round(max(os.path.getsize(f'{OUT}{i:02d}.json') for i in range(32))/1e6,2), flush=True)
