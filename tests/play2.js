// Playtest variety: every real deck's Playtest tab at desktop and phone width, all 19 opponent types, seat finding, no errors or overflow.
// node -r ./tests/serve-hook.js tests/play2.js <folder of deck JSON>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const [w,h,scheme] of [[1366,900,'dark'],[390,844,'light']]){
  const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:scheme}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const names = await p.evaluate(()=>window.__lab.S.decks.filter(d=>d.cards.cmd.length).map(d=>d.name));
  for (const n of names){
    await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); const b=[...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+d.id); b.click(); }, n); await p.waitForTimeout(300);
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="play"]').click()); await p.waitForTimeout(200);
    await p.evaluate(()=>{ const b=document.querySelector('[data-act=sim]'); if (b && !b.disabled) b.click(); });
    for (let k=0;k<90;k++){ await p.waitForTimeout(1000); if (await p.evaluate(()=>!!document.querySelector('.findings') && !document.querySelector('#sim-prog'))) break; }
    await p.evaluate(()=>document.querySelectorAll('details.more').forEach(x=>x.open=true));   // longer sections are folded by default
    const r = await p.evaluate(()=>{ const rows=[...document.querySelectorAll('.tbl-wrap table tbody tr')].map(t=>t.querySelector('td b')?.innerText).filter(Boolean);
      return {rows, findings:document.querySelector('.findings')?.innerText||'', head:document.querySelector('.panel p.muted')?.innerText||'', over: document.documentElement.scrollWidth>innerWidth+1}; });
    const want=['Tribal','Reanimator','Artifacts','Enchantress','Landfall','Theft','Mill','Superfriends','Group slug'];
    ok(`${n} @${w}: table lists all 19 opponents`, want.every(x=>r.rows.includes(x)) && r.rows.length>=20, r.rows.length+' rows');
    ok(`${n} @${w}: findings explain the hardest matchups`, /Hardest matchups and what helps:.*What helps:/.test(r.findings));
    ok(`${n} @${w}: no sideways scroll`, !r.over);
    if (w===1366) console.log(`--- ${n}\n${r.findings.slice(0,900)}\n`);
    if (n===names[names.length-1]) await p.screenshot({path:`/home/claude/shots/play_${w}.png`, fullPage:true});
  }
  await p.evaluate(()=>document.querySelectorAll('details.more').forEach(x=>x.open=true));
  const ex = await p.evaluate(()=>document.querySelector('.gamelog .opening')?.innerText||'');
  ok(`@${w}: example game names your seat`, /You play first|You sit (second|third|fourth)/.test(ex), ex.slice(0,90));
  ok(`@${w}: no page errors`, !errs.length, errs.slice(0,3).join(' | '));
  await p.close(); }
console.log(out.join('\n')); await b.close(); })();
