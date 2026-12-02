"""Goldfish simulator: plays a Commander deck solo with simple, sensible play rules and reports how it runs.
Rules: London mulligan (first mulligan free in Commander); keep 2-5 lands, or 2+ lands with ramp.
Each turn: draw (not turn 1), play a land (untapped unless it says it enters tapped),
cast ramp first, then the commander when affordable, then the most expensive castable spells.
Mana dorks/rocks add 1 mana from the next turn (Sol Ring 2); land-fetch ramp puts a land into play."""
import json, re, random, glob, sys, statistics, collections
S='/tmp/claude-0/-home-user/78fe3794-ec62-540f-ac19-c5dcd48e11b0/scratchpad/'
rows=json.load(open('/home/user/mtg-deck-assistant/cards.json'))
texts={r[0]:r[1] for r in json.load(open('/home/user/mtg-deck-assistant/texts.json'))}
norm=lambda n: re.split(r'\s+//?\s+', n)[0].replace('’',"'").strip().lower()
db={}
for r in rows: db.setdefault(norm(r[0]),r)
for r in rows:
    for f in r[0].split(' // ')[1:]: db.setdefault(norm(f),r)
BASIC={'plains','island','swamp','mountain','forest','wastes'}
def info(name):
    r=db.get(norm(name)); k=norm(name)
    if not r: return dict(name=name, land=k in BASIC, cmc=0, ramp=0, fetch=0, tapped=False, produces='')
    t=texts.get(r[0],'').lower(); typ=r[3].split(' // ')[0]
    land='Land' in typ
    tapped = land and ('enters tapped' in t and 'unless' not in t)
    ramp=0; fetch=0
    if not land and 'ramp' in r[7].split(','):
        if re.search(r'search your library for .{0,60}(land|forest|plains|island|swamp|mountain|basic).{0,80}onto the battlefield', t): fetch = 2 if 'two basic' in t or 'up to two' in t else 1
        elif norm(r[0])=='sol ring': ramp=2
        elif re.search(r'\{t\}: add', t) or 'add one mana' in t or re.search(r'add \{', t): ramp=1
        elif 'additional land' in t: ramp=0
    pt=re.search(r'\[(\d+|\*)/(\d+|\*)\]', texts.get(r[0],'')); power = int(pt.group(1)) if pt and pt.group(1).isdigit() else 0
    creature = 'Creature' in typ
    reduce_power = 'costs {x} less to cast, where x is the total power' in t
    return dict(name=r[0], land=land, cmc=0 if land else int(round(r[2])), ramp=ramp, fetch=fetch, tapped=tapped, produces=r[9], ci=r[4], cost=r[1], power=power if creature else 0, creature=creature, reduce_power=reduce_power)
def load(dirp):
    out={}
    for f in glob.glob(dirp+'/deck_*.json'):
        raw=json.load(open(f)); d=raw.get('data',raw)
        lib=[]
        for c in d['cards']['main']: lib += [c['name']]*c['q']
        out[d['name']]={'cmd':d['cards']['cmd'][0]['name'], 'lib':lib}
    return out
def keepable(hand):
    L=sum(1 for c in hand if c['land']); R=sum(1 for c in hand if c['ramp'] or c['fetch'])
    return (2<=L<=5) and (L>=3 or R>=1 or sum(1 for c in hand if not c['land'] and c['cmc']<=2)>=2)
