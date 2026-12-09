// Skips survive Re-analyze, and skips that an older Re-analyze forgot come back from the undo history.
// node -r ./tests/serve-hook.js tests/declined3.js <fixtures folder whose Atraxa deck has the history entries (see thread notes)>
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,400)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.__saved={}; const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:p=>({set:async v=>{ window.__saved[p]=v; },delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(5000);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const names=()=>ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Atraxa')); return L.declinedVerdicts(d).map(x=>x.name).sort(); });
const n0=await names();
ok(`${W}: skips named in the undo history come back to the Declined list (adds only)`, n0.includes("Hero's Downfall") && n0.includes('Hateful Eidolon') && !n0.includes('Sol Ring') && n0.includes('Rhystic Study'), JSON.stringify(n0));
ok(`${W}: the recovered skips are saved`, await ev(()=>Object.entries(window.__saved).some(([k,v])=>/deck_14rrprzo7m/.test(k) && v.declRec===1 && v.suggestions.some(x=>x.card==="Hero's Downfall" && x.status==='dismissed'))));
// Re-analyze: Claude suggests Rhystic Study again plus a new card
await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Atraxa')); L.applyAnalysis(d, {archetype:'A', summary:'s', rating:{}, directions:[], suggestions:[{kind:'add', card:'Rhystic Study', reason:'again'}, {kind:'add', card:'Smothering Tithe', reason:'new'}]}); });
const after=await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Atraxa')); return {decl:L.declinedVerdicts(d).map(x=>x.name).sort(), rhy:d.suggestions.filter(x=>x.card==='Rhystic Study').map(x=>x.status), tithe:(d.suggestions.find(x=>x.card==='Smothering Tithe')||{}).status, rift:d.suggestions.some(x=>x.card==='Cyclonic Rift')}; });
ok(`${W}: after Re-analyze your skips are still declined and not suggested again`, after.decl.includes("Hero's Downfall") && after.decl.includes('Hateful Eidolon') && after.decl.includes('Rhystic Study') && after.rhy.join()==='dismissed' && after.tithe==='open', JSON.stringify(after));
ok(`${W}: a card the plan check dropped (not you) is not kept across Re-analyze`, !after.rift, JSON.stringify(after));
// the button is on the Plan tab
await ev(()=>{ const d=window.__lab.S.decks.find(x=>x.name.includes('Atraxa')); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(2500);
const sum=await ev(()=>(document.querySelector('.declined summary')||{}).innerText||'');
ok(`${W}: the Declined button shows on the Plan tab`, /Declined \(3\)/.test(sum), sum);
// a deck with nothing declined still shows the button, with an explanation
await ev(()=>{ const d=window.__lab.S.decks.find(x=>x.name.includes('Ghalta')); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(2500);
await click('.declined summary'); await p.waitForTimeout(200);
const empty=await ev(()=>({sum:(document.querySelector('.declined summary')||{}).innerText||'', txt:(document.querySelector('.declbox')||{}).innerText||''}));
ok(`${W}: with nothing declined the button still shows and says how cards get there`, /Declined \(0\)/.test(empty.sum) && /Skip/.test(empty.txt), JSON.stringify(empty));
await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`declined3_${W}.png`});
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
