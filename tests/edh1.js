const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:1400}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.__prompts=[]; const sample=async()=>({text:'ok'}); sample.json=async(pr)=>{ window.__prompts.push(pr); await new Promise(r=>setTimeout(r,99999)); };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
for (const nm of ['Hearthhull','Karlo','Ghalta','Giada']){
  await p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), nm); await p.waitForTimeout(200);
  const cs = await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); const c=L.comboStatus(d); return {have:c.have.map(x=>x.cards.join('+')+(x.infinite?' (inf)':'')), near:c.near.slice(0,4).map(x=>x.add.name+(x.spare?' [spare]':x.owned?' [owned]':'')+' -> '+x.cards.join('+'))}; });
  console.log('=====', nm, '\n combos in deck:', cs.have.join(' | ')||'-', '\n one away:', cs.near.join(' | ')||'-');
  await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1800);
  for (const mode of ['collection','commander']){
    await p.evaluate(()=>document.querySelectorAll('details.fbox, details.morefits, details.calls').forEach(x=>x.open=true)); await p.selectOption('#rec-from', mode); await p.waitForTimeout(1200); await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(400);
    const rows = await p.evaluate(()=>[...document.querySelectorAll('.gflist .gfrow')].slice(0,7).map(r=>r.querySelector('.gfbody').innerText.replace(/\s+/g,' ').slice(0,150)));
    console.log(' --', mode); rows.forEach(r=>console.log('    ', r));
  }
  await p.evaluate(()=>document.querySelectorAll('details.fbox, details.morefits, details.calls').forEach(x=>x.open=true)); await p.selectOption('#rec-from', 'collection'); await p.waitForTimeout(300);
  if (nm==='Hearthhull'){ await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(300); for (const x of await p.$$('.panel')) { try{ if ((await x.innerText()).includes('Commander Spellbook')) await x.screenshot({path:'combos.png'}); }catch(e){} }
    console.log(' bracket pill:', await p.evaluate(()=>[...document.querySelectorAll('.deck-head .pill')].map(e=>e.innerText).find(t=>/Bracket/.test(t)))); }
}
await click('[data-act=analyze]'); await p.waitForTimeout(6000);
const pr = await p.evaluate(()=>window.__prompts.find(x=>x.includes('expert Commander'))||'');
console.log('PROMPT:', (pr.match(/RECOMMEND FROM[^\n]*/)||[''])[0]); console.log((pr.match(/EDHREC \([^\n]*/)||[''])[0].slice(0,600)); console.log((pr.match(/COMBOS \([^\n]*/)||[''])[0].slice(0,400));
console.log('ERRORS', errs); await b.close();})();
