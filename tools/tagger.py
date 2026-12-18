"""Card roles and themes read from a card's rules text, shared by build_db.py (weekly data) and retag.py (roles only).

Roles are pattern-matched, then replaced by the roles Claude read for a card when tools/roles_claude.json has it, so
everyone gets the same roles whether or not Claude is available to them in the app. The patterns are checked against
those Claude-read roles: python3 tools/retag.py --check
"""
import json, os, re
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

# Patterns added after checking against Claude's reading (Dec 2026). Reminder text in parentheses is removed before these
# and the roles above are matched, so "Cycling (Discard this card: Draw a card.)" or a Blood token's reminder isn't card draw.
EXTRA = {
 'ramp': [R(r'create (a|an|one|two|three|x|\d+) (tapped )?treasure tokens?'), R(r'(creature|artifact|enchantment|instant and sorcery|green|blue|black|red|white|dragon|angel|legendary)[^.]{0,30} spells you cast (from your hand )?cost \{(\d|x)\} less'),
          R(r'add an amount of'), R(r'adds? (one )?(additional )?mana of any type that land produced'), R(r'basic landcycling|landcycling \{')],
 'draw': [R(r'exile the top (card|two cards|three cards|\w+ cards) of your library[^.]*\. (until [^.]*, )?you may (play|cast)'), R(r'you may play (lands|that card|those cards|cards exiled)'),
          R(r'look at the top (\w+) cards of your library[^.]*put (one|two|three|any number|up to \w+|a|an)[^.]{0,60}into your hand'), R(r'play lands from the top of your library'),
          R(r'you become the monarch'), R(r'(?<!its controller )(?<!that player )\binvestigates?\b(?! twice)|investigate twice'), R(r'cast [^.]{0,30}spells? from the top of your library')],
 'removal': [R(r'each player sacrifices an? (creature|nonland permanent)'), R(r'deals? damage equal to (its|their) power to (another )?target (creature|planeswalker)'), R(r'fights? up to one (other )?target'), R(r'deals? damage equal to its power to target creature'),
             R(r'(puts?|owner puts) it on (their|its owner.s) choice of the top or bottom|choice of the top or bottom of (their|its owner.s) library'),
             R(r'damage divided (evenly|as you choose)[^.]{0,40}among any number of (targets|target creatures)'), R(r'loses all abilities and (is|becomes) a [^.]{0,40}with base power and toughness'),
             R(r'deals? (\d+|x) damage to target (attacking|blocking|attacking or blocking) creature'), R(r'each opponent sacrifices an? (creature|nonland permanent|permanent)'),
             R(r'destroy target permanent')],
 'sweeper': [R(r'\boverload\b'), R(r'destroy each (nonland permanent|creature|artifact|permanent)'), R(r'damage divided as you choose among any number of target creatures'),
             R(r'exile all (artifacts|creatures|enchantments|planeswalkers)')],
 'interaction': [R(r"can.t attack you (or planeswalkers you control )?unless"), R(r'(creatures|artifacts|permanents|nonbasic lands)[^.]{0,30} your opponents control enter (the battlefield )?tapped'),
                 R(r"each player can.t cast more than one spell"), R(r'\btap target (creature|permanent|artifact)'), R(r'stun counters?'), R(r'gain control of target'), R(r'exchange control of'),
                 R(r"exile target player.s graveyard|exile (all|each) (cards from all )?graveyards?|exile all cards from all graveyards"), R(r'each opponent sacrifices'),
                 R(r"(owner|owners) of target [^.]{0,30}(puts|put) it on"), R(r'target spell or creature'), R(r'return (those|two target) creatures to their owners. hands'), R(r'tap target (creature|permanent) or land')],
 'protection': [R(r'(other )?(creatures|permanents|artifacts|creature|permanent) (you control|cards?)[^.]{0,60}(have|has|gain|gains|get) [^.]{0,60}\b(hexproof|indestructible|ward)\b'),
                R(r'target (creature|permanent)[^.]{0,30} gains? [^.]{0,30}\b(hexproof|indestructible)\b'), R(r'\bregenerate (it|target)'), R(r'prevent all (combat )?damage that would be dealt (this turn )?(by|to)'), R(r"can.t be the target of"),
                R(r'when (enchanted|this) creature dies, return (it|that card|this card)')],
 'recursion': [R(r'return (that card|it) to the battlefield'), R(r'from your graveyard on (top|the bottom) of your library'), R(r'from a graveyard onto the battlefield'),
               R(r'put target creature card [^.]{0,40}graveyard onto the battlefield|choose target creature card in a graveyard'), R(r'return a permanent card from among them to your hand')],
 'tutor': [R(r'(plains|island|swamp|mountain|forest)cycling'), R(r'search your library for a land card, put (it|that card) onto the battlefield')],
 'finisher': [R(r'each opponent loses (two|three) times'), R(r'(creatures you control|attacking creatures you control|equipped creature|enchanted creature) (have|has|gains?) double strike'),
              R(r"each creature you control [^.]{0,40}can.t be blocked by more than one"), R(r'mills? cards equal to your life total')],
}
# Pattern hits that aren't the role: a land that cycles isn't draw, "destroy target Aura" isn't removal, "loot" (draw then discard) isn't card advantage
NOT = {
 'draw': [R(r'^[^.]*\bdraw a card, then discard a card\.?$')],
 'removal': [R(r'destroy target aura\b')],
 'finisher': [R(r'\bextort\b'), R(r'\binfect\b')],
}
ROLES = list(pats.keys())
def strip_reminder(t):
    return re.sub(r'\([^()]*\)', '', t)
