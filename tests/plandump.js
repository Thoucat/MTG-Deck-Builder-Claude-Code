// Dumps every deck's plan (planRows) once the playtests have settled, to compare before and after a change.
//   node -r ./tests/serve-hook.js tests/plandump.js <data folder> <out.json>
// Then: node tests/plandump.js --diff before.json after.json
const fs=require('fs');
if (process.argv[2]==='--diff'){
  const A=JSON.parse(fs.readFileSync(process.argv[3])), B=JSON.parse(fs.readFileSync(process.argv[4])); let changed=0;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])){
    const a=A[k]||{rows:[]}, b=B[k]||{rows:[]}; const key=r=>r.add+' > '+r.cut;
    const am=new Map(a.rows.map(r=>[key(r),r])), bm=new Map(b.rows.map(r=>[key(r),r]));
    const gone=[...am.keys()].filter(x=>!bm.has(x)), added=[...bm.keys()].filter(x=>!am.has(x));
    const conf=[...am.keys()].filter(x=>bm.has(x) && am.get(x).conf!==bm.get(x).conf).map(x=>`${x}: ${am.get(x).conf} -> ${bm.get(x).conf}`);
    const cutTwice=b.rows.filter(r=>r.cut).map(r=>r.cut).filter((c,i,l)=>l.indexOf(c)!==i), addTwice=b.rows.map(r=>r.add).filter((c,i,l)=>l.indexOf(c)!==i);
    const addCut=b.rows.filter(r=>b.rows.some(o=>o.cut===r.add));
    console.log(`${a.name||b.name}: ${a.rows.length} -> ${b.rows.length} rows`);
    for (const x of gone) console.log('   - '+x); for (const x of added) console.log('   + '+x); for (const x of conf) console.log('   ~ '+x);
    if (cutTwice.length||addTwice.length||addCut.length){ console.log('   CONTRADICTION', JSON.stringify({cutTwice, addTwice, addCut:addCut.map(r=>r.add)})); changed++; }
    if (gone.length||added.length||conf.length) changed++;
  }
  console.log(changed ? `\n${changed} deck(s) differ` : '\nno differences'); process.exit(0);
}
const {chromium}=require('playwright');
const dir=process.argv[2], out=process.argv[3];
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000}); sample.json=async()=>({});
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{},get:async()=>({exists:false})})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html');
await p.waitForFunction(()=>window.__lab && !window.__lab.S.loading, null, {timeout:60000});
// wait for the playtests to finish and stay finished
let quiet=0; for (let i=0;i<120 && quiet<4;i++){ await p.waitForTimeout(1000); const busy=await p.evaluate(()=>Object.values(window.__lab.S.simRunning||{}).some(Boolean)||Object.values(window.__lab.S.pathBusy||{}).some(Boolean)); quiet = busy?0:quiet+1; }
const res = await p.evaluate(()=>{ const L=window.__lab, o={}; for (const d of L.S.decks){ const R=L.planRows(d); o[d.id]={name:d.name, rows:(R.rows||[]).filter(r=>r.conf==='strong'||r.conf==='good').map(r=>({add:r.s&&r.s.card, cut:(r.rp&&r.rp.name)||(typeof r.cut==='string'?r.cut:(r.cut&&(r.cut.name||r.cut.card)))||'', conf:r.conf, gain:Math.round((r.gain||0)*100)/100}))}; } return o; });
fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log('wrote', out, Object.values(res).map(x=>x.name+':'+x.rows.length).join(', '), errs.length?'ERRORS '+errs.join(' | '):'');
await b.close(); })();
