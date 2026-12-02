const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const errs=[];
for (const sc of ['light','dark']){
const p=await b.newPage({viewport:{width:390,height:900},colorScheme:sc}); p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,99999)); }; window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes('Hearthhull')).click()); await p.waitForTimeout(300);
const res=[];
for (const t of ['status','sugg','curve','fits','play']){ await click(`[data-act=tab][data-t="${t}"]`); await p.waitForTimeout(t==='fits'?1500:300); res.push(t+':'+(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))); if (sc==='dark' && t==='fits') await p.screenshot({path:'m_fits.png'}); }
await click('[data-act=target]'); await p.waitForTimeout(200); res.push('target:'+(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)));
if (sc==='dark'){ const el=await p.$('.deck-head'); await el.screenshot({path:'m_head.png'}); }
console.log(sc, 'overflow per view', res.join(' ')); await p.close(); }
console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
