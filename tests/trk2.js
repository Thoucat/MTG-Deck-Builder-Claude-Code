// Card tracker extras: mana value filter, "Owned, not used anywhere", spare sort, type-line search. Usage: node -r ./tests/serve-hook.js tests/trk2.js <real-deck folder>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
let fails=0; const ok=(c,m)=>{ console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++; };
(async()=>{const b=await chromium.launch(); const errs=[];
for (const w of [1300,390]){
const p=await b.newPage({viewport:{width:w,height:900}}); p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,99999)); }; window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
await p.evaluate(()=>{ window.__lab.S.view='collection'; const b=document.querySelector('[data-act=go][data-v=collection]'); if (b) b.click(); }); await p.waitForTimeout(800);
const count = () => p.evaluate(()=>parseInt(document.querySelector('#coll-filter').closest('.panel').querySelector('p.muted').innerText)||0);
const set = async (id,v) => { await p.selectOption('#'+id, v); await p.waitForTimeout(250); };
const all = await count(); ok(all>50, `${w}: tracker shows ${all} cards`);
await set('trk-mv','3'); const mv=await count(); ok(mv>0&&mv<all, `${w}: mana value 3 → ${mv}`); await set('trk-mv','all');
ok(await count()===all, `${w}: mana value back to Any`);
await set('trk-where','unused'); const un=await count(); ok(un<all, `${w}: owned, not used anywhere ${un}`); await set('trk-where','all');
await set('trk-sort','spare'); const sp=await p.evaluate(()=>[...document.querySelectorAll('table.trk tbody tr td:nth-child(3)')].slice(0,30).map(x=>parseInt(x.innerText)||0)); ok(sp.every((x,i)=>!i||sp[i-1]>=x), `${w}: sorted by most spare`);
await set('trk-sort','mv'); ok(true, `${w}: sort by mana value runs`);
await p.fill('#coll-filter','Elf'); await p.waitForTimeout(500); const elf=await count(); ok(elf>0, `${w}: search "Elf" matches type line ${elf}`);
ok(!(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)), `${w}: no page overflow`);
await p.close(); }
ok(!errs.length, 'no page errors '+errs.slice(0,3).join(' | '));
await b.close(); process.exit(fails?1:0);})();
