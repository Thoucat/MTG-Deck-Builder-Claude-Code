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
R = lambda p: re.compile(p, re.I|re.S)
pats = {
 'ramp': [R(r"search your library for [^.]{0,80}?\b(lands?|forests?|plains|islands?|swamps?|mountains?|basic|gates?|deserts?)\b[^.]*?onto the battlefield"), R(r'\badd \{'), R(r'\badd (one|two|three|x) mana'), R(r'add .{0,30}mana of any'), R(r'search your library for .{0,60}land cards?.{0,80}onto the battlefield'), R(r'put .{0,30}land cards? .{0,40}onto the battlefield'), R(r'search your library for .{0,40}(forest|plains|island|swamp|mountain|basic)[^.]{0,60}onto the battlefield'), R(r'play an additional land|play two additional lands|additional lands? on each')],
 'draw': [R(r'(?<!opponent )(?<!opponents )\bdraws? (a|two|three|four|five|x|that many|cards|an additional)\b'), R(r'\bdraw cards equal')],
 'tutor': [R(r'search your library for (a|an|up to \w+) (?!(basic )?(land|plains|island|swamp|mountain|forest|snow land))[^.]{0,40}cards?')],
 'removal': [R(r'(destroy|exile) target (creature|artifact|enchantment|planeswalker|permanent|nonland|nonartifact|noncreature|nonenchantment|attacking|blocking|tapped|legendary|battle)'), R(r'deals? (\d+|x|that much) damage to (target creature|any target|target .{0,20}creature|target planeswalker)'), R(r'target creature (an opponent controls )?gets -'), R(r'\bfights? (target|up to one target|another target)'), R(r'(target player|target opponent|each opponent) sacrifices'), R(r'(destroy|exile) (up to (one|two|three|x) )?target'), R(r'exile (another|each) target'), R(r'(shuffles?|puts?) target [^.]{0,40}(permanent|creature|artifact|enchantment)[^.]{0,30}into (its|their) owner.s library'), R(r'puts? target [^.]{0,40}(on the bottom|on top) of (its|their) owner.s library'), R(r'the owner of target [^.]{0,30}shuffles it')],
 'sweeper': [R(r'(destroy|exile) all (creatures|nonland|permanents|artifacts|enchantments|other creatures|nontoken|creatures and|attacking)'), R(r'all creatures get -'), R(r'damage to each creature'), R(r'each (player|opponent) sacrifices (all|a creature|two|three)'), R(r'return all (nonland )?(creatures|permanents) to'), R(r'(put|puts|shuffle|shuffles) all (nonland |other )?(creatures|permanents)')],
 'interaction': [R(r'counter target'), R(r'(target (player|opponent)|each opponent) (reveals .{0,40} )?discards?'), R(r'(players|opponents) can.t cast'), R(r'that player discards|reveals (their|his or her) hand'), R(r"return target (nonland )?(creature|permanent|artifact|enchantment)[^.]{0,30} to (its|their) owner'?s? hand"), R(r'tap target .{0,40}(it|they) (doesn|don)')],
 'recursion': [R(r'from your graveyard (on)?to (the battlefield|your hand)'), R(r'return .{0,60}from (your|a) graveyard'), R(r'(cast|play) .{0,40}from your graveyard'), R(r'return (it|this card) to (the battlefield|its owner|your hand)')],
 'protection': [R(r'(gains?|have|has) (hexproof|indestructible|shroud|protection from)'), R(r'phases? out'), R(r'(creatures|permanents) you control (gain|have) (hexproof|indestructible)')],
 'finisher': [R(r'you win the game'), R(r'(each|target) opponent loses (\d+|x|half|that much)'), R(r'additional combat phase'), R(r'creatures you control (get \+\d+/\+\d+ and )?(gain|have) trample'), R(r'double (the )?(damage|power)'), R(r'lose the game'), R(r'infect')],
}
themes = {
 'lifegain': R(r'\bgains? (\d+|x|that much)? ?life|whenever you gain life|lifelink'),
 'drain': R(r'(each opponent|target player|target opponent) loses (\d+|x|that much|life)'),
 'tokens': R(r'create (a|an|one|two|three|four|five|x|that many|\d+) .{0,60}tokens?'),
 'counters': R(r'\+1/\+1 counters?|proliferate'),
 'sacrifice': R(r'sacrifice (a|another|an?) (creature|permanent|artifact)|whenever .{0,30}(dies|is put into a graveyard)'),
 'landfall': R(r'landfall|whenever a land (you control )?enters|whenever .{0,20}lands? enters'),
 'graveyard': R(r'from your graveyard|mill|cards? in your graveyard|dredge|surveil'),
 'equipment': R(r'\bequip\b|equipped creature|\baura\b|enchanted creature'),
 'stompy': R(r'power (\d|x) or greater|greatest power|trample'),
 'flying': R(r'\bflying\b'),
}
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
        tags = []
        is_land = 'Land' in tl.split('//')[0]
        if is_land: tags.append('land')
        for k,ps in pats.items():
            if k=='ramp' and is_land: continue
            # "exile target creature you control" (blink) or "destroy target land you control" isn't removal
            src_ = re.sub(r'target [^.;]{0,50}?you (control|own)', 'your own permanent', low) if k in ('removal', 'interaction') else low
            # graveyard hate ("exile up to one target card from a graveyard") isn't removal either
            if k=='removal': src_ = re.sub(r'target cards? (from|in) [^.;]{0,30}graveyards?|target player.s graveyard', 'a graveyard card', src_)
            if any(p.search(src_) for p in ps): tags.append(k)
        for k,p in themes.items():
            if p.search(low): tags.append(k)
        if 'Equipment' in tl: tags.append('equipment')
        tags = list(dict.fromkeys(tags))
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
