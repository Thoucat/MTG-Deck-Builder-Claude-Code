// Roast my deck: every deck's Roast tab at desktop and phone width, before and after the playtest.
// Checks each burn has a reason and the numbers behind it, the plan's swaps say which burn they fix, Claude's prompt carries the roast, no errors or overflow.
// node -r ./tests/serve-hook.js tests/roast.js [folder of deck JSON] [screenshot folder]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path');
const dir=process.argv[2]||path.join(__dirname,'fixtures'); const shots=process.argv[3]||'';
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [w,h,scheme] of [[1366,900,'dark'],[390,844,'light']]){
  const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:scheme}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const names = await p.evaluate(()=>window.__lab.S.decks.filter(d=>d.cards.cmd.length).map(d=>d.name));
  for (const n of (w===1366 ? names : names.slice(0,2))){
    await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, n); await p.waitForTimeout(300);
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="roast"]').click()); await p.waitForTimeout(600);
    const pre = await p.evaluate(()=>({h2:document.querySelector('.roast h2')?.innerText||'', burns:document.querySelectorAll('.burn').length}));
    ok(`${n} @${w}: roast renders before the playtest`, pre.h2.length>10, pre.h2);
    // let the playtest finish (it starts on its own)
    for (let k=0;k<120;k++){ await p.waitForTimeout(1000); if (await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); return !!d.simReport && !L.S.simRunning[d.id] && !L.S.swapBusy[d.id]; }, n)) break; }
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="roast"]').click()); await p.waitForTimeout(600);
    const r = await p.evaluate(n=>{ document.querySelector('[data-act=tab][data-t="roast"]').click(); const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); const R=L.roastOf(d);   // render and read in one step, so a playtest finishing in between can't skew the count
     
      return {sim:R.sim, burns:R.burns.map(b=>({id:b.id, heat:b.heat, title:b.title, said:b.said, facts:b.facts, fixes:b.fixes.map(x=>x.s.card+(x.rp?' for '+x.rp.name:''))})), graces:R.graces,
        dom:document.querySelectorAll('.burn').length, h2:document.querySelector('.roast h2')?.innerText||'', tab:document.querySelector('[data-act=tab][data-t="roast"]').innerText,
        prompt:L.deckContext(d,false), over:document.documentElement.scrollWidth>innerWidth+1}; }, n);
    ok(`${n} @${w}: one card per burn, each with a reason and its numbers`, r.dom===r.burns.length && r.burns.every(b=>b.said.length>20 && b.facts.length>10 && (b.id==="dead" || /\d/.test(b.said+b.facts))), `${r.dom} burns in page, ${r.burns.length} computed; ${r.burns.filter(b=>!(b.said.length>20 && b.facts.length>10 && /\d/.test(b.said+b.facts))).map(b=>b.id).join(",")}`);
    ok(`${n} @${w}: no sideways scroll`, !r.over);
    if (w===1366){
      ok(`${n}: Claude's analysis prompt carries the roast`, !r.burns.length || /ROAST \(/.test(r.prompt));
      // a plan swap that answers a burn says so on the Plan tab
      const fixedN = new Set(r.burns.filter(b=>!['dead','wins'].includes(b.id)).flatMap(b=>b.fixes)).size;
      await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(800);
      const chips = await p.evaluate(()=>document.querySelectorAll('.swap2 .s-roast').length);
      ok(`${n}: plan swaps name the burn they fix`, fixedN===0 || chips>0, `${fixedN} fixing swaps, ${chips} chips`);
      console.log(`--- ${n} (${r.tab}) ${r.h2}\n  graces: ${r.graces.join(', ')}\n${r.burns.map(b=>`  [${b.heat}] ${b.title}: ${b.said}\n      ${b.facts}\n      fixes: ${b.fixes.join('; ')||'none'}`).join('\n')}\n`);
    }
    if (shots && n===names[0]){ await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="roast"]').click()); await p.waitForTimeout(500); await p.screenshot({path:`${shots}/roast_${w}.png`, fullPage:true}); }
  }
  ok(`@${w}: no page errors`, !errs.length, errs.slice(0,3).join(' | '));
  await p.close(); }
console.log(out.join('\n')); await b.close(); })();
