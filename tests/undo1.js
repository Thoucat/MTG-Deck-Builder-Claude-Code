const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1300,height:1000}}); const errs=[]; const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
const mk = async (saved) => { const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(([docs,saved])=>{ const src = saved || docs; window.__saved={}; window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(src).map(([id,v])=>({id,exists:true,data:()=>Object.freeze(JSON.parse(JSON.stringify(v)))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path.split('/').pop()]=JSON.parse(JSON.stringify(d))},delete:async()=>{}})}:null}; }, [docs, saved]);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500); return p; };
let p = await mk(null);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const open = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const state = n => p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); return JSON.stringify([d.cards, d.suggestions.map(s=>[s.id,s.status,s.replaces,s.card])]); }, n);
await open('Hearthhull'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(200);
const s0 = await state('Hearthhull');
ok('no undo button before any change', !(await p.$('.deck-head [data-act=undo]')));
// 1 swap -> undo via header button
const sw = await p.evaluate(()=>{ const r=[...document.querySelectorAll('.plansec > .swaps > .swap2')].find(x=>x.querySelector('[data-act=swap]')); return r.querySelector('.s-in .s-nm .cardlink').innerText+' / '+r.querySelector('.s-out .s-nm .cardlink').innerText; });
await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(200);
const toastTxt = await p.evaluate(()=>document.querySelector('#toast').innerText); const hasToastUndo = !!(await p.$('#toast [data-act=undo]'));
const btn = await p.evaluate(()=>document.querySelector('.deck-head [data-act=undo]')?.getAttribute('title'));
ok('swap shows Undo in the toast', hasToastUndo, toastTxt); ok('header has an Undo button naming the swap', !!btn, btn);
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200);
ok('undo restores cards and plan exactly', (await state('Hearthhull'))===s0, sw);
// 2 swap all -> toast undo
await click('[data-act=swap-plan]'); await p.waitForTimeout(250); const n1 = await p.evaluate(()=>document.querySelector('#toast').innerText);
await click('#toast [data-act=undo]'); await p.waitForTimeout(250);
ok('swap all undone in one step from the toast', (await state('Hearthhull'))===s0, n1);
// 3 dismiss + push-back-free actions, then Ctrl+Z twice
await click('.plansec > .swaps > .swap2 [data-act=dismiss]'); await p.waitForTimeout(150);
await click('[data-act=tab][data-t="curve"]'); await p.waitForTimeout(150); await click('[data-act=cprof]:not(.on)'); await p.waitForTimeout(150);
const lab2 = await p.evaluate(()=>document.querySelector('.deck-head [data-act=undo]')?.getAttribute('title'));
await p.click('body'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
ok('Ctrl+Z undoes curve profile, then the dismiss', (await state('Hearthhull'))===s0 && await p.evaluate(()=>{ const d=window.__lab.S.decks.find(x=>x.name.includes('Hearthhull')); return !d.curveProfile; }), lab2);
// 4 list edit then undo
await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(150);
const txt = await p.evaluate(()=>document.querySelector('#deck-text').value);
await p.evaluate(()=>{ const e=document.querySelector('details.editbox'); window.__lab.S.editOpen=true; if (e) e.open=true; }); await p.fill('#deck-text', txt.replace(/^1 Zuran Orb\n/m,'')); await click('[data-act=list-save]'); await p.waitForTimeout(200);
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200);
ok('hand edit of the list undone', (await state('Hearthhull'))===s0);
// 5 replacement dropdown
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(150);
await p.evaluate(()=>{ const sel=document.querySelector('select.pick'); sel.value=[...sel.options].find(o=>!o.selected).value; sel.dispatchEvent(new Event('change',{bubbles:true})); }); await p.waitForTimeout(250);
const lab3 = await p.evaluate(()=>document.querySelector('.deck-head [data-act=undo]')?.getAttribute('title'));
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200);
ok('changing the card to replace is undoable', (await state('Hearthhull'))===s0, lab3);
// 6 history survives a reload
await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(900);
const saved = await p.evaluate(()=>window.__saved); const merged = {...docs}; for (const [k,v] of Object.entries(saved)) merged[k]=v;
await p.close(); p = await mk(merged);
await open('Hearthhull'); await p.waitForTimeout(200);
const lab4 = await p.evaluate(()=>document.querySelector('.deck-head [data-act=undo]')?.getAttribute('title'));
await p.evaluate(()=>document.querySelector('.deck-head [data-act=undo]').click()); await p.waitForTimeout(200);
ok('undo still works after reloading the page', (await state('Hearthhull'))===s0, lab4);
const sz = JSON.stringify(saved['deck_i4ysyincyk']||{}).length; ok('saved deck size reasonable', sz < 120000, Math.round(sz/1024)+' KB');
await p.setViewportSize({width:420,height:900}); await p.waitForTimeout(150);
ok('no sideways scroll on a phone', !(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)));
console.log(out.join('\n')); console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
