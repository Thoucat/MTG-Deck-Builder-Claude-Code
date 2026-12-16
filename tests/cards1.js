// Cards view: decklist stacks grouped by type, a card panel that shows the card's text, and adding, removing, moving and counting cards from it, at desktop and phone.
// node -r ./tests/serve-hook.js tests/cards1.js <folder of deck JSON> [shots dir]
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const [w,h,scheme] of [[1366,900,'dark'],[390,844,'light']]){
  const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:scheme}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const names = await p.evaluate(()=>window.__lab.S.decks.filter(d=>d.cards.cmd.length && d.cards.main.length>=60).map(d=>d.name));
  for (const n of names.slice(0, w>1000?9:2)){
    await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); const b=[...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+d.id); b.click(); }, n); await p.waitForTimeout(300);
    await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="list"]').click()); await p.waitForTimeout(400);
    await p.evaluate(()=>{ const v=document.querySelector('[data-act=listview][data-v=visual]'); if (v && !v.classList.contains('on')) v.click(); }); await p.waitForTimeout(1500);
    const g = await p.evaluate(()=>({grp:[...document.querySelectorAll('.cv-grp .cv-h span:first-child')].map(x=>x.textContent), cards:document.querySelectorAll('.cst').length, imgs:document.querySelectorAll('.cst.hasimg').length, over:document.documentElement.scrollWidth>innerWidth+1,
      overlap:(()=>{ const s=document.querySelector('.cv-stack'); const c=s&&s.children; if (!c||c.length<2) return null; const a=c[0].getBoundingClientRect(), b=c[1].getBoundingClientRect(); return Math.round(b.top-a.top)+'/'+Math.round(a.height); })()}));
    ok(`${n} @${w}: grouped stacks`, g.grp.length>=4 && g.cards>=60, `${g.grp.join(', ')}; ${g.cards} cards, ${g.imgs} images, step ${g.overlap}`);
    ok(`${n} @${w}: no sideways scroll`, !g.over);
    // select a nonland card
    const pick = await p.evaluate(()=>{ const el=[...document.querySelectorAll('.cv-grp:not(.maybe) .cst')].find(x=>{ const g=x.closest('.cv-grp').querySelector('.cv-h').textContent; return !/Commander|Land/.test(g); }); el.scrollIntoView({block:"center"}); el.click(); return el.dataset.n; });
    await p.waitForTimeout(1200);
    const ins = await p.evaluate(()=>{ const a=document.querySelector('.cv-insp'); const r=a&&a.getBoundingClientRect(); return {txt:a?.innerText||'', vis:!!r && r.width>100 && r.top<innerHeight && r.bottom>0, sel:document.querySelectorAll('.cst.sel').length}; });
    ok(`${n} @${w}: card panel shows ${pick}`, ins.vis && ins.txt.includes(pick) && !/Loading rules text/.test(ins.txt) && ins.sel===1, JSON.stringify({vis:ins.vis,sel:ins.sel,load:/Loading/.test(ins.txt)})+' '+ins.txt.slice(0,80).replace(/\n/g,' | '));
    if (shots && n===names[0]) await p.screenshot({path:`${shots}/cards_${w}.png`});
    const tot = () => p.evaluate(()=>window.__lab.deckStatus(window.__lab.curDeck()).total);
    const t0 = await tot();
    await p.click('.cv-insp [data-act=cv-rm]'); await p.waitForTimeout(300);
    const t1 = await tot(); const gone = await p.evaluate(n=>!window.__lab.curDeck().cards.main.some(c=>c.name===n), pick);
    ok(`${n} @${w}: take out removes it`, t1===t0-1 && gone, `${t0}→${t1}`);
    await p.click('#toast [data-act=undo]'); await p.waitForTimeout(300);
    ok(`${n} @${w}: undo puts it back`, (await tot())===t0);
    // move to maybeboard and back
    await p.evaluate(n=>[...document.querySelectorAll('.cst')].find(x=>x.dataset.n===n).click(), pick); await p.waitForTimeout(200);
    await p.click('.cv-insp [data-act=cv-move]'); await p.waitForTimeout(300);
    const mb = await p.evaluate(n=>({inMaybe:window.__lab.curDeck().cards.maybe.some(c=>c.name===n), shown:!!document.querySelector('.cv-grp.maybe .cst.sel')}), pick);
    ok(`${n} @${w}: move to maybeboard`, mb.inMaybe && mb.shown && (await tot())===t0-1);
    await p.click('.cv-insp [data-act=cv-move]'); await p.waitForTimeout(300);
    ok(`${n} @${w}: move back into the deck`, (await tot())===t0 && await p.evaluate(n=>!window.__lab.curDeck().cards.maybe.some(c=>c.name===n), pick));
    // add by search
    await p.fill('#cv-q', 'sol ring'); await p.waitForTimeout(200);
    const res = await p.evaluate(()=>[...document.querySelectorAll('#cv-res .cv-optn')].map(x=>x.textContent));
    const has = await p.evaluate(()=>window.__lab.curDeck().cards.main.some(c=>c.name==='Sol Ring'));
    ok(`${n} @${w}: search finds Sol Ring`, res[0]==='Sol Ring', res.slice(0,3).join(', '));
    if (!has){ await p.press('#cv-q', 'Enter'); await p.waitForTimeout(300); ok(`${n} @${w}: Enter adds it and selects it`, (await tot())===t0+1 && await p.evaluate(()=>/Sol Ring/.test(document.querySelector('.cv-insp').innerText) && document.activeElement.id==='cv-q')); await p.click('#toast [data-act=undo]'); await p.waitForTimeout(300); }
    else ok(`${n} @${w}: already-in-deck card offers no Add`, !(await p.evaluate(()=>!!document.querySelector('#cv-res [data-act=cv-add][data-b=main]'))));
    await p.fill('#cv-q', ''); 
    // basics count stepper
    const basic = await p.evaluate(()=>{ const el=[...document.querySelectorAll('.cst')].find(x=>/^(Plains|Island|Swamp|Mountain|Forest)$/.test(x.dataset.n)); if (!el) return null; el.click(); return el.dataset.n; });
    if (basic){ await p.waitForTimeout(200); const q0 = await p.evaluate(n=>window.__lab.curDeck().cards.main.find(c=>c.name===n).q, basic);
      await p.click('.cv-insp [data-act=cv-inc]'); await p.waitForTimeout(200); const q1 = await p.evaluate(n=>window.__lab.curDeck().cards.main.find(c=>c.name===n).q, basic);
      ok(`${n} @${w}: + adds a ${basic}`, q1===q0+1, `${q0}→${q1}`); await p.click('.cv-insp [data-act=cv-dec]'); await p.waitForTimeout(200); ok(`${n} @${w}: − takes it back`, (await tot())===t0); }
    await p.keyboard.press('Escape'); await p.evaluate(()=>{ const a=document.querySelector('.cst'); a&&a.focus(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  }
  ok(`@${w}: no page errors`, !errs.length, errs.slice(0,3).join(' | '));
  await p.close(); }
console.log(out.join('\n')); await b.close(); })();
