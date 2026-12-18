// The playtest reads commander attack, combat-damage and end-step triggers (fix C, sharing with friends):
// cmdAttack parses the common ones, simCover counts the commander as read, and a commander whose trigger is
// read plays out (tokens, Treasure, cheats show up in the sim's trigger count).
// node -r ./tests/serve-hook.js tests/cmdatk1.js
const {chromium}=require('playwright');
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:[]})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000);
  const r = await p.evaluate(async ()=>{ const L=window.__lab; await L.loadTexts();
    const h = n => L.cmdHooks(n); const a = n => h(n).atk;
    const pick = (n, k) => a(n).find(e=>e[k]);
    return {
      kaalia: pick('Kaalia of the Vast', 'cheat'), gishath: pick('Gishath, Sun\'s Avatar', 'cheat'), yuriko: a('Yuriko, the Tiger\'s Shadow'),
      ziatora: pick('Ziatora, the Incinerator', 'sac'), lathril: pick('Lathril, Blade of the Elves', 'tokens'), atraxa: pick('Atraxa, Praetors\' Voice', 'grow'),
      miirym: h('Miirym, Sentinel Wyrm').copyType, plain: a('Llanowar Elves').length,
      cover: L.simCover(['Sol Ring','Llanowar Elves','Forest'], 'Kaalia of the Vast').cmdRead };
  });
  ok('Kaalia puts a creature from hand onto the battlefield when she attacks', r.kaalia && r.kaalia.on==='cmd' && r.kaalia.cheat==='hand', JSON.stringify(r.kaalia));
  ok('Gishath reveals and cheats from the deck on combat damage', r.gishath && r.gishath.on==='cmdHit' && r.gishath.cheat==='deck', JSON.stringify(r.gishath));
  ok('Yuriko\'s combat-damage trigger is read', r.yuriko.length>=1 && r.yuriko.some(e=>e.on==='hit' || e.on==='cmdHit'), JSON.stringify(r.yuriko));
  ok('Ziatora\'s end-step sacrifice for damage is read', r.ziatora && r.ziatora.on==='turn' && r.ziatora.drain>0, JSON.stringify(r.ziatora));
  ok('Lathril makes tokens equal to the damage dealt', r.lathril && r.lathril.on==='cmdHit' && r.lathril.tokMany, JSON.stringify(r.lathril));
  ok('Atraxa\'s proliferate counts as growth', r.atraxa && r.atraxa.on==='turn', JSON.stringify(r.atraxa));
  ok('Miirym copies Dragons', r.miirym==='dragon', r.miirym);
  ok('a card with no trigger gets nothing', r.plain===0, r.plain);
  ok('simCover counts Kaalia\'s ability as read', r.cover===true, r.cover);
  // a Kaalia deck plays out: the trigger fires during games
  const sim = await p.evaluate(async ()=>{ const L=window.__lab;
    const names = [...Array(30).fill('Mountain'), ...Array(5).fill('Plains'), ...Array(3).fill('Swamp'), 'Sol Ring','Arcane Signet','Talisman of Conviction','Talisman of Indulgence','Mind Stone',
      ...Array(10).fill('Shivan Dragon'), ...Array(10).fill('Serra Angel'), ...Array(10).fill('Hill Giant'), ...Array(10).fill('Lightning Bolt'), ...Array(10).fill('Divination')].slice(0,99);
    const res = await L.podSim(names, 'Kaalia of the Vast', 1.04, 40, null, {seed: 7, noExamples:true, mix:null});
    return {ok: !!res, win: res && res.win, trig: res && res.feel && res.feel.trig};
  });
  ok('a Kaalia deck playtests without errors', sim.ok && !errs.length, JSON.stringify(sim)+' '+errs.join('; '));
  console.log(out.join('\n')); console.log(out.every(x=>x.startsWith('PASS')) ? 'ALL PASS' : 'SOME FAILED'); await b.close(); })();
