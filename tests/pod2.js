const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:1500}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const names = await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].map(b=>b.querySelector('span')?b.childNodes[0].textContent.trim():b.innerText.trim()));
for (let i=0;i<names.length;i++){
  await p.evaluate(i=>document.querySelectorAll('.nav [data-v^="deck:"]')[i].click(), i); await p.waitForTimeout(150);
  await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="play"]').click()); await p.waitForTimeout(200);
  const t0=Date.now(); await p.evaluate(()=>document.querySelector('[data-act=sim]').click());
  await p.waitForFunction(()=>document.querySelector('[data-act=sim]')?.innerText==='Run again', null, {timeout:300000});
  const r = await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); const sm=L.S.sim[d.id]; const f=(P)=>P?[2,3,4].map(n=>`${n}p ${Math.round(P.sizes[n].win)}% (stall ${Math.round(P.sizes[n].stall)})`).join(' · ')+' | how4: '+Object.entries(P.sizes[4].how).filter(x=>x[1]>0).map(([k,v])=>k+' '+Math.round(v)).join(', ')+' | vs: '+Object.entries(P.types).map(([k,v])=>`${k} ${Math.round(v[2])}/${Math.round(v[4])}`).join(' '):'-';
    return {name:d.name, live:Math.round(L.liveRatings(d).power*10)/10, now:f(sm.pods), after:f(sm.podsAfter), find:document.querySelector('.findings').innerText.replace(/\n/g,' ')}; });
  console.log(`== ${r.name} (power ${r.live}, ${Date.now()-t0} ms)\n   now:   ${r.now}\n   after: ${r.after}`);
  if (process.argv[3]) console.log('   ', r.find);
}
console.log('ERRORS', errs); await b.close();})();
