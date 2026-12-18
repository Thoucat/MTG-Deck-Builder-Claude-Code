import json, gzip, re, sys
src, outdir = sys.argv[1], sys.argv[2]
rows, texts = [], []
def T(c):
    if c.get('card_faces') and not c.get('oracle_text'):
        return '\n//\n'.join((f.get('name','')+': '+f.get('oracle_text','')) for f in c['card_faces'])
    return c.get('oracle_text','') or ''
def cost(c):
    if c.get('mana_cost'): return c['mana_cost']
    if c.get('card_faces'): return c['card_faces'][0].get('mana_cost','')
    return ''
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tagger import final_tags, claude_read
# The Game Changers in the Permanent Fast Mana group (Commander Brackets update, 14 Dec 2026). Scryfall marks Game Changers but not
# their group, so this list is kept by hand: bracket 3 allows none of them, bracket 4 at most three. Flag 'F', always with 'G'.
FAST_MANA = {"Ancient Tomb","Chrome Mox","Gaea's Cradle","Grim Monolith","Lion's Eye Diamond","Mana Vault","Mishra's Workshop",
             "Mox Diamond","Serra's Sanctum","Mox Opal","Mox Amber","Gemstone Caverns"}
n=0
def cards_in(path):
    # Scryfall's bulk file (a JSON array), or the same cards one per line, optionally gzipped
    with (gzip.open if path.endswith('.gz') else open)(path, 'rt', encoding='utf-8') as f:
        first = f.read(1); f.seek(0)
        if first == '[': yield from json.load(f)
        else:
            for line in f:
                if line.strip(): yield json.loads(line)
if True:
    for c in cards_in(src):
        leg = c.get('legalities',{}).get('commander')
        if leg not in ('legal','banned'): continue
        if c.get('layout') in ('token','double_faced_token','art_series','emblem','planar','scheme','vanguard'): continue
        tl = c.get('type_line','')
        if not tl and c.get('card_faces'): tl = ' // '.join(x.get('type_line','') for x in c['card_faces'])
        text = T(c); low = text.lower().replace(c['name'].lower(),'CARDNAME')
        is_land = 'Land' in tl.split('//')[0]
        # roles and themes: tools/tagger.py (patterns, replaced by the roles Claude read where tools/roles_claude*.json has them)
        tags = final_tags(c['name'], tl, text)
        fl = ''
        if c.get('game_changer'): fl += 'G'
        if c.get('game_changer') and c['name'] in FAST_MANA: fl += 'F'
        if leg=='banned': fl += 'B'
        if re.search(r'take an extra turn|takes an extra turn', low): fl += 'T'
        if re.search(r'destroy all lands|each player sacrifices .{0,30}lands|destroy all (nonbasic )?lands', low): fl += 'M'
        if c.get('reserved'): fl += 'R'
        if is_land and re.search(r'(this land|cardname) enters tapped', low) and not re.search(r'enters tapped unless|unless you|you may pay|if you don.t|you may reveal', low): fl += 'E'
        if re.search(r'can be your commander', low) or ('Legendary' in tl.split('//')[0] and 'Creature' in tl.split('//')[0]): fl += 'C'
        if re.search(r'a deck can have any number|a deck can have up to', low): fl += 'A'
        if claude_read(c['name']): fl += 'K'   # roles read by Claude (tools/roles_claude*.json), so the app doesn't ask again
        ps = [float(c['prices'][k]) for k in ('usd','usd_foil','usd_etched') if c.get('prices',{}).get(k)]
        p = min(ps) if ps else None
        pb = 0 if p is None else (1 if p<1 else 2 if p<5 else 3 if p<20 else 4)
        pm = c.get('produced_mana') or []
        rows.append([c['name'], cost(c), c.get('cmc',0), tl, ''.join(c.get('color_identity',[])), fl, pb, ','.join(tags), c.get('edhrec_rank') or 0, ''.join(x for x in pm if x in 'WUBRGC')])
        pt = ''
        if c.get('power') is not None: pt = f"\n[{c['power']}/{c['toughness']}]"
        elif c.get('loyalty'): pt = f"\n[Loyalty {c['loyalty']}]"
        texts.append([c['name'], text + pt])
        n+=1
rows.sort(key=lambda r:r[0]); texts.sort(key=lambda r:r[0])
def dump(path, arr):
    with open(path,'w') as o:
        o.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',',':')) for r in arr) + '\n]\n')
dump(outdir+'/cards.json', rows); dump(outdir+'/texts.json', texts)
print(n)
