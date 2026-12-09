// Declined list rechecked by today's planner: each declined card says whether it makes the plan now.
// node -r ./tests/serve-hook.js tests/declined2.js <data folder: fixtures with declined cards on the Atraxa deck>
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const DECK=process.env.DECK||'Atraxa';
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,400)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const deck=()=>`window.__lab.S.decks.find(x=>x.name.includes(${JSON.stringify(DECK)}))`;
await ev(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, DECK); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(2500);
const v=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return L.declinedVerdicts(d).map(x=>[x.name,x.verdict,+x.gain.toFixed(2),x.cut]); }, DECK);
console.log(W, JSON.stringify(v));
const sum=await ev(()=>(document.querySelector('.declined summary')||{}).innerText||'');
const nNow=v.filter(x=>x[1]!=='call').length;
ok(`${W}: Declined button shows the count and how many make the plan now`, /Declined \(\d+\)/.test(sum) && (!nNow || sum.includes(`${nNow} worth a second look`)), sum);
ok(`${W}: a weak card stays "not an upgrade"`, (v.find(x=>x[0]==='Grizzly Bears')||[])[1]==='call', JSON.stringify(v));
ok(`${W}: a strong staple makes the plan or is next in line`, ['strong','good','more'].includes((v.find(x=>x[0]==='Rhystic Study')||[])[1]), JSON.stringify(v));
await click('.declined summary'); await p.waitForTimeout(300);
const rows=await ev(()=>[...document.querySelectorAll('.declrow')].map(r=>r.innerText.replace(/\s+/g,' ')));
ok(`${W}: the list shows each card with its verdict, best first`, rows.length===v.length && /Makes the plan now|Next in line/.test(rows[0]) , JSON.stringify(rows));
await ev(()=>document.querySelector('.declined').scrollIntoView({block:'start'})); await p.waitForTimeout(200);
await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`declined2_${W}.png`});
const box=await ev(()=>{ const r=document.querySelector('.declbox').getBoundingClientRect(); return {l:r.left, r:r.right, w:innerWidth}; }); ok(`${W}: declined list fits on screen`, box.l>=0 && box.r<=box.w, JSON.stringify(box));
// the verdict matches what the plan does once the card is back
await click('.declined [data-act=revive][data-n="Rhystic Study"]'); await p.waitForTimeout(1200);
const st=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); const r=L.planRows(d).rows.find(r=>r.s.card==='Rhystic Study'); return {status:d.suggestions.find(x=>x.card==='Rhystic Study').status, conf:r&&r.conf, open:!!(document.querySelector('.declined')||{}).open}; }, DECK);
ok(`${W}: brought back, it is in the plan as the list said, and the list stays open`, st.status==='open' && ['strong','good','more'].includes(st.conf) && st.open, JSON.stringify(st));
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(600);
ok(`${W}: undo declines it again`, await ev(n=>window.__lab.S.decks.find(x=>x.name.includes(n)).suggestions.find(x=>x.card==='Rhystic Study').status, DECK)==='dismissed');
await p.waitForTimeout(800);
const before=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return L.declinedVerdicts(d).filter(x=>x.verdict!=='call').map(x=>x.name); }, DECK);
if (!(await ev(()=>!!document.querySelector('.declined[open]')))) await click('.declined summary');
const had=await click('[data-act=revive-now]'); await p.waitForTimeout(1200);
const aft=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); const rows=L.planRows(d).rows; return {left:L.declinedVerdicts(d).map(x=>x.name), inPlan:rows.filter(r=>r.conf!=='call').map(r=>r.s.card), tithe:(d.suggestions.find(x=>x.card==='Smothering Tithe')||{}).source, avoid:(d.likes.avoid||[]).map(x=>x.name), toast:document.querySelector('#toast').innerText}; }, DECK);
ok(`${W}: "Bring back the ones worth it" brings back exactly those`, had && before.length && before.every(n=>!aft.left.includes(n)) && aft.left.includes('Grizzly Bears'), JSON.stringify({before, aft}));
ok(`${W}: they show up in the plan`, before.every(n=>aft.inPlan.includes(n)), JSON.stringify({before, inPlan:aft.inPlan}));
ok(`${W}: a revived card that came from the old power target won't be dismissed again on reload`, !before.includes('Smothering Tithe') || aft.tithe!=='target', aft.tithe);
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
