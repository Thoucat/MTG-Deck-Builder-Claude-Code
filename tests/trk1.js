// Card tracker filters: type, job, price, deck, colors, Game Changers, last import, clear.
// node -r ./tests/serve-hook.js tests/trk1.js [data folder, default tests/fixtures] [screenshot dir]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path');
const dir=process.argv[2]||path.join(__dirname,'fixtures'), shots=process.argv[3];
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,240)+')':''}`);
for (const [W,H] of [[1300,1000],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
  window.claude={use:async n=>n==='user'?{id:async()=>'u_t',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; },docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const ev=(f,a)=>p.evaluate(f,a);
await ev(()=>document.querySelector('[data-act=go][data-v="collection"]').click()); await p.waitForTimeout(800);
const count=()=>ev(()=>{ const q=[...document.querySelectorAll('#view p.muted.small')].find(x=>/Plans:/.test(x.innerText)); return q ? +q.innerText.match(/(\d+) cards?/)[1] : 0; });
const total=await count();
const sel=async(id,v)=>{ await p.selectOption('#'+id, v); await p.waitForTimeout(400); };
const cardsShown=()=>ev(()=>[...document.querySelectorAll('table.trk tbody tr td.nm')].map(td=>window.__lab.card(td.querySelector('.cardlink')?.innerText||td.innerText.split('\n')[0])).filter(Boolean).map(c=>({n:c.name,ci:c.ci,pt:c.ptype,tags:c.tags,price:c.price,g:c.flags.includes('G')})));
ok(`${W}: the tracker lists cards`, total>0, total);
await sel('trk-type','creature'); let cs=await cardsShown(); ok(`${W}: Card type keeps only creatures`, cs.length>0 && cs.every(c=>c.pt==='creature'), cs.length);
await sel('trk-job','ramp'); cs=await cardsShown(); ok(`${W}: Job narrows to ramp creatures`, cs.every(c=>c.pt==='creature'&&c.tags.includes('ramp')), cs.map(c=>c.n).slice(0,5).join(', '));
ok(`${W}: Clear shows how many filters are on`, /Clear 2 filters/.test(await ev(()=>document.querySelector('[data-act=trk-clear]')?.innerText||'')));
await ev(()=>document.querySelector('[data-act=trk-clear]').click()); await p.waitForTimeout(400);
ok(`${W}: Clear brings every card back`, await count()===total && !(await ev(()=>!!document.querySelector('[data-act=trk-clear]'))), await count());
await ev(()=>document.querySelector('[data-act=trk-color][data-v="G"]').click()); await p.waitForTimeout(400);
cs=await cardsShown(); ok(`${W}: Fits colors G keeps green and colorless cards`, cs.length>0 && cs.every(c=>[...c.ci].every(ch=>ch==='G')), cs.length);
await ev(()=>document.querySelector('[data-act=trk-color][data-v="G"]').click()); await ev(()=>document.querySelector('[data-act=trk-color][data-v="C"]').click()); await p.waitForTimeout(400);
cs=await cardsShown(); ok(`${W}: C alone keeps colorless cards only`, cs.every(c=>!c.ci), cs.length);
await ev(()=>document.querySelector('[data-act=trk-clear]').click()); await p.waitForTimeout(300);
await sel('trk-price','4'); cs=await cardsShown(); ok(`${W}: Price over $20`, cs.every(c=>c.price===4), cs.length);
await sel('trk-price','all');
const deck=await ev(()=>window.__lab.S.decks[0]); await sel('trk-deck',deck.id);
const inDeck=await ev(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return new Set([...d.cards.cmd,...d.cards.main,...d.cards.maybe].map(c=>c.name)).size; }, deck.id);
const nDeck=await count(); ok(`${W}: Deck keeps that deck's cards (and its plan's)`, nDeck>0 && nDeck>=inDeck-40, `${nDeck} rows, ${inDeck} names in the deck`);
await sel('trk-deck','all');
await ev(()=>{ const g=document.querySelector('#trk-gc'); g.click(); }); await p.waitForTimeout(400); cs=await cardsShown(); ok(`${W}: Game Changers only`, cs.every(c=>c.g), cs.length);
await ev(()=>document.querySelector('[data-act=trk-clear]').click()); await p.waitForTimeout(300);
// an import makes the "last import" box appear
await ev(()=>{ const L=window.__lab; L.S.collDiff={at:Date.now(), added:[['Sol Ring',1],['Llanowar Elves',2]], removed:[]}; L.render(); }); await p.waitForTimeout(400);
const hasRecent=await ev(()=>!!document.querySelector('#trk-recent'));
if (hasRecent){ await ev(()=>document.querySelector('#trk-recent').click()); await p.waitForTimeout(400); cs=await cardsShown(); ok(`${W}: Only cards from the last import`, cs.length>=1 && cs.every(c=>['Sol Ring','Llanowar Elves'].includes(c.n)), cs.map(c=>c.n).join(', ')); }
else ok(`${W}: last-import filter appears after an import`, false, 'no #trk-recent (is render on __lab?)');
if (shots){ await ev(()=>document.querySelector('#trk-type').scrollIntoView({block:'start'})); await p.waitForTimeout(200); await p.screenshot({path:`${shots}/tracker-${W}.png`, fullPage:false}); }
ok(`${W}: no sideways scrolling`, await ev(()=>document.documentElement.scrollWidth<=innerWidth+1));
ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
