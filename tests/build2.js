// Build a deck: automatic power / bracket / win-rate estimates, Fun and Complexity gauges, How it plays,
// full playtests (one commander, and the three builds), multi-select filters and the Welcome section, at desktop and phone width.
// node -r ./tests/serve-hook.js tests/build2.js [data folder, default tests/fixtures] [screenshot dir]
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]||__dirname+'/fixtures'; const shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const idle=async n=>{ await p.waitForFunction(n=>{ const S=window.__lab.S; return !S.bEstBusy && Object.keys(S.bEst).length>=n; }, n, {timeout:120000}); await p.waitForTimeout(600); await p.waitForFunction(()=>!window.__lab.S.bEstBusy, null, {timeout:120000}); };
await click('[data-act=go][data-v=build]'); await p.waitForTimeout(500);
ok(`${W}: the Welcome section explains the page`, await ev(()=>/Welcome to Build a deck/.test(document.querySelector('.bwelcome')?.innerText||'') && document.querySelectorAll('.bsteps li').length===5));
ok(`${W}: no Estimate power button any more`, await ev(()=>!document.querySelector('[data-act=bf-est]')));
await idle(12);
const rows=await ev(()=>({rows:document.querySelectorAll('.cmdrow').length, est:document.querySelectorAll('.cmdrow .bstat-line').length, fun:document.querySelectorAll('.cmdrow .gauge.fun').length, cx:document.querySelectorAll('.cmdrow .gauge.cx').length, line:document.querySelector('.bstat-line')?.innerText}));
ok(`${W}: every commander on screen gets power, bracket and win rate on its own`, rows.rows===12 && rows.est===12 && /Power/.test(rows.line) && /Bracket ~\d \(/.test(rows.line) && /Wins ~\d+%/.test(rows.line), JSON.stringify(rows));
ok(`${W}: every commander shows Fun and Complexity`, rows.fun===12 && rows.cx===12);
const dist=await ev(()=>{ const L=window.__lab; const P=L.cmdFits().map(x=>L.cmdProfile(x)); const m=k=>P.map(x=>x[k]).sort((a,b)=>a-b)[P.length>>1]; return {fun:m('fun'), cx:m('cx'), lo:P.filter(x=>x.fun<4.5).length, hi:P.filter(x=>x.fun>=7.5).length, n:P.length}; });
ok(`${W}: fun and complexity spread out (medians near the middle)`, dist.fun>=5 && dist.fun<=7 && dist.cx>=4 && dist.cx<=6.5 && dist.lo>20 && dist.hi>20, JSON.stringify(dist));
await click('[data-act=bf-open]'); await p.waitForTimeout(300);
const how=await ev(()=>{ const h=document.querySelector('.cmdrow.open .howplay'); return h ? {plan:h.querySelectorAll('.hp-plan dt').length, themes:h.querySelectorAll('.hp-themes li').length, why:h.querySelectorAll('.hp-why li').length, txt:h.innerText.slice(0,120)} : null; });
ok(`${W}: How it plays shows the game plan, every theme explained and the reasons for the scores`, how && how.plan===5 && how.themes>=3 && how.why>=2, JSON.stringify(how));
const names=await ev(()=>{ const L=window.__lab; const ts=new Set(L.cmdFits().flatMap(x=>x.themes)); return [...ts].filter(t=>/A [a-z].* theme: EDHREC/.test(L.themeInfo(t).say)); });
ok(`${W}: almost every EDHREC theme has its own explanation`, names.length<=40, names.join(', '));
await click('[data-act=bf-sim]'); await p.waitForFunction(()=>Object.values(window.__lab.S.bSim).some(x=>x.win), null, {timeout:60000}); await p.waitForTimeout(300);
const sim=await ev(()=>document.querySelector('.cmdrow.open .hp-sim')?.innerText||'');
ok(`${W}: a full playtest runs from How it plays and shows win rates and matchups`, /1-on-1 \d+%/.test(sim) && /Best against/.test(sim) && /3,000 games/.test(sim), sim.slice(0,200));
if (shots) { await ev(()=>document.querySelector('.cmdrow.open').scrollIntoView()); await p.screenshot({path:`${shots}/build2-how-${W}.png`}); }
// filters
const n0=await ev(()=>window.__lab.cmdFits().filter(window.__lab.bfMatch).length);
await click('[data-act=bf-tog][data-k=types][data-v=tokens]'); await p.waitForTimeout(200); await click('[data-act=bf-tog][data-k=types][data-v=voltron]'); await p.waitForTimeout(200);
const ty=await ev(()=>{ const L=window.__lab; const f=L.cmdFits().filter(L.bfMatch); return {n:f.length, ok:f.every(x=>L.cmdProfile(x).types.some(t=>t==='tokens'||t==='voltron')), both:f.some(x=>L.cmdProfile(x).types.includes('voltron')) && f.some(x=>L.cmdProfile(x).types.includes('tokens'))}; });
ok(`${W}: deck type takes several picks and keeps commanders matching any of them`, ty.n>0 && ty.n<n0 && ty.ok && ty.both, JSON.stringify(ty));
await click('[data-act=bf-tog][data-k=cx][data-v=easy]'); await p.waitForTimeout(200);
await click('[data-act=bf-tog][data-k=themes]'); await p.waitForTimeout(200);
const th=await ev(()=>{ const L=window.__lab; const S=L.S; const f=L.cmdFits().filter(L.bfMatch); return {n:f.length, th:[...S.bf.themes], ok:f.every(x=>x.themes.some(t=>S.bf.themes.has(t)) && L.cmdProfile(x).cx<=4), shown:document.querySelectorAll('.cmdrow').length, clear:document.querySelector('[data-act=bf-reset]')?.textContent}; });
ok(`${W}: theme and complexity filters stack with deck type`, th.th.length===1 && th.ok && th.shown===Math.min(12, th.n) && /Clear 4 filters/.test(th.clear), JSON.stringify(th));
await click('[data-act=bf-reset]'); await p.waitForTimeout(200);
ok(`${W}: Clear filters brings the full list back`, await ev(n0=>window.__lab.cmdFits().filter(window.__lab.bfMatch).length===n0, n0));
await ev(()=>{ const s=document.querySelector('#bf-sort'); s.value='win'; s.dispatchEvent(new Event('change',{bubbles:true})); }); await idle(40);
const ws=await ev(()=>[...document.querySelectorAll('.bstat-line')].map(e=>+(e.textContent.match(/Wins ~(\d+)/)||[])[1]));
ok(`${W}: sorting by win rate estimates the 40 best fits and sorts them`, ws.length===12 && ws.every((v,i)=>!i || v<=ws[i-1]), ws.join(','));
await ev(()=>{ const s=document.querySelector('#bf-sort'); s.value='fit'; s.dispatchEvent(new Event('change',{bubbles:true})); }); await p.waitForTimeout(200);
await click('[data-act=bf-tog][data-k=brs][data-v="3"]'); await idle(40);
const br=await ev(()=>[...document.querySelectorAll('.bstat-line')].map(e=>(e.textContent.match(/Bracket ~(\d)/)||[])[1]));
ok(`${W}: the bracket filter keeps only that estimated bracket`, br.length>0 && br.every(x=>x==='3'), br.join(','));
await click('[data-act=bf-reset]'); await p.waitForTimeout(200);
// build + three-way playtest
await click('[data-act=build-go]'); await p.waitForFunction(()=>window.__lab.S.build && window.__lab.S.build.res, null, {timeout:60000}); await p.waitForTimeout(200);
await click('[data-act=bf-simbuilds]'); await p.waitForFunction(()=>window.__lab.S.build.sim && !window.__lab.S.build.simBusy, null, {timeout:60000}); await p.waitForTimeout(200);
const bs=await ev(()=>[...document.querySelectorAll('.bsum')].map(e=>(e.innerText.match(/Playtest wins: 1-on-1 \d+% · 3p \d+% · 4p \d+%/)||[''])[0]));
ok(`${W}: the three builds can be playtested side by side`, bs.length===3 && bs.every(Boolean), JSON.stringify(bs));
await click('[data-act=bf-buildhow]'); await p.waitForTimeout(200);
ok(`${W}: How it plays opens under the builds too`, await ev(()=>!!document.querySelector('#build-result .howplay .hp-plan')));
if (shots) await p.screenshot({path:`${shots}/build2-build-${W}.png`, fullPage:true});
await click('[data-act=bf-welcome][data-v="0"]'); await p.waitForTimeout(200);
ok(`${W}: the Welcome section hides and comes back`, await ev(()=>!document.querySelector('.bwelcome') && !!document.querySelector('[data-act=bf-welcome][data-v="1"]')));
await click('[data-act=bf-welcome][data-v="1"]');
ok(`${W}: nothing overflows the page width`, await ev(()=>document.documentElement.scrollWidth<=innerWidth+1));
ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
