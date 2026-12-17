// Build a deck from scratch, and quick-add cards to the collection.
// node -r ./tests/serve-hook.js tests/feat3.js <folder of saved app data>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1300,height:1000}, permissions:['clipboard-read','clipboard-write']}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
await p.addInitScript(docs=>{ window.claude={use:async n=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const txt = sel => p.evaluate(s=>{ const e=document.querySelector(s); return e ? e.innerText.replace(/\s+/g,' ') : ''; }, sel);
// quick add
await click('[data-act=go][data-v="collection"]'); await p.waitForTimeout(500);
const before = await p.evaluate(()=>(window.__lab.S.collection.get('rhystic study')||{q:0}).q);
await p.fill('#qadd-q','Rhystic St'); await p.waitForTimeout(200); const opts = await p.evaluate(()=>[...document.querySelectorAll('#qadd-list option')].map(o=>o.value));
ok('typing suggests card names', opts.includes('Rhystic Study'), opts.slice(0,4).join(', '));
await p.fill('#qadd-q','Rhystic Study'); await p.fill('#qadd-n','2'); await click('#qadd-form button[type=submit]'); await p.waitForTimeout(300);
ok('Add puts the copies in the collection', await p.evaluate(()=>(window.__lab.S.collection.get('rhystic study')||{q:0}).q) === before+2);
ok('the box is ready for the next card', await p.evaluate(()=>document.activeElement.id==='qadd-q' && !document.activeElement.value));
await p.fill('#qadd-q','Not A Card At All'); await click('#qadd-form button[type=submit]'); await p.waitForTimeout(200);
ok('a misspelled name is refused', /isn’t in the Commander card database/.test(await txt('#toast')));
// card popup button
await p.evaluate(()=>window.__lab.S.view='collection'); await p.evaluate(()=>document.querySelector('.cardlink').click()); await p.waitForTimeout(500);
ok('card popup offers Add to collection', !!(await p.$('[data-cm=coll]')));
await p.keyboard.press('Escape');
// build page
await click('[data-act=go][data-v="build"]'); await p.waitForTimeout(3000);
const rows = await p.evaluate(()=>[...document.querySelectorAll('.cmdrow')].map(r=>r.innerText.replace(/\s+/g,' ').slice(0,200)));
ok('commanders ranked against the collection', rows.length>=10 && /coverage/.test(rows[0]), rows.slice(0,3).join(' | '));
ok('commanders you already have a deck for are left out', !rows.some(r=>/You have this deck/.test(r)));
await p.evaluate(()=>{ const b=document.querySelector('[data-act=bf-color][data-v="G"]'); b.click(); }); await p.waitForTimeout(300);
const green = await p.evaluate(()=>[...document.querySelectorAll('.cmdrow')].slice(0,6).map(r=>r.querySelector('[data-card]')).filter(Boolean).map(b=>window.__lab.card(b.dataset.card).ci));
ok('color filter keeps mono-green commanders', green.length>0 && green.every(c=>c==='G'), green.join(','));
await click('[data-act=bf-clear]'); await p.waitForTimeout(200);
await p.fill('#build-q','Edgar Markov'); await click('#build-form button[type=submit]'); await p.waitForFunction(()=>window.__lab.S.build && !window.__lab.S.build.busy, null, {timeout:60000}); await p.waitForTimeout(500);
const res = await p.evaluate(()=>{ const B=window.__lab.S.build; const f=r=>({n:r.main.reduce((a,c)=>a+c.q,1), power:r.power, buy:r.buy.length, cost:r.cost, gc:r.gc, over:r.buy.filter(c=>c.price>3).length}); return {o:f(B.res.owned), b:f(B.res.b3)}; });
ok('both builds have exactly 100 cards', res.o.n===100 && res.b.n===100, JSON.stringify(res));
ok('the bracket 3 build stays within its rules', res.b.gc<=3 && res.b.over===0, `GC ${res.b.gc}, over $20: ${res.b.over}`);
ok('power and cost are shown', /power/.test(await txt('#build-result')) && /\$/.test(await txt('#build-result')), (await txt('#build-result .bgrid')).slice(0,200));
// the Bracket 3 build buys nothing when your own cards already reach bracket 3 strength, so copy whichever build has cards to buy
const shopMode = await p.evaluate(()=>{ const b=document.querySelector('[data-act=build-shop]'); return b && b.dataset.v; });
let clip = ''; if (shopMode){ await click(`[data-act=build-shop][data-v="${shopMode}"]`); await p.waitForTimeout(200); clip = await p.evaluate(()=>navigator.clipboard.readText()); }
ok('shopping list copies', shopMode ? /Shopping list for Edgar Markov/.test(clip) : true, shopMode ? clip.split('\n')[0] : 'no build has cards to buy');
const n0 = await p.evaluate(()=>window.__lab.S.decks.length);
await click('[data-act=build-create][data-v="b3"]'); await p.waitForTimeout(800);
const nd = await p.evaluate(()=>{ const d=window.__lab.S.decks[0]; return {n:window.__lab.S.decks.length, name:d.name, cmd:d.cards.cmd[0]&&d.cards.cmd[0].name, total:[...d.cards.cmd,...d.cards.main].reduce((a,c)=>a+c.q,0), bracket:d.bracket, view:window.__lab.S.view}; });
ok('Create this deck adds a 100-card deck', nd.n===n0+1 && nd.cmd==='Edgar Markov' && nd.total===100 && nd.bracket===3 && nd.view.startsWith('deck:'), JSON.stringify(nd));
ok('no page errors', !errs.length, errs.join(' | '));
console.log(out.join('\n')); await b.close(); })();