def game(lib, cmd, rng, turns=8, log=False):
    cards=[info(n) for n in lib]; commander=info(cmd)
    mull=0
    while True:
        rng.shuffle(cards); hand=cards[:7]; deck=cards[7:]
        if keepable(hand) or mull>=3: break
        mull+=1
    bottom = max(0, mull-1)  # first mulligan free
    if bottom:
        hand.sort(key=lambda c:(c['land'] and sum(x['land'] for x in hand)>4, -c['cmc']), reverse=False)
        # put the most expensive spells on the bottom
        spells=sorted([c for c in hand if not c['land']], key=lambda c:-c['cmc'])[:bottom]
        for c in spells: hand.remove(c); deck.append(c)
    board_power=0; m4=m6=l4=l6=0; tapped_turns=0
    lands=0; tapped_land_next=0; rocks=0; rocks_next=0; cmd_turn=None; cast_mv=0; missed=0; spells_cast=0
    stuck_turn4=0; events=[]
    for t in range(1, turns+1):
        if t>1 and deck: hand.append(deck.pop(0))
        rocks += rocks_next; rocks_next=0
        land_play=[c for c in hand if c['land']]
        avail_from_new=0
        if land_play:
            land_play.sort(key=lambda c:c['tapped'])  # untapped first
            l=land_play[0]; hand.remove(l); lands+=1; avail_from_new = 0 if l['tapped'] else 1
            if l['tapped'] and t<=6: tapped_turns+=1
            ev=f"plays {l['name']}{' (tapped)' if l['tapped'] else ''}"
        else:
            missed+= 1 if t<=6 else 0; ev='misses a land drop'
        mana = lands - (1 if land_play and land_play[0]['tapped'] else 0) + rocks
        casts=[]
        # ramp first
        for c in sorted([c for c in hand if (c['ramp'] or c['fetch']) and not c['land']], key=lambda c:c['cmc']):
            if c['cmc']<=mana:
                mana-=c['cmc']; hand.remove(c); spells_cast+=1; casts.append(c['name']); board_power+=c['power']
                if c['ramp']: rocks_next+=c['ramp']
                if c['fetch']: lands+=c['fetch']
        if t==4: m4=mana+0; l4=lands
        if t==6: m6=mana+0; l6=lands
        ccost = max(2, commander['cmc'] - board_power) if commander['reduce_power'] else commander['cmc']
        if cmd_turn is None and ccost<=mana:
            mana-=ccost; cmd_turn=t; casts.append(cmd+f' (commander, {ccost} mana)'); board_power+=commander['power']
        for c in sorted([c for c in hand if not c['land']], key=lambda c:-c['cmc']):
            if c['cmc']<=mana:
                mana-=c['cmc']; hand.remove(c); spells_cast+=1; cast_mv+=c['cmc']; casts.append(c['name']); board_power+=c['power']
        if t==4: stuck_turn4=sum(1 for c in hand if not c['land'] and c['cmc']>lands+rocks)
        events.append(f"T{t}: {ev}; {('casts '+', '.join(casts)) if casts else 'casts nothing'}; {lands} lands, {rocks+rocks_next} rock/dork mana, {len(hand)} cards in hand")
    return dict(m4=m4, m6=m6, l4=l4, l6=l6, tapped_turns=tapped_turns, mull=mull, cmd_turn=cmd_turn or 99, lands4=lands, missed=missed, cast_mv=cast_mv, spells=spells_cast, stuck4=stuck_turn4, mana6=lands+rocks, events=events, hand_end=len(hand))
def sim(name, d, n=3000, seed=7):
    rng=random.Random(seed); res=[game(d['lib'], d['cmd'], rng) for _ in range(n)]
    cmd_t=[r['cmd_turn'] for r in res]
    return dict(deck=name, games=n,
        mulligan_rate=round(100*sum(r['mull']>0 for r in res)/n,1),
        two_plus_mulls=round(100*sum(r['mull']>=2 for r in res)/n,1),
        cmd_on_curve=round(100*sum(c<=info(d['cmd'])['cmc'] for c in cmd_t)/n,1),
        cmd_by_t4=round(100*sum(c<=4 for c in cmd_t)/n,1),
        cmd_median=statistics.median(cmd_t),
        lands_t4=round(statistics.mean(r['l4'] for r in res),2), mana_t4=round(statistics.mean(r['m4'] for r in res),2),
        four_mana_t4=round(100*sum(r['m4']>=4 for r in res)/n,1), mana_t6=round(statistics.mean(r['m6'] for r in res),2),
        stuck_on_2_lands_t4=round(100*sum(r['l4']<=2 for r in res)/n,1),
        tapped_land_turns_by_t6=round(statistics.mean(r['tapped_turns'] for r in res),2),
        mana_spent_8turns=round(statistics.mean(r['cast_mv'] for r in res),1),
        spells_cast_8turns=round(statistics.mean(r['spells'] for r in res),1),
        stuck_t4=round(statistics.mean(r['stuck4'] for r in res),2),
        hand_end=round(statistics.mean(r['hand_end'] for r in res),1)), res
if __name__=='__main__':
    decks=load(sys.argv[1])
    for name,d in decks.items():
        st,res=sim(name,d)
        print(json.dumps(st))
        rng=random.Random(11)
        for g in range(1):
            r=game(d['lib'], d['cmd'], rng)
            print(f'  -- sample game {g+1} (mulligans: {r["mull"]})'); [print('    '+e) for e in r['events'][:7]]
