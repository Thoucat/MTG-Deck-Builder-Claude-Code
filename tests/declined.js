// Declined list on the Plan tab: bring back skipped and pushed-back cards. node -r ./tests/serve-hook.js tests/declined.js <data folder with declined cards>
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
await ev(()=>{ const d=window.__lab.S.decks.find(x=>x.name.includes('Karlo')); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1200);
const sum=await ev(()=>(document.querySelector('.declined summary')||{}).innerText); ok(`${W}: Declined button shows the count`, /Declined \(4\)/.test(sum||''), sum);
await ev(()=>{ document.querySelector('.declined').open=true; }); await p.waitForTimeout(200);
await ev(()=>document.querySelector('.declined').scrollIntoView({block:'start'})); await p.waitForTimeout(200);
await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`declined_${W}.png`});
const box=await ev(()=>{ const r=document.querySelector('.declbox').getBoundingClientRect(); return {l:r.left, r:r.right, w:innerWidth}; }); ok(`${W}: declined list fits on screen`, box.l>=0 && box.r<=box.w, JSON.stringify(box));
await click('.declined [data-act=revive][data-n="Zombie Apocalypse"]'); await p.waitForTimeout(800);
const st=await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Karlo')); return {status:d.suggestions.find(x=>x.card==='Zombie Apocalypse').status, inPlan:L.planRows(d).rows.some(r=>r.s.card==='Zombie Apocalypse'), toast:document.querySelector('#toast').innerText, left:(document.querySelector('.declined summary')||{}).innerText}; });
ok(`${W}: one card comes back and the planner considers it`, st.status==='open' && st.inPlan && /Declined \(3\)/.test(st.left), JSON.stringify(st));
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(400);
ok(`${W}: undo declines it again`, await ev(()=>window.__lab.S.decks.find(x=>x.name.includes('Karlo')).suggestions.find(x=>x.card==='Zombie Apocalypse').status)==='dismissed');
await ev(()=>{ document.querySelector('.declined').open=true; }); await click('[data-act=revive-all]'); await p.waitForTimeout(800);
const all=await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Karlo')); return {avoid:d.likes.avoid.length, dis:d.suggestions.filter(x=>x.kind==='add'&&x.status==='dismissed').length, btn:!!document.querySelector('.declined')}; });
ok(`${W}: Bring all back clears every declined card`, !all.avoid && !all.dis && !all.btn, JSON.stringify(all));
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); })();
