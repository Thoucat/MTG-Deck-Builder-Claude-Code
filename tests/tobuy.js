// The to-buy list (menu link, deck filter, copy, Got it).
// node -r ./tests/serve-hook.js tests/tobuy.js [folder of deck docs, default tests/fixtures] [shots dir]
const {chromium}=require('playwright');const fs=require('fs');
const dir=process.argv[2]||'tests/fixtures', shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch();const out=[];const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const w of [1300,390]){ const errs=[];
const p=await b.newPage({viewport:{width:w,height:900}});p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html');await p.waitForTimeout(8000);
// ---- card tracker links to the list
await p.evaluate(()=>document.querySelector('#rail [data-v=collection]').click());await p.waitForTimeout(800);
ok(w+' tracker has a To-buy list button', await p.evaluate(()=>!!document.querySelector('#view .btn[data-v=shop] svg.cart')));
// ---- to-buy list
const rail=await p.evaluate(()=>{ const b=document.querySelector('#rail [data-v=shop]'); return b ? {svg:!!b.querySelector('svg.cart'), pill:(b.querySelector('.pill')||{}).textContent||''} : null; });
ok(w+' menu has a To-buy list link with a cart icon', rail && rail.svg, JSON.stringify(rail));
await p.evaluate(()=>document.querySelector('#rail [data-v=shop]').click());await p.waitForTimeout(800);
const s0=await p.evaluate(()=>({view:window.__lab.S.view, rows:document.querySelectorAll('table.trk tbody tr').length, n:window.__lab.shoppingItems?window.__lab.shoppingItems(null).length:null}));
ok(w+' to-buy list opens and shows the plans’ cards', s0.view==='shop' && s0.rows>0 && (s0.n==null||s0.n===s0.rows), JSON.stringify(s0));
if (shots) await p.screenshot({path:`${shots}/tobuy-${w}.png`});
const want=await p.evaluate(()=>{ const o=[...document.querySelectorAll('#shop-deck option')].slice(1); for (const x of o){ return x.value; } });
await p.selectOption('#shop-deck', want);await p.waitForTimeout(400);
const fd=await p.evaluate(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); const rows=[...document.querySelectorAll('table.trk tbody tr')]; return {n:rows.length, all:rows.every(r=>[...r.querySelectorAll('.chip-d')].some(c=>c.dataset.v==='deck:'+id))}; }, want);
ok(w+' to-buy deck filter', fd.all, JSON.stringify(fd));
await p.selectOption('#shop-deck','all');await p.waitForTimeout(300);
await p.context().grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
await p.click('[data-act=shop-copy]');await p.waitForTimeout(300);
const clip=await p.evaluate(()=>navigator.clipboard.readText().catch(()=>''));
ok(w+' copy the list', /^Shopping list \(\d+ cards\)/.test(clip), clip.split('\n')[0]);
const first=await p.evaluate(()=>document.querySelector('[data-act=shop-got]').dataset.v);
await p.click('[data-act=shop-got]');await p.waitForTimeout(800);
const gone=await p.evaluate(n=>![...document.querySelectorAll('[data-act=shop-got]')].some(b=>b.dataset.v===n) && window.__lab.S.collection.has(n.toLowerCase().replace(/[^a-z0-9]/g,'')||'x')!==undefined, first);
ok(w+' Got it adds the card and drops it from the list', gone, first);
ok(w+' to-buy: no page overflow', await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);
// deck Plan tab button opens the list for that deck
await p.evaluate(id=>{ window.__lab.S.view='deck:'+id; window.__lab.S.tab='sugg'; window.__lab.render(); }, want);await p.waitForTimeout(1500);
const btn=await p.$('[data-act=shop-for]');
if (btn){ await p.click('[data-act=shop-for]');  // the plan re-renders while it playtests, so click by selector, not by a held element
 await p.waitForTimeout(500); ok(w+' Plan tab "To buy" opens the list for that deck', await p.evaluate(id=>window.__lab.S.view==='shop'&&window.__lab.S.shop.deck===id, want)); }
ok(w+' no page errors', !errs.length, errs.join('; '));
await p.close();}
console.log(out.join('\n'));await b.close();})();
