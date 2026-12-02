// Click through every view, tab and button type for every deck, on a copy of the user's data.
// Reports page errors, console errors and rough timings.
const {chromium}=require('playwright'); const fs=require('fs');
const dir = process.argv[2] || 'rb8/lab';
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[]; const log=[];
p.on('pageerror',e=>errs.push('PAGEERROR '+e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push('CONSOLE '+m.text()); });
await p.addInitScript(docs=>{ window.__writes=0;
  const sample=async(i,o)=>{ if(o&&o.tools){ const t=o.tools.find(x=>x.name==='search_cards'); window.__search=await t.execute({tag:'draw'}); const c=o.tools.find(x=>x.name==='card_text'); window.__text=await c.execute({names:['Sol Ring']}); } return {text:'**Sol Ring** is fine.'}; };
  sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async()=>({archetype:'X',summary:'s',identity:'i',gameplan:'g',rating:{power:5},strengths:[],weaknesses:[],targets:{},directions:[],suggestions:[]});
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>Object.freeze(JSON.parse(JSON.stringify(v)))}))})}),doc:()=>({set:async(d)=>{window.__writes++; JSON.stringify(d);},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
const t0=Date.now(); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000); log.push('load '+(Date.now()-t0)+'ms');
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const time = async (label, fn) => { const t=Date.now(); await fn(); log.push(label+' '+(Date.now()-t)+'ms'); await p.waitForTimeout(60); };
for (const v of ['health','collection','home']) await time('view '+v, ()=>click(`[data-act=go][data-v="${v}"]`));
const decks = await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].map(b=>b.dataset.v));
for (const dv of decks){
  await click(`.nav [data-v="${dv}"]`); await p.waitForTimeout(150);
  for (const t of ['status','sugg','maybe','fits','play','curve','list','settings']) await time(dv.slice(5,9)+' tab '+t, ()=>click(`[data-act=tab][data-t="${t}"]`));
  await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(100);
  for (const act of ['whytog','nextrep','pathpick']){ await click(`[data-act=${act}]`); await p.waitForTimeout(100); }
  if (await click('.cardlink')){ await p.waitForTimeout(400); await p.keyboard.press('Escape'); }
  await p.evaluate(()=>{ const d=document.querySelector('details.fbox'); if(d) d.open=true; });
  if (await p.$('#f-show')){ await p.selectOption('#f-show','all'); await p.waitForTimeout(100); await p.selectOption('#f-own','buy'); await p.waitForTimeout(100); await p.selectOption('#f-own','all'); await p.selectOption('#f-show','open'); }
  await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(100); await click('[data-act=list-save]'); await p.waitForTimeout(100);
  await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(100);
  await p.evaluate(()=>{ const x=document.querySelector('#greatfits details.fbox'); const g=document.querySelector('#greatfits'); if (g) g.open=true; if (x) x.open=true; });
  if (await p.$('#fit-tag')) for (const id of ['fit-tag','fit-type','fit-src','fit-sort']){ const o=await p.$$eval(`#${id} option`,os=>os.map(o=>o.value)); await p.selectOption('#'+id,o[o.length-1]); await p.waitForTimeout(60); await p.selectOption('#'+id,o[0]); }
  await p.evaluate(()=>{ if (!window.__lab.S.chatOpen) document.querySelector('[data-act=chat-toggle]').click(); }); await p.waitForTimeout(150); await p.fill('#chat-in','test question'); await click('form#composer button[type=submit]'); await p.waitForTimeout(400);
}
log.push('chat tools: search lines '+String(await p.evaluate(()=>window.__search)).split('\n').length+'; card text ok '+String(await p.evaluate(()=>window.__text)).includes('Sol Ring'));
await click('[data-act=go][data-v="home"]'); await p.waitForTimeout(100);
await p.fill('#quick-import',"Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n4x Sol Ring\nSB: 1 Counterspell\n1 Not A Real Card\n1 Fire // Ice\n1 Lightning Bolt [M10]\n");
await click('[data-act=quick-import]'); await p.waitForTimeout(300);
log.push('odd import checks: '+await p.evaluate(()=>[...document.querySelectorAll('.check')].map(c=>c.innerText.replace(/\s+/g,' ')).join(' | ')));
await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(100);
log.push('odd import list: '+await p.evaluate(()=>document.querySelector('#deck-text').value.replace(/\n/g,' / ')));
await click('[data-act=tab][data-t="settings"]'); await click('[data-act=delete]'); await p.waitForTimeout(60); await click('[data-act=delete-yes]'); await p.waitForTimeout(200);
log.push('decks after delete: '+await p.evaluate(()=>document.querySelectorAll('.nav [data-v^="deck:"]').length)+'; writes '+await p.evaluate(()=>window.__writes));
console.log(log.join('\n')); console.log('ERRORS:', errs.length? errs : 'none');
await b.close();})();