def tags_for(name, type_line, text):
    """Roles and themes for one card, in the order the app shows them."""
    low = text.lower().replace(name.lower(), 'CARDNAME')
    for face in name.split(' // '): low = low.replace(face.lower(), 'CARDNAME')
    bare = strip_reminder(low)
    tags = []
    is_land = 'Land' in type_line.split('//')[0]
    if is_land: tags.append('land')
    for k in ROLES:
        if k == 'ramp' and is_land: continue
        # "exile target creature you control" (blink) or "destroy target land you control" isn't removal
        # mana abilities often live in a token's reminder text (Treasure, Powerstone, Lander), so ramp reads the full text
        base = low if k == 'ramp' else bare
        src_ = re.sub(r'target [^.;]{0,50}?you (control|own)', 'your own permanent', base) if k in ('removal', 'interaction') else base
        # graveyard hate ("exile up to one target card from a graveyard") isn't removal either
        if k == 'removal': src_ = re.sub(r'target cards? (from|in) [^.;]{0,30}graveyards?|target player.s graveyard', 'a graveyard card', src_)
        # an edict on each opponent is spot removal, not a board wipe
        if k == 'sweeper': src_ = re.sub(r'each (player|opponent) sacrifices an? (creature|permanent)', 'edict', src_)
        # playing lands from the graveyard is land ramp, not getting cards back
        if k == 'recursion': src_ = re.sub(r'play lands from your graveyard', 'land play', src_)
        hit = any(p.search(src_) for p in pats[k] + EXTRA.get(k, [])) and not any(p.search(src_) for p in NOT.get(k, []))
        if hit: tags.append(k)
    for k, p in themes.items():
        if p.search(low): tags.append(k)
    if 'Equipment' in type_line: tags.append('equipment')
    return list(dict.fromkeys(tags))
# Roles Claude read for a card (the roles the app asks Claude for), keyed by lowercase front-face name.
# roles_claude.json: roles and themes for the cards in the app owner's decks and collection (read in the app).
# roles_claude_core.json: roles only, for the 1,000 most-played other nonland cards (read for the shared data, Dec 2026);
# their themes still come from the patterns.
_CLAUDE = None
CORE = {'ramp', 'draw', 'removal', 'sweeper', 'interaction', 'protection', 'recursion', 'tutor', 'finisher'}
def claude_roles():
    global _CLAUDE
    if _CLAUDE is None:
        here = os.path.dirname(os.path.abspath(__file__)); _CLAUDE = {}
        for f, full in (('roles_claude_core.json', False), ('roles_claude.json', True)):
            p = os.path.join(here, f)
            if os.path.exists(p):
                for k, v in json.load(open(p)).items(): _CLAUDE[k] = (v, full)
    return _CLAUDE
def claude_read(name):
    return name.split(' // ')[0].lower() in claude_roles()
def final_tags(name, type_line, text):
    t = tags_for(name, type_line, text)
    hit = claude_roles().get(name.split(' // ')[0].lower())
    if hit is None: return t
    roles, full = hit
    keep = ['land'] if 'Land' in type_line.split('//')[0] else []
    themes = [x for x in (roles if full else t) if x not in CORE and x != 'land']
    if 'Equipment' in type_line and 'equipment' not in themes: themes.append('equipment')
    return list(dict.fromkeys(keep + [x for x in roles if x in CORE] + themes))
