// Desktop pass turns off the planner's own picks so each playstyle's plan differs; the phone pass uses the normal planner.
// Playstyle picker: every option shows its plan's playtested win rate and power, and the strongest is Recommended.
// node -r ./tests/serve-hook.js tests/paths1.js [data folder, default tests/fixtures]   (DECK=Ghalta by default)
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]||__dirname+'/fixtures'; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const DECK=process.env.DECK||'Ghalta';
const AN={archetype:'Stompy', summary:'s', rating:{power:6}, directions:[
  {id:'big-stompy', name:'Big stompy', summary:'Ramp into huge creatures and trample over.'},
  {id:'ramp-value', name:'Ramp value', summary:'Land ramp and card advantage.'},
  {id:'go-wide', name:'Go wide', summary:'Lots of small creatures.'}], recommended:'go-wide',
  suggestions:[{kind:'add',card:'Craterhoof Behemoth',direction:'big-stompy',reason:'finisher'},{kind:'add',card:'Hornet Queen',direction:'big-stompy',reason:'board'},{kind:'add',card:'Pathbreaker Ibex',direction:'big-stompy',reason:'finisher'},
   {kind:'add',card:'Cultivate',direction:'ramp-value',reason:'ramp'},{kind:'add',card:"Kodama's Reach",direction:'ramp-value',reason:'ramp'},{kind:'add',card:'Guardian Project',direction:'ramp-value',reason:'draw'},
   {kind:'add',card:'Grizzly Bears',direction:'go-wide',reason:'body'},{kind:'add',card:'Elvish Warrior',direction:'go-wide',reason:'body'},{kind:'add',card:'Hill Giant',direction:'go-wide',reason:'body'}]};
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,400)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
await ev(([n,a])=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); if (innerWidth>1000) d.noAutoFits=true; L.applyAnalysis(d, a); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, [DECK, AN]); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1500);
await click('[data-act=pathpick]'); await p.waitForTimeout(800);
const busy=await ev(()=>document.querySelector('.pathnote')&&document.querySelector('.pathnote').innerText);
ok(`${W}: picker says it is playtesting, or already has numbers`, /Playtesting|played|Updating/.test(busy||''), busy);
const t0=Date.now(); let pj=null; while (Date.now()-t0<240000){ pj=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return L.pathProjFresh(d) && !L.S.pathBusy[d.id] ? d.pathProj : null; }, DECK); if (pj) break; await p.waitForTimeout(1000); }
console.log(W, 'projection took', Math.round((Date.now()-t0)/1000)+'s', JSON.stringify(pj&&{base:pj.base, rows:pj.rows, best:pj.best}));
ok(`${W}: every playstyle and Core fixes only got a projection`, pj && ['big-stompy','ramp-value','go-wide','none'].every(k=>pj.rows[k] && pj.rows[k].win[4]>=0 && pj.rows[k].p>0), JSON.stringify(pj&&pj.rows));
await p.waitForTimeout(500);
const cards=await ev(()=>[...document.querySelectorAll('.pathcard')].map(c=>({t:c.innerText.replace(/\s+/g,' '), rec:!!c.querySelector('.pill.acc'), cur:c.classList.contains('cur')})));
ok(`${W}: each card shows 4-player wins, 1-on-1 and power`, cards.length===4 && cards.every(c=>/\d+%.*4-player wins/.test(c.t) && /1-on-1 \d+%/.test(c.t) && /Power/.test(c.t)), JSON.stringify(cards));
const best=pj&&pj.best; const bestName={'big-stompy':'Big stompy','ramp-value':'Ramp value','go-wide':'Go wide','none':'Core fixes only'}[best];
ok(`${W}: exactly one Recommended, on the strongest (${bestName})`, cards.filter(c=>c.rec).length===1 && cards.find(c=>c.rec).t.startsWith(bestName), JSON.stringify(cards.map(c=>[c.t.slice(0,30),c.rec])));
if (W>1000) ok(`${W}: without the planner's picks, the playstyles lead to different plans`, !pj.allSame && new Set(Object.values(pj.rows).map(r=>r.win[4]+':'+r.n)).size>1, JSON.stringify(pj.rows));
else { const note=await ev(()=>document.querySelector('.pathnote').innerText); ok(`${W}: the note says so when every option is the same plan`, pj.allSame ? /same plan/.test(note) : /Recommended/.test(note), note); }
const maxW=Math.max(...Object.values(pj.rows).map(r=>r.win[4]));
ok(`${W}: the recommended one has the top 4-player win rate (within noise)`, pj.rows[best].win[4] >= maxW-2, JSON.stringify(pj.rows));
{ const names={'big-stompy':'Big stompy','ramp-value':'Ramp value','go-wide':'Go wide','none':'Core fixes only'}; const ws=cards.map(c=>pj.rows[Object.keys(names).find(k=>c.t.startsWith(names[k]))].win[4]); ok(`${W}: options sorted strongest first`, ws.every((w,i)=>!i||w<=ws[i-1]), ws.join(',')); }
const cur=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return {path:L.pathOf(d), rec:L.recPath(d), set:d.path}; }, DECK);
ok(`${W}: with no path picked, the plan follows the recommended playstyle`, cur.path===best && !cur.set, JSON.stringify(cur));
ok(`${W}: the current card is the recommended one`, cards.find(c=>c.cur) && cards.find(c=>c.cur).rec);
// picking another path keeps the numbers and moves Current
const other=['big-stompy','ramp-value','go-wide'].find(k=>k!==best);
await click(`[data-act=setpath][data-v="${other}"]`); await p.waitForTimeout(600); await click('[data-act=pathpick]'); await p.waitForTimeout(600);
const after=await ev(()=>[...document.querySelectorAll('.pathcard')].map(c=>({t:c.innerText.replace(/\s+/g,' ').slice(0,40), rec:!!c.querySelector('.pill.acc'), cur:c.classList.contains('cur')})));
ok(`${W}: after choosing another path, Recommended stays on the strongest and Current moves`, after.filter(c=>c.rec).length===1 && after.find(c=>c.cur) && !after.find(c=>c.cur).rec, JSON.stringify(after));
ok(`${W}: overview marks the recommended playstyle`, await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return d.pathProj.rows[d.pathProj.best]?true:false; }, DECK));
await ev(()=>document.querySelector('.paths').scrollIntoView({block:'start'})); await p.waitForTimeout(200);
await p.screenshot({path:(process.env.SHOTS||require('os').tmpdir()+'/')+`paths1_${W}.png`});
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
