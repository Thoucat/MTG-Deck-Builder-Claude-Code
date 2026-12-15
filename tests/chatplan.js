// Ask Claude can change the plan: update_plan adds a swap (Your pick, with the cut asked for), changes a swap's cut, takes a swap out,
// skips a card, locks a card; each change shows under the reply with Undo, and with "Claude edits the plan" off each waits for Apply.
// Claude is scripted (no real model). Needs real decks (Hearthhull): node -r ./tests/serve-hook.js tests/chatplan.js <folder>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const mock=(docs)=>{ window.__script=[]; window.__results=[]; window.__prompts=[];
  const sample=async(hist,opts)=>{ window.__prompts.push(hist[0].content); const step=window.__script.shift()||{changes:[]}; const t=(opts.tools||[]).find(x=>x.name==='update_plan');
    if (step.changes.length && t) window.__results.push(await t.execute({changes:step.changes})); if (step.fail) throw {code:'overloaded'}; return {text:step.text||'Done.'}; };
  sample.limits=async()=>({maxPromptBytes:150000}); sample.json=async()=>({});
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='sample'?sample:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; };
const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
(async()=>{ const b=await chromium.launch();
for (const [W,H] of [[1300,950],[390,844]]){
 const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(mock, docs); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(5000);
 const ev=(f,a)=>p.evaluate(f,a);
 const info=await ev(async()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name==='Hearthhull'); await L.loadTexts(); L.S.view='deck:'+d.id; L.S.tab='sugg'; L.S.chatOpen=true; L.S.prefs.chatPlan='auto'; L.render();
   const rows=L.planRows(d).rows; const inPlan=rows.filter(r=>(r.conf==='good'||r.conf==='strong') && r.rp && !r.picked);
   const cuts=new Set(rows.filter(r=>r.rp).map(r=>r.rp.name)); const locked=new Set(d.likes?d.likes.keep.map(x=>x.name):[]);
   const free=d.cards.main.map(c=>c.name).filter(n=>!cuts.has(n) && !locked.has(n) && !/Basic/.test(L.card(n)?.type||''));
   const fit=L.greatFits(d).find(f=>!f.planned && !rows.some(r=>r.s.card===f.c.name));
   return {id:d.id, a:inPlan[0]&&{card:inPlan[0].s.card, rp:inPlan[0].rp.name}, b:inPlan[1]&&{card:inPlan[1].s.card, rp:inPlan[1].rp.name}, free:free.slice(0,4), fit:fit&&fit.c.name}; });
 const rowOf=(n)=>ev(([id,n])=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const r=L.planRows(d).rows.find(r=>r.s.card===n); return r?{conf:r.conf,rp:r.rp&&r.rp.name,picked:!!r.picked}:null; },[info.id,n]);
 const deck=(f)=>ev(([id,f])=>new Function('d',`return (${f})`)(window.__lab.S.decks.find(x=>x.id===id)),[info.id,f]);
 const send=async(q, step)=>{ await ev(s=>window.__script.push(s), step); await p.fill('#chat-in', q); await p.click('#composer button[type=submit]'); await p.waitForTimeout(1800); };
 ok(`${W}: test setup found plan rows and a new card`, info.a && info.b && info.fit && info.free.length>=2, JSON.stringify(info));
 ok(`${W}: chat header has the permission switch, on`, await ev(()=>document.querySelector('#chat-plan')?.checked===true));
 // 1. add a swap the player asked for
 await send(`Put ${info.fit} in, cutting ${info.free[0]}`, {text:'Added it.', changes:[{action:'add', card:info.fit, replaces:info.free[0], reason:'You asked for it.', firm:true}]});
 let r=await rowOf(info.fit); ok(`${W}: chat add lands in the plan as Your pick with the asked cut`, r && ['good','strong'].includes(r.conf) && r.picked && r.rp===info.free[0], JSON.stringify(r));
 let res=await ev(()=>window.__results.slice(-1)[0]); ok(`${W}: the tool tells Claude where it landed`, /done\. .*in the plan, replacing/.test(res), res);
 ok(`${W}: the prompt tells Claude it may change the plan`, await ev(()=>/CHANGING THE PLAN/.test(window.__prompts.slice(-1)[0]) && /update_plan/.test(window.__prompts.slice(-1)[0])));
 ok(`${W}: the change shows under the reply with Undo`, await ev(()=>!!document.querySelector('#msgs .cpact.done [data-act=cp-undo]')));
 // 2. change the cut of a planner swap
 await send(`Keep ${info.a.rp}, cut ${info.free[1]} for ${info.a.card} instead`, {changes:[{action:'change_cut', card:info.a.card, replaces:info.free[1], firm:true}]});
 r=await rowOf(info.a.card); ok(`${W}: change_cut moves the swap to the new cut`, r && r.rp===info.free[1] && r.picked, JSON.stringify(r));
 // 3. skip
 await send(`I don't want ${info.b.card}`, {changes:[{action:'skip', card:info.b.card, reason:'Not my style'}]});
 r=await rowOf(info.b.card); const avoid=await deck(`(d.likes.avoid||[]).some(x=>x.name===${JSON.stringify(info.b.card)})`);
 ok(`${W}: skip takes it out and remembers`, (!r || !['good','strong'].includes(r.conf)) && avoid, JSON.stringify(r));
 // 4. lock a card a swap cuts
 await send(`Never cut ${info.free[1]}`, {changes:[{action:'lock', card:info.free[1], reason:'Pet card'}]});
 r=await rowOf(info.a.card); const lk=await deck(`d.likes.keep.some(x=>x.name===${JSON.stringify(info.free[1])})`);
 ok(`${W}: lock protects the card and the swap no longer cuts it`, lk && (!r || r.rp!==info.free[1]), JSON.stringify(r));
 // 5. a bad change fails honestly
 await send('Add a fake card', {changes:[{action:'add', card:'Not A Real Card Name', replaces:info.free[2]}]});
 res=await ev(()=>window.__results.slice(-1)[0]); ok(`${W}: a change that can't be made says FAILED`, /FAILED/.test(res), res);
 // 6. Undo the lock from the chat
 await p.locator('#msgs [data-act=cp-undo]').last().click(); await p.waitForTimeout(800);
 ok(`${W}: Undo in the chat takes the lock back`, !(await deck(`d.likes.keep.some(x=>x.name===${JSON.stringify(info.free[1])})`)));
 // 7. Undo the skip
 await p.locator('#msgs [data-act=cp-undo]').last().click(); await p.waitForTimeout(800);
 const av2=await deck(`(d.likes.avoid||[]).some(x=>x.name===${JSON.stringify(info.b.card)})`); r=await rowOf(info.b.card);
 ok(`${W}: Undo brings the skipped card back`, !av2 && r, JSON.stringify(r));
 // 8. ask-first mode
 await p.click('#chat-plan'); await p.waitForTimeout(300);
 ok(`${W}: switch off saves the ask-first preference`, await ev(()=>window.__lab.S.prefs.chatPlan==='ask'));
 await send(`Take ${info.fit} out`, {changes:[{action:'remove', card:info.fit}]});
 r=await rowOf(info.fit); ok(`${W}: ask-first: nothing changes before Apply`, r && r.picked && ['good','strong'].includes(r.conf), JSON.stringify(r));
 ok(`${W}: ask-first prompt says so`, await ev(()=>/approve each change/.test(window.__prompts.slice(-1)[0])));
 const ap=await p.locator('#msgs .cpact.ask [data-act=cp-apply]').count(); ok(`${W}: an Apply button shows`, ap>0); if (ap){ await p.locator('#msgs .cpact.ask [data-act=cp-apply]').first().click(); await p.waitForTimeout(1000); }
 r=await rowOf(info.fit); ok(`${W}: Apply takes it out of the plan`, !r || !['good','strong'].includes(r.conf), JSON.stringify(r));
 const hist=await deck(`d.history.slice(-6).map(h=>h.label)`);
 ok(`${W}: chat changes are in the deck's undo history`, hist.some(h=>/^Chat:/.test(h)), JSON.stringify(hist));
 await ev(()=>{ window.__lab.S.prefs.chatPlan='auto'; });
 // 9. reply cut off after a change: the change and its Undo stay
 const n0=await deck('d.chat.length');
 await send(`Cut ${info.free[3]||info.free[0]}`, {fail:true, changes:[{action:'cut', card:info.free[3]||info.free[0], firm:true}]});
 const n1=await deck('d.chat.length');
 ok(`${W}: a reply that errors after changing the plan keeps the change in the chat`, n1===n0+2 && await ev(()=>!!document.querySelector('#msgs .msg:last-child .cpact.done')), `${n0}->${n1}`);
 await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`chatplan_${W}.png`});
 ok(`${W}: no horizontal overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
 ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
 await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith("FAIL"))?1:0); })();
