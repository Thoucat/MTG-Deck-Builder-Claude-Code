// The playtest reads more commander triggers (recommendation quality sweep): landfall, spell-cast, dies, enters and
// beginning-of-combat triggers fire about once a turn before combat ('trig'), enter triggers once per cast ('etb'),
// and cheap tap abilities once a turn. Big or uncertain effects are capped, and "tap N untapped" abilities stay out.
// node -r ./tests/serve-hook.js tests/cmdtrig1.js
const {chromium}=require('playwright');
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:[]})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000);
  const r = await p.evaluate(async ()=>{ const L=window.__lab; await L.loadTexts();
    const a = n => L.cmdHooks(n).atk; const pick = (n, k) => a(n).find(e=>e[k]);
    return { tifa: pick('Tifa Lockhart','selfDbl'), pant: pick('Pantlaza, Sun-Favored','draw'), liesa: pick('Liesa, Shroud of Dusk','drain'),
      kiki: pick('Kiki-Jiki, Mirror Breaker','tokens'), tiamat: pick('Tiamat','tutor'), ezuri: pick('Ezuri, Claw of Progress','grow'),
      lathril: a('Lathril, Blade of the Elves').filter(e=>e.on==='trig'), ruric: pick('Ruric Thar, the Unbowed','drain'),
      braids: a('Braids, Cabal Minion').filter(e=>e.removal), eomer: a('Éomer, King of Rohan'),
      cover: L.simCover(['Sol Ring','Forest'], 'Tifa Lockhart').cmdRead, coverNo: L.simCover(['Sol Ring','Forest'], 'Shalai, Voice of Plenty').cmdRead };
  });
  ok('Tifa doubles her power on landfall, before combat', r.tifa && r.tifa.on==='trig', JSON.stringify(r.tifa));
  ok('Pantlaza\'s discover counts as a card', r.pant && r.pant.on==='trig' && r.pant.draw===1, JSON.stringify(r.pant));
  ok('Liesa drains when players cast spells, capped at 3 a turn', r.liesa && r.liesa.on==='trig' && r.liesa.drain>0 && r.liesa.drain<=3, JSON.stringify(r.liesa));
  ok('Kiki-Jiki copies a creature once a turn', r.kiki && r.kiki.on==='trig' && r.kiki.tokens>0, JSON.stringify(r.kiki));
  ok('Tiamat tutors as she enters', r.tiamat && r.tiamat.on==='etb', JSON.stringify(r.tiamat));
  ok('Ezuri grows a creature at the beginning of combat', r.ezuri && r.ezuri.on==='trig', JSON.stringify(r.ezuri));
  ok('Lathril\'s tap-ten-Elves ability is not a free drain every turn', r.lathril.length===0, JSON.stringify(r.lathril));
  ok('Ruric Thar\'s damage is capped', r.ruric && r.ruric.drain<=3, JSON.stringify(r.ruric));
  ok('Braids, Cabal Minion (symmetric sacrifice) is not read as removal', r.braids.length===0, JSON.stringify(r.braids));
  ok('Éomer, King of Rohan makes you the monarch: a card a turn', r.eomer.some(e=>e.on==='trig' && e.draw===1), JSON.stringify(r.eomer));
  ok('simCover counts Tifa\'s ability as read', r.cover===true, r.cover);
  ok('simCover still says Shalai\'s hexproof ability is not read', r.coverNo===false, r.coverNo);
  const sim = await p.evaluate(async ()=>{ const L=window.__lab;
    const lib = [...Array(36).fill('Forest'), 'Sol Ring','Arcane Signet','Llanowar Elves','Elvish Mystic','Rampant Growth','Cultivate','Kodama\'s Reach','Explosive Vegetation',
      ...Array(55).fill('Grizzly Bears')];
    try { const P = await L.podSim(lib, 'Tifa Lockhart', 1.04, 60, null, {seed:7, noExamples:true, mix:null}); return {ok:true, win:P.sizes[2].win}; } catch(e){ return {ok:false, err:String(e)}; } });
  ok('a Tifa deck playtests without errors', sim.ok, JSON.stringify(sim));
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); console.log(out.some(x=>x.startsWith('FAIL'))?'SOME FAIL':'ALL PASS'); await b.close(); })();
