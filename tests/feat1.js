const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1300,height:1300}, permissions:['clipboard-read','clipboard-write']}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
await p.addInitScript(docs=>{ window.__prompts=[]; const sample=async()=>({text:'ok'}); sample.json=async(pr)=>{ window.__prompts.push(pr); await new Promise(r=>setTimeout(r,99999)); };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const txt = sel => p.evaluate(s=>{ const e=document.querySelector(s); return e ? e.innerText.replace(/\s+/g,' ') : '(none)'; }, sel);
const open = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const D = n => p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); return {games:(d.games||[]).length, versions:(d.versions||[]).length, main:d.cards.main.length, cal:null}; }, n);
// game log: 6 games -> calibration kicks in
await open('Karlo'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="play"]'); await p.waitForTimeout(500);
for (let i=0;i<6;i++){
  await p.evaluate(()=>{ const d=document.querySelector('.glform'); d.open=true; }); await p.waitForTimeout(100);
  await p.selectOption('#gl-res', i<1?'win':'loss'); await p.selectOption('#gl-pl','4'); await p.fill('#gl-turn','9');
  await p.evaluate(()=>{ document.querySelector('.gl-opp[data-v="combo"]').click(); document.querySelector('.gl-prob[data-v="wiped"]').click(); }); await p.fill('#gl-mvp','Exquisite Blood');
  await click('[data-act=gl-save]'); await p.waitForTimeout(250); }
const gl = await txt('.glform') ; const head = await p.evaluate(()=>[...document.querySelectorAll('.panel')].find(x=>x.innerText.includes('Game log'))?.innerText.replace(/\s+/g,' ').slice(0,330));
ok('six games logged', (await D('Karlo')).games===6, head);
const cal = await p.evaluate(()=>{ const c=window.__lab.S; return null; });
// prompt includes real games
await click('[data-act=analyze]'); await p.waitForTimeout(5000);
const pr = await p.evaluate(()=>window.__prompts.find(x=>x.includes('expert Commander'))||''); ok('analysis prompt includes the real games', /REAL GAMES the player logged \(6\): won 1/.test(pr), (pr.match(/REAL GAMES[^\n]*/)||[''])[0].slice(0,230));
// versions
await p.reload(); await p.waitForTimeout(3500);
await open('Ghalta'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(300);
await p.fill('#ver-name','Before swaps'); await click('[data-act=ver-save]'); await p.waitForTimeout(200);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(200); await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(200); await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(200);
await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(300); await click('[data-act=ver-cmp]'); await p.waitForTimeout(300);
const vc = await txt('.vcmp'); ok('version compare shows cards in and out', /In since then \(2\)/.test(vc) && /Out since then \(2\)/.test(vc), vc.slice(0,260));
await click('[data-act=ver-restore]'); await p.waitForTimeout(300); ok('restore brings the version back', !(await p.evaluate(()=>!!document.querySelector('.vcmp'))) && /Back to/.test(await txt('#toast')));
// export
await click('[data-act=export][data-v="manabox"]'); await p.waitForTimeout(300); const clip = await p.evaluate(()=>navigator.clipboard.readText()); ok('ManaBox CSV export', clip.startsWith('Name,Quantity,Board') && /,commander/.test(clip), clip.split('\n').slice(0,2).join(' / '));
await click('[data-act=export][data-v="moxfield"]'); await p.waitForTimeout(300); const clip2 = await p.evaluate(()=>navigator.clipboard.readText()); ok('Moxfield export marks the commander', /\*CMDR\*/.test(clip2.split('\n')[0]), clip2.split('\n')[0]);
// collection diff
await click('[data-act=go][data-v="collection"]'); await p.waitForTimeout(300); await p.evaluate(()=>document.querySelector('details.coll-import').open=true);
await p.fill('#coll-in', '3 Sol Ring\n1 Rhystic Study'); await click('[data-act=coll-add]'); await p.waitForTimeout(300);
const cd = await p.evaluate(()=>[...document.querySelectorAll('.panel')].find(x=>x.innerText.includes('What changed'))?.innerText.replace(/\s+/g,' ')||'');
ok('re-import shows what changed', /New \(4\)/.test(cd) && /Rhystic Study/.test(cd), cd.slice(0,200));
// next best move present on every deck
for (const n of ['Hearthhull','Karlo','Ghalta','Giada']){ await open(n); await p.waitForTimeout(150); ok(`next best move on ${n}`, /Next (best move|step)/i.test(await txt('.nextmove')), (await txt('.nextmove')).slice(0,120)); }
console.log(out.join('\n')); console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
