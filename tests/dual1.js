// Dual grading (Power & Synergy + Play Experience with their parts), the Play Pattern Summary on the Playtest tab,
// and the Optimize for Power / Fun & Variance toggle on the Plan tab.
// node -r ./tests/serve-hook.js tests/dual1.js tests/intent [shots dir]
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const id = await p.evaluate(async()=>{ const L=window.__lab; await L.loadTexts(); await L.loadEdh(); const d=L.S.decks.find(x=>x.cards.cmd.some(c=>c.name==='The Locust God')); await L.edhReady(d); return d.id; });
  await p.evaluate(id=>{ [...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+id).click(); }, id);
  for (let k=0;k<90;k++){ await p.waitForTimeout(1000); if (await p.evaluate(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return !!(d.simReport && d.simReport.px && d.simReport.feel && d.simReport.feel.pattern); }, id)) break; }
  await p.waitForTimeout(3000);
  const a = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const pp=L.powerParts(d); const pat=d.simReport.feel&&d.simReport.feel.pattern;
    return {pp, pat, sum:pat?Object.values(pat).reduce((x,y)=>x+y,0):0, same:d.simReport.feel&&d.simReport.feel.same, ctx:/Play pattern \(how games end\)/.test(L.deckContext(d,false)),
      dual:document.querySelectorAll('.dualgrade .dgcard').length, labels:[...document.querySelectorAll('.dualgrade .eyebrow')].map(x=>x.textContent)}; }, id);
  ok('power parts: curve, ramp, draw, interaction, win-con efficiency and synergy, each 1-10', ['curve','ramp','draw','interaction','wincon','synergy'].every(k=>a.pp[k]>=1 && a.pp[k]<=10), JSON.stringify(a.pp));
  ok('overview: two headline grades', a.dual===2 && a.labels.join()==='Power & Synergy,Play Experience', a.labels.join());
  ok('pattern: how games end adds up to ~100%', a.pat && a.sum>=97 && a.sum<=103, JSON.stringify(a.pat));
  ok('pattern: sameness measured', a.same>=0 && a.same<=100, String(a.same));
  ok('prompt: Claude sees the play pattern', a.ctx);
  if (shots){ fs.mkdirSync(shots,{recursive:true}); const el=await p.$('.dualgrade'); if (el) await el.screenshot({path:shots+'/dual-grade.png'}); }
  await p.evaluate(()=>{ [...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='play').click(); }); await p.waitForTimeout(1500);
  ok('playtest tab: Play pattern summary shows', await p.$('.pattern .patbar')!==null);
  if (shots){ const el=await p.$('.pattern'); if (el) await el.screenshot({path:shots+'/play-pattern.png'}); }
  // the toggle
  await p.evaluate(()=>{ [...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='sugg').click(); }); await p.waitForTimeout(1500);
  const before = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const ctx=L.planCtx(d); return {opt:L.optFor(d), tut:L.cardWorth(ctx, L.card('Mystical Tutor'), 'add').v, rows:L.planRows(d).rows.filter(r=>r.conf==='strong'||r.conf==='good').map(r=>r.s.card)}; }, id);
  ok('toggle: shows on the Plan tab, Power by default', before.opt==='power' && await p.$('[data-act="opt-for"][data-v="fun"]')!==null);
  await p.click('[data-act="opt-for"][data-v="fun"]'); await p.waitForTimeout(2500);
  const after = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const ctx=L.planCtx(d); return {opt:L.optFor(d), saved:d.optFor, tut:L.cardWorth(ctx, L.card('Mystical Tutor'), 'add').v, ctx:/OPTIMIZE FOR FUN & VARIANCE/.test(L.deckContext(d,false)), rows:L.planRows(d).rows.filter(r=>r.conf==='strong'||r.conf==='good').map(r=>r.s.card)}; }, id);
  ok('toggle: Fun & Variance is saved and tutors lose value', after.opt==='fun' && after.saved==='fun' && after.tut < before.tut, `${before.tut.toFixed(2)} → ${after.tut.toFixed(2)}`);
  await p.evaluate(()=>{ [...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='overview'||x.dataset.t==='status').click(); }); await p.waitForTimeout(1200);
  const on = await p.evaluate(()=>document.querySelector('.dgcard.dgon .eyebrow')?.textContent);
  ok('toggle: Claude is told, and the Play Experience card is highlighted', after.ctx && on==='Play Experience', on);
  ok('toggle: plan still has swaps', after.rows.length>0, `${before.rows.join(', ')} → ${after.rows.join(', ')}`);
  if (shots){ const el=await p.$('.opttog'); if (el) await el.screenshot({path:shots+'/opt-toggle.png'}); }
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); console.log(`${out.filter(x=>x.startsWith('PASS')).length}/${out.length} passed`); await b.close(); })();
