// How it feels to play: every deck's Playtest tab and Overview show the feel section (fun and variety gauges, good and bad lists) at desktop and phone, no errors or overflow.
// node -r ./tests/serve-hook.js tests/feel1.js <folder of deck JSON> [shots dir]
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const [w,h,scheme] of [[1366,900,'dark'],[390,844,'light']]){
  const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:scheme}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const names = await p.evaluate(()=>window.__lab.S.decks.filter(d=>d.cards.cmd.length && d.cards.main.length>=60).map(d=>d.name));
  for (const n of names){
    await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); const b=[...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+d.id); b.click(); }, n); await p.waitForTimeout(300);
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="play"]').click()); await p.waitForTimeout(200);
    for (let k=0;k<120;k++){ await p.waitForTimeout(1000); if (await p.evaluate(()=>!!document.querySelector('.feel') && !document.querySelector('#sim-prog'))) break; }
    const r = await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); const P=window.__lab.S.sim[d.id]?.pods; const el=document.querySelector('.feel');
      return {txt:el?.innerText||'', gauges:el?el.querySelectorAll('.gauge').length:0, good:el?el.querySelectorAll('.feel-cols li .up').length:0, bad:el?el.querySelectorAll('.feel-cols li .down').length:0, f:P&&P.feel, over: document.documentElement.scrollWidth>innerWidth+1}; }, n);
    ok(`${n} @${w}: feel section shows`, /How it feels to play/.test(r.txt) && r.gauges>=2, r.gauges+' gauges');
    ok(`${n} @${w}: good and bad sides listed`, r.good+r.bad>=2, `${r.good} good, ${r.bad} bad`);
    ok(`${n} @${w}: no sideways scroll`, !r.over);
    if (w===1366){ const f={...r.f}; f.top=(f.top||[]).map(x=>x.name+' '+Math.round(x.pct)).join(', '); console.log(`--- ${n}\n${JSON.stringify(f, (k,v)=>typeof v==='number'?Math.round(v*100)/100:v)}\n${r.txt}\n`); }
    if (shots && n===names[0]) await p.evaluate(()=>document.querySelector('.feel').scrollIntoView()), await p.screenshot({path:`${shots}/feel_${w}.png`});
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="status"]').click()); await p.waitForTimeout(300);
    const o = await p.evaluate(()=>{ const el=document.querySelector('.feelcard'); return {txt:el?.innerText||'', gauges:el?el.querySelectorAll('.gauge').length:0, lis:el?el.querySelectorAll('li').length:0, link:!!el?.querySelector('[data-act=tab][data-t=play]'), over: document.documentElement.scrollWidth>innerWidth+1}; });
    ok(`${n} @${w}: Overview shows how it feels to play`, /How it feels to play/.test(o.txt) && o.gauges>=2 && o.lis>=1 && o.link, `${o.gauges} gauges, ${o.lis} lines`);
    ok(`${n} @${w}: Overview has no sideways scroll`, !o.over);
    if (shots && n===names[1] && o.gauges) await p.evaluate(()=>document.querySelector('.feelcard').scrollIntoView({block:'center'})), await p.screenshot({path:`${shots}/overview_${w}.png`});
  }
  ok(`@${w}: no page errors`, !errs.length, errs.slice(0,3).join(' | '));
  await p.close(); }
console.log(out.join('\n')); await b.close(); })();
