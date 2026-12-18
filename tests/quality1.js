// Recommendation quality sweep: does the planner find planted junk, and does it leave each commander's key cards alone?
// For N commanders (half the most popular, half sampled from the top 300) it takes EDHREC's average deck, swaps 10 random
// nonland cards for 10 junk artifacts (Ornithopter, Rod of Ruin...), lets the planner run with Claude off, and counts:
//   junk cut        planted junk the plan cuts, counting Next in line (higher is better)
//   wrong cuts      a shown swap cuts a real card while junk stays in the deck (lower is better)
//   key cuts        cutting a card in 60%+ of this commander's decks, or one of its 15 highest-synergy cards
//   off-color adds  an add outside the commander's colors (must be 0)
//   restores        adds that put back one of the 10 removed cards (higher is better)
// node -r ./tests/serve-hook.js tests/quality1.js [N=40] [out.json]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path');
const N=+(process.argv[2]||40), OUT=process.argv[3]; const root=path.join(__dirname,'..');
const JUNK=['Ornithopter','Phyrexian Walker','Wooden Sphere','Iron Star','Crystal Rod','Throne of Bone','Ivory Cup','Rod of Ruin','Bottle of Suleiman','Clay Statue'];
const BASICS=new Set(['Plains','Island','Swamp','Mountain','Forest','Wastes']);
let seed=5; const rnd=()=>{ seed=(seed*1103515245+12345)%2147483648; return seed/2147483648; };
const ix=JSON.parse(fs.readFileSync(path.join(root,'edh/index.json'))).commanders;
const top=Object.entries(ix).sort((a,b)=>b[1][1]-a[1][1]).slice(0,300);
const rest=top.slice(Math.ceil(N/2)); const pick=top.slice(0,Math.ceil(N/2));
while (pick.length<N && rest.length) pick.push(rest.splice(Math.floor(rnd()*rest.length),1)[0]);
const shards={}, docs={}, meta={}; const base=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/deck_14rrprzo7m.json'))).data;
for (const [k,v] of pick){
  const sh=shards[v[2]]||(shards[v[2]]=JSON.parse(fs.readFileSync(path.join(root,`edh/${String(v[2]).padStart(2,'0')}.json`))));
  const e=sh[k]; if (!e||!e.avg) continue; const names=[];
  for (const a of e.avg){ if (typeof a==='number'){ if (e.cards[a]) names.push(e.cards[a][0]); } else if (typeof a==='string') names.push(a); else for (let i=0;i<a[1];i++) names.push(a[0]); }
  const info=new Map(e.cards.map(c=>[c[0],c]));
  const nonland=[...new Set(names)].filter(n=>info.has(n) && info.get(n)[3]!=='lands');
  for (let i=nonland.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [nonland[i],nonland[j]]=[nonland[j],nonland[i]]; }
  const removed=nonland.slice(0,10); const main=names.filter(n=>!removed.includes(n)).concat(JUNK);
  const q=new Map(); for (const n of main) q.set(n,(q.get(n)||0)+1);
  const id='deck_q'+Object.keys(docs).length; const d=JSON.parse(JSON.stringify(base));
  d.name=v[0]; d.cards={cmd:v[0].split(' + ').map(n=>({name:n,q:1})), main:[...q].map(([name,q])=>({name,q}))}; docs[id]=d;
  meta[id]={name:v[0], removed, key:[...new Set([...e.cards.filter(c=>c[1]>=60 && c[3]!=='lands').map(c=>c[0]), ...e.cards.slice().sort((a,b)=>b[2]-a[2]).slice(0,15).map(c=>c[0])])].filter(n=>main.includes(n))};
}
docs.prefs={decksOwned:true}; docs.collection=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/collection.json'))).data;
(async()=>{ const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000}); sample.json=async()=>({});
    window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{},get:async()=>({exists:false})})}:n==='sample'?sample:null}; }, docs);
  await p.goto('http://localhost:8765/index.html');
  await p.waitForFunction(()=>window.__lab && !window.__lab.S.loading, null, {timeout:60000});
  let quiet=0; for (let i=0;i<300 && quiet<4;i++){ await p.waitForTimeout(1000); const busy=await p.evaluate(()=>Object.values(window.__lab.S.simRunning||{}).some(Boolean)||Object.values(window.__lab.S.pathBusy||{}).some(Boolean)); quiet=busy?0:quiet+1; }
  const res=await p.evaluate(()=>{ const L=window.__lab, o={}; for (const d of L.S.decks){ const R=L.planRows(d);
    const ci=new Set(d.cards.cmd.flatMap(c=>(L.card(c.name)||{ci:''}).ci.split('')));
    o[d.id]=(R.rows||[]).filter(r=>r.conf==='strong'||r.conf==='good'||r.conf==='more').map(r=>{ const a=L.card(r.s.card)||{ci:''}; return {add:r.s.card, cut:(r.rp&&r.rp.name)||'', more:r.conf==='more', off:[...(a.ci||'')].some(c=>!ci.has(c))}; }); } return o; });
  const T={decks:0, cuts:0, junk:0, wrong:0, key:0, off:0, restores:0}; const lines=[];
  for (const [id,m] of Object.entries(meta)){ let rows=res[id]||res[id.replace(/^deck_/,'')]; if (!rows) continue; T.decks++;
    const all=rows.map(r=>r.cut).filter(Boolean); rows=rows.filter(r=>!r.more); const cuts=rows.map(r=>r.cut).filter(Boolean); const junk=all.filter(c=>JUNK.includes(c)).length; const real=cuts.filter(c=>!JUNK.includes(c) && !BASICS.has(c));
    const wrong=Math.min(JUNK.length-junk, real.length); const key=cuts.filter(c=>m.key.includes(c)); const off=rows.filter(r=>r.off).map(r=>r.add); const rs=rows.filter(r=>m.removed.includes(r.add)).length;
    T.cuts+=cuts.length; T.junk+=junk; T.wrong+=wrong; T.key+=key.length; T.off+=off.length; T.restores+=rs;
    lines.push(`${m.name.slice(0,32).padEnd(32)} cuts ${String(cuts.length).padStart(2)}  junk ${junk}/10  wrong ${wrong}  key ${key.join(', ')||'-'}${off.length?'  OFF-COLOR '+off.join(', '):''}  restores ${rs}`); }
  console.log(lines.join('\n'));
  const S={decks:T.decks, junkCut:Math.round(100*T.junk/(10*T.decks))+'%', wrongCuts:`${T.wrong} of ${T.cuts}`, keyCutsPerDeck:+(T.key/T.decks).toFixed(2), offColor:T.off, restoresPerDeck:+(T.restores/T.decks).toFixed(1), pageErrors:errs.length};
  console.log(JSON.stringify(S)); if (OUT) fs.writeFileSync(OUT, JSON.stringify({S, res, meta}, null, 1));
  console.log(T.off===0 && !errs.length ? 'PASS  no off-color adds, no page errors' : 'FAIL  off-color adds or page errors '+errs.slice(0,3).join(' | '));
  await b.close(); })();
