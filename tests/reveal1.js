// Panels open where you can see them: Playstyle and Declined on the Plan tab (plus benchmark, Why?, Push back) scroll
// their panel into view, and closing Playstyle or Declined (✕ Close, the button again, or Esc) returns you to where you were.
// node -r ./tests/serve-hook.js tests/reveal1.js <real-deck folder> [shots dir]   (DECK=part of a deck name, default Karlo)
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2], shots=process.argv[3]; const docs={};
for (const f of fs.readdirSync(dir)){ if (f.startsWith('bak_')) continue; const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const DECK=process.env.DECK||'Karlo';
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,900],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}, deviceScaleFactor: shots?2:1}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const wait=ms=>p.waitForTimeout(ms);
// is the element's top on screen, below the sticky tabs?
const seen=s=>ev(s=>{ const e=document.querySelector(s); if(!e) return {ok:false, why:'missing'}; const r=e.getBoundingClientRect(); const t=document.querySelector('#view .tabs'); const tb=t?t.getBoundingClientRect().bottom:0; return {ok:r.top>=tb-2 && r.top<innerHeight-60, top:Math.round(r.top), tabs:Math.round(tb), h:innerHeight}; }, s);
await ev(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, DECK); await wait(300);
await click('[data-act=tab][data-t="sugg"]'); await wait(6000);
// put the plan's buttons near the top of the screen, as you'd see them
await ev(()=>{ const r=document.querySelector('[data-act=pathpick]').getBoundingClientRect(); window.scrollBy(0, r.top-140); }); await wait(300);
const y0=await ev(()=>Math.round(scrollY));
// ---- Playstyle
ok(`${W}: Playstyle button exists`, await click('[data-act=pathpick]')); await wait(900);
let s=await seen('.pathpick'); ok(`${W}: Playstyle picker opens on screen right under the buttons`, s.ok, JSON.stringify(s));
ok(`${W}: picker comes before the impact numbers`, await ev(()=>{ const a=document.querySelector('.pathpick'), b=document.querySelector('.impact3'); return !b || !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }));
ok(`${W}: picker has a Close button`, await ev(()=>!!document.querySelector('.pathpick [data-act=pathpick-close]')));
if (shots) await p.screenshot({path:`${shots}/playstyle-${W}.png`});
await click('.pathpick [data-act=pathpick-close]'); await wait(900);
let y=await ev(()=>Math.round(scrollY)); ok(`${W}: Close shuts the picker and you're back where you were`, !(await ev(()=>!!document.querySelector('.pathpick'))) && Math.abs(y-y0)<4, `${y} vs ${y0}`);
await click('[data-act=pathpick]'); await wait(700); await p.keyboard.press('Escape'); await wait(800);
y=await ev(()=>Math.round(scrollY)); ok(`${W}: Esc shuts the picker too`, !(await ev(()=>!!document.querySelector('.pathpick'))) && Math.abs(y-y0)<4, `${y} vs ${y0}`);
// ---- Declined
await click('.declined summary'); await wait(900);
s=await seen('.declined[open] .declbox'); ok(`${W}: Declined list opens on screen`, s.ok, JSON.stringify(s));
ok(`${W}: Declined list has a visible Close at the top`, await ev(()=>{ const c=document.querySelector('.declbox .panelhead [data-act=decl-close]'); if(!c) return false; const r=c.getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight; }));
if (shots) await p.screenshot({path:`${shots}/declined-${W}.png`});
// scroll around inside the page, then close from the bottom button
await ev(()=>{ const c=[...document.querySelectorAll('.declbox [data-act=decl-close]')].pop(); c.scrollIntoView({block:'center'}); }); await wait(400);
await ev(()=>[...document.querySelectorAll('.declbox [data-act=decl-close]')].pop().click()); await wait(900);
y=await ev(()=>Math.round(scrollY)); ok(`${W}: Close shuts the Declined list and you're back where you were`, !(await ev(()=>!!document.querySelector('.declined[open]'))) && Math.abs(y-y0)<4, `${y} vs ${y0}`);
await click('.declined summary'); await wait(700); await p.keyboard.press('Escape'); await wait(800);
ok(`${W}: Esc shuts the Declined list`, !(await ev(()=>!!document.querySelector('.declined[open]'))));
await click('.declined summary'); await wait(700); await click('.declined summary'); await wait(800);
y=await ev(()=>Math.round(scrollY)); ok(`${W}: pressing Declined again shuts it and returns you`, !(await ev(()=>!!document.querySelector('.declined[open]'))) && Math.abs(y-y0)<4, `${y} vs ${y0}`);
// ---- Why? on a plan row near the bottom of the screen
const why=await ev(()=>{ const bs=[...document.querySelectorAll('[data-act=whytog]')]; const b=bs.find(x=>{ const r=x.getBoundingClientRect(); return r.top>innerHeight*0.5; }) || bs[bs.length-1]; if(!b) return null; b.scrollIntoView({block:'end'}); b.click(); return b.dataset.id; });
if (why){ await wait(800); s=await seen('#why-'+CSS_escape(why)); ok(`${W}: Why? details open on screen`, s.ok, JSON.stringify(s)); }
// ---- Overview: a playstyle chip opens the Plan tab with the picker in view
await click('[data-act=tab][data-t="status"]'); await wait(1500);
if (await ev(()=>!!document.querySelector('[data-act=goto-dir]'))){ await ev(()=>document.querySelector('[data-act=goto-dir]').scrollIntoView({block:'center'})); await click('[data-act=goto-dir]'); await wait(1200);
  s=await seen('.pathpick'); ok(`${W}: a playstyle on Overview opens the Plan with the picker on screen`, s.ok, JSON.stringify(s)); await click('.pathpick [data-act=pathpick-close]'); await wait(500); }
// ---- benchmark tile
await click('[data-act=tab][data-t="status"]'); await wait(1200);
if (await ev(()=>{ const t=[...document.querySelectorAll('[data-act=bench]')].pop(); if(!t) return false; t.scrollIntoView({block:'end'}); t.click(); return true; })){ await wait(900); s=await seen('.bdetail'); ok(`${W}: a benchmark's details open on screen`, s.ok, JSON.stringify(s)); }
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
function CSS_escape(s){ return String(s).replace(/[^\w-]/g, c=>'\\'+c); }
