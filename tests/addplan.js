// Add to plan keeps your pick: Consider a card → Add to plan and Ideas → Add to plan put the card in the plan with the cut you chose,
// and it leaves Ideas that didn’t make it. Needs Alexis’s real decks (Hearthhull with a saved Nog pick): node -r ./tests/serve-hook.js tests/addplan.js <folder>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const mock=(docs)=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; };
const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
(async()=>{ const b=await chromium.launch();
for (const [W,H] of [[1300,950],[390,844]]){
 const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(mock, docs); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(5000);
 const ev=(f,a)=>p.evaluate(f,a);
 const id=await ev(async()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name==='Hearthhull'); await L.loadTexts(); L.S.view='deck:'+d.id; L.S.tab='sugg'; return d.id; });
 await ev(()=>document.querySelector('[data-act=tab][data-t="sugg"]')?.click()); await p.waitForTimeout(3000);
 const rowOf=(n)=>ev(([id,n])=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const r=L.planRows(d).rows.find(r=>r.s.card===n); return r?{conf:r.conf,rp:r.rp&&r.rp.name,picked:!!r.picked}:null; },[id,n]);
 const nog=await rowOf('Nog, Ambitious Cadet');
 ok(`${W}: Alexis's saved Nog pick is in the plan, cutting Dark Ritual`, nog && ['good','strong'].includes(nog.conf) && nog.rp==='Dark Ritual', JSON.stringify(nog));
 const txt=()=>ev(()=>({ideas:(document.querySelector('.morefits')||{}).innerText||'', body:document.body.innerText}));
 let t=await txt(); ok(`${W}: Nog isn't under Ideas that didn't make it`, !/Nog, Ambitious/.test(t.ideas));
 ok(`${W}: Nog shows in a plan section with Your pick`, /Your pick/.test(t.body));
 // fresh consider via UI: pick a card the planner doesn't love
 // remove Nog and re-add through the Consider panel
 await ev(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); d.suggestions=d.suggestions.filter(x=>x.card!=='Nog, Ambitious Cadet'); window.__lab.saveDeck(d); }, id); await p.waitForTimeout(300);
 await p.fill('#cons-q','Nog, Ambitious Cadet'); await p.click('#cons-form button[type=submit]'); await p.waitForTimeout(800);
 const btn=await p.$('[data-act=cons-plan]'); const want=btn&&await btn.getAttribute('data-r'); ok(`${W}: Consider panel offers Add to plan for Nog`, !!btn);
 if (btn){ await p.click(`[data-act=cons-plan][data-n="Nog, Ambitious Cadet"]`); await p.waitForTimeout(1500); }
 const nog2=await rowOf('Nog, Ambitious Cadet'); const toastT=await ev(()=>document.querySelector('#toast').innerText);
 ok(`${W}: Consider → Add to plan puts Nog in the plan, cutting the card the panel showed`, nog2 && ['good','strong'].includes(nog2.conf) && nog2.picked && nog2.rp===want, JSON.stringify(nog2)+' wanted '+want);
 ok(`${W}: the toast says where it went`, /in your plan, replacing/.test(toastT), toastT);
 t=await txt(); ok(`${W}: still not under Ideas`, !/Nog, Ambitious/.test(t.ideas));
 const cand=await ev(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const rows=L.planRows(d).rows; const c=rows.find(r=>r.conf==='call' && r.rp && !r.s.transient && !r.overGoal); return c?{card:c.s.card, id:c.s.id, rp:c.rp.name}:null; }, id);
 if (cand){ await ev(()=>{ const m=document.querySelector('.morefits'); if(m) m.open=true; }); const kb=await p.$(`[data-act=plan-keep][data-id="${cand.id}"]`); ok(`${W}: Ideas rows have an Add to plan button`, !!kb, cand.card+' '+JSON.stringify(await rowOf(cand.card))+' '+JSON.stringify(await ev(([id,n])=>window.__lab.S.decks.find(x=>x.id===id).suggestions.filter(x=>x.card===n),[id,cand.card])));
   if (kb){ await p.click(`[data-act=plan-keep][data-id="${cand.id}"]`); await p.waitForTimeout(1500); const r=await rowOf(cand.card); t=await txt(); ok(`${W}: Add to plan from Ideas moves ${cand.card} into the plan, same cut, out of Ideas`, r && r.rp===cand.rp && ['good','strong'].includes(r.conf) && !t.ideas.includes(cand.card), JSON.stringify(r)); } }
 await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`addplan_${W}.png`});
 ok(`${W}: no horizontal overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
 ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
 await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith("FAIL"))?1:0); })();
