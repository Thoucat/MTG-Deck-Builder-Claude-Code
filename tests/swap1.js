const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:1400}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000);
// let background playtests and per-swap tests finish
const t0=Date.now(); await p.waitForFunction(()=>window.__lab.S.decks.every(d=>window.__lab.swapsFresh(d)), null, {timeout:240000}); console.log('all swaps ranked in', Date.now()-t0, 'ms');
for (const nm of ['Hearthhull','Karlo','Ghalta','Giada']){
  const r = await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); const rows=Object.values(d.simReport.swaps.rows).map(x=>`${x.add}${x.cut?' for '+x.cut:''}: 4p ${x.d4>=0?'+':''}${x.d4} / 1v1 ${x.d2>=0?'+':''}${x.d2}`); return {rows, next:L.nextMove(d)}; }, nm);
  console.log('=====', nm, '\n next:', r.next.t, '['+r.next.label+']'); r.rows.forEach(x=>console.log('   ', x));
}
await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes('Karlo')).click()); await p.waitForTimeout(300);
await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(300);
await p.screenshot({path:'swaps.png'});
// do the next best move
const before = await p.evaluate(()=>document.querySelector('.nextmove').innerText); await p.evaluate(()=>document.querySelector('.nextmove button').click()); await p.waitForTimeout(400);
console.log('did:', before.replace(/\s+/g,' '), '| toast:', await p.evaluate(()=>document.querySelector('#toast').innerText.replace(/\s+/g,' ')));
console.log('ERRORS', errs); await b.close();})();
