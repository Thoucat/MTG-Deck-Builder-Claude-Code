const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const errs=[]; const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
let saved={};
for (const round of [1,2]){
const p=await b.newPage(); p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(([docs,saved])=>{ window.__saved={}; window.__calls=0; const all={...docs, ...saved};
  const sample=async()=>({text:'ok'}); sample.json=async(pr)=>{ window.__calls++; const names=[...pr.matchAll(/^(.+?) \| /gm)].map(m=>m[1]).filter(n=>!n.startsWith('-')); const o={}; for (const n of names) o[n]=/Sol Ring|Signet|Talisman/.test(n)?['ramp']:['draw']; return o; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(all).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path.split('/').pop()]=JSON.parse(JSON.stringify(d))},delete:async()=>{}})}:n==='sample'?sample:null}; }, [docs, saved]);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const q = () => p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Karlo')); return {sol:L.card('Sol Ring').tags.join(','), swords:L.card('Swords to Plowshares').tags.join(','), tagged:!!L.card('Swords to Plowshares').claudeTagged}; });
if (round===1){
  const before = await q();
  await p.evaluate(()=>document.querySelector('[data-act=go][data-v="health"]').click()); await p.waitForTimeout(400);
  const line = await p.evaluate(()=>[...document.querySelectorAll('.check')].map(c=>c.innerText).find(t=>/automatic role tags/.test(t))||'');
  ok('health offers Claude role reading', !!line, line.slice(0,140));
  await p.evaluate(()=>document.querySelector('[data-act=tag-all]').click()); await p.waitForFunction(()=>!window.__lab.S.tagBusy, null, {timeout:60000}); await p.waitForTimeout(1500);
  const after = await q(); const calls = await p.evaluate(()=>window.__calls);
  ok('roles replaced by Claude’s', before.swords!==after.swords && after.tagged, `Swords: ${before.swords} → ${after.swords}; ${calls} Claude calls`);
  saved = await p.evaluate(()=>window.__saved); ok('roles saved to the account', !!(saved.tags && Object.keys(saved.tags.map).length>100), `${Object.keys((saved.tags||{map:{}}).map).length} cards`);
  saved = {tags: saved.tags};
} else {
  const r = await q(); ok('saved roles come back after a reload', r.tagged && r.swords==='draw', r.swords);
  const calls = await p.evaluate(()=>window.__calls); ok('no Claude calls needed on reload', calls===0);
}
await p.close(); }
console.log(out.join('\n')); console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
