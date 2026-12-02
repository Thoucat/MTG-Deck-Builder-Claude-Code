const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const errs=[];
for (const who of ['owner','stranger','signedout']){
const p=await b.newPage(); p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(([docs,who])=>{ window.__saved={}; const col=(path)=>({get:async()=>({docs: path==='lab' && who!=='signedout' ? Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))})) : []})});
  window.claude={use:async(n)=>n==='user'?(who==='signedout'?null:{id:async()=>who==='owner'?'u_owner':'u_other',isOwner:async()=>who==='owner'}):n==='db'?(who==='signedout'?null:{collection:col,doc:(path)=>({set:async(d)=>{window.__saved[path]=1},delete:async()=>{}})}):null}; }, [docs, who]);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const r = await p.evaluate(()=>({decks:document.querySelectorAll('.nav [data-v^="deck:"]').length, welcome:!!document.querySelector('.welcome'), saved:Object.keys(window.__saved).slice(0,6), store:window.__lab.S.store}));
console.log(who, JSON.stringify(r)); await p.close(); }
console.log('ERRORS', errs); await b.close();})();
