// Land-fetching cards: the playtest counts lands fetched from the library (also long texts like Sylvan Primordial's),
// lands put from your hand and extra land drops, and a ramp card that also removes something does both.
// node -r ./tests/serve-hook.js tests/fetch1.js
const {chromium}=require('playwright'); const fs=require('fs'); const dir=__dirname+'/fixtures'; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const r=await p.evaluate(async()=>{ const L=window.__lab; await L.loadTexts(); const c=n=>{ const x=L.podCard(n); return {ramp:x.ramp, fetch:x.fetch, opp:x.fetchOpp, hand:x.handLand, drop:x.landDrop, removal:x.removal, tags:L.card(n).tags.join(',')}; };
  const g=L.S.decks.find(d=>d.name.includes('Ghalta')); const lib=g.cards.main.flatMap(x=>Array(x.q).fill(x.name)); const cmd=g.cards.cmd[0].name;
  const swap=(lib, add)=>{ const n=lib.slice(); const k=n.findIndex(x=>{ const i=L.card(x); return i && i.ptype!=='land' && !i.tags.includes('ramp') && i.cmc>=6; }); n[k]=add; return n; };
  const B=await L.podSim(lib, cmd, 1.04, 600, null, {seed:5, noExamples:true, mix:null}), V=await L.podSim(swap(lib,'Sylvan Primordial'), cmd, 1.04, 600, null, {seed:5, noExamples:true, mix:null});
  return {sp:c('Sylvan Primordial'), cult:c('Cultivate'), gs:c('Growth Spiral'), expl:c('Exploration'), azusa:c('Azusa, Lost but Seeking'), burg:c('Burgeoning'), we:c('Wood Elves'), sol:c('Sol Ring'), elf:c('Llanowar Elves'),
    run:[B.sizes[4].win, V.sizes[4].win].map(Math.round)}; });
ok('Sylvan Primordial is ramp: one Forest per opponent, and removal', r.sp.fetch>=1 && r.sp.opp && r.sp.removal && /ramp/.test(r.sp.tags), JSON.stringify(r.sp));
ok('Cultivate fetches two lands, Wood Elves one', r.cult.fetch===2 && r.we.fetch===1, JSON.stringify([r.cult, r.we]));
ok('Growth Spiral puts a land from hand', r.gs.hand===1 && !r.gs.ramp, JSON.stringify(r.gs));
ok('Exploration, Azusa and Burgeoning give extra land drops every turn', r.expl.drop===1 && r.azusa.drop===2 && r.burg.drop===1, JSON.stringify([r.expl, r.azusa, r.burg]));
ok('mana rocks and dorks are unchanged', r.sol.ramp===2 && r.elf.ramp===1 && !r.sol.fetch, JSON.stringify([r.sol, r.elf]));
ok('a game with Sylvan Primordial runs', r.run.every(x=>x>=0), JSON.stringify(r.run));
ok('no page errors', !errs.length, errs.join(' | '));
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
