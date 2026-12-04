// Replacing the collection asks first, and an import can be undone (also after a reload).
// node -r ./tests/serve-hook.js tests/collundo.js
const {chromium} = require('playwright'); const fs = require('fs'); const path = require('path');
const dir = path.join(__dirname, 'fixtures'); const docs = {};
for (const f of fs.readdirSync(dir)){ const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); docs[f.replace('.json','')] = r.data || r; }
(async()=>{
  const b = await chromium.launch(); const out = []; const errs = []; const ok = (n,c,x='') => out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const store = {...docs};
  const open = async () => { const p = await b.newPage(); p.on('pageerror', e=>errs.push(e.message));
    await p.addInitScript(st=>{ window.__store=st; window.claude={use: async n => n==='user'?{id:async()=>'u_t', isOwner:async()=>true}: n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(window.__store).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}), doc:(k)=>({set:async(v)=>{ window.__saved=window.__saved||{}; window.__saved[String(k).split('/').pop()]=v; }, delete:async()=>{}})}:null}; }, store);
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000); return p; };
  let p = await open(); const ev=(f,a)=>p.evaluate(f,a);
  const total = () => ev(()=>[...window.__lab.S.collection.values()].reduce((a,c)=>a+c.q,0));
  await ev(()=>document.querySelector('[data-act=go][data-v="collection"]').click()); await p.waitForTimeout(400);
  const t0 = await total();
  await ev(()=>{ document.querySelector('#coll-in').value='1 Sol Ring\n1 Arcane Signet'; });
  await ev(()=>document.querySelector('[data-act=coll-replace]').click()); await p.waitForTimeout(300);
  { const tt=await total(), bt=await ev(()=>document.querySelector('[data-act=coll-replace]').textContent); ok('first Replace click only warns', tt===t0 && /Click again/.test(bt), tt+' '+bt); }
  await ev(()=>document.querySelector('[data-act=coll-replace]').click()); await p.waitForTimeout(300);
  ok('second click replaces', await total()===2, String(await total())); await p.waitForTimeout(1200);
  const saved = await ev(()=>JSON.parse(JSON.stringify(window.__saved && Object.values(window.__saved).find(v=>v && v.items && v.undo))));
  ok('undo point is saved with the collection', !!(saved && saved.undo.items.length));
  // reload with what was saved, then use "keep old cards and add these"
  await p.close(); store.collection = saved; p = await open();
  await p.evaluate(()=>document.querySelector('[data-act=go][data-v="collection"]').click()); await p.waitForTimeout(400);
  const has = await p.evaluate(()=>!!document.querySelector('[data-act=coll-undo-add]'));
  ok('after reload the import can still be undone', has);
  await p.evaluate(()=>document.querySelector('[data-act=coll-undo-add]').click()); await p.waitForTimeout(300);
  const t2 = await p.evaluate(()=>[...window.__lab.S.collection.values()].reduce((a,c)=>a+c.q,0));
  ok('old collection plus the pasted cards', t2===t0+2, `${t0} -> ${t2}`);
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0);
})();
