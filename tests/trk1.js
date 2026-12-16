// Card tracker filters: each one narrows the table, Clear resets, no errors, phone has no sideways scroll
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const [w,h] of [[1300,900],[390,844]]){
  const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:'dark'}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  await p.evaluate(()=>document.querySelector('[data-act=go][data-v="collection"]').click()); await p.waitForTimeout(800);
  const count = () => p.evaluate(()=>{ const el=[...document.querySelectorAll('#view p.muted.small')].find(x=>/^\d+ cards?\. Plans/.test(x.innerText)); return el?+el.innerText.match(/^\d+/)[0]:-1; });
  const set = async (id, v) => { await p.selectOption('#'+id, v); await p.waitForTimeout(300); return count(); };
  const all = await count(); ok(`@${w}: tracker lists cards`, all>50, all);
  const lands = await set('trk-type','land'); ok(`@${w}: Type filter narrows`, lands>0 && lands<all, lands);
  const ok1 = await p.evaluate(()=>[...document.querySelectorAll('table.trk tbody tr td.nm > div.muted.small')].every(x=>/Land/.test(x.innerText))); ok(`@${w}: Type filter shows only lands`, ok1);
  await set('trk-type','any'); const g = await set('trk-color','G'); ok(`@${w}: Color filter narrows`, g>0 && g<all, g);
  const gm = await set('trk-color','multi'); ok(`@${w}: Multicolor filter`, gm>0 && gm<all, gm);
  await set('trk-color','any'); const p4 = await set('trk-price','4'); ok(`@${w}: Price filter narrows`, p4>=0 && p4<all, p4);
  await set('trk-price','any'); const gc = await set('trk-where','gc'); ok(`@${w}: Game Changers filter`, gc>=0 && gc<all, gc);
  const cleared = await p.evaluate(()=>{ const b=document.querySelector('[data-act=trk-clear]'); if (!b) return false; b.click(); return true; }); await p.waitForTimeout(300);
  ok(`@${w}: Clear filters resets`, cleared && await count()===all);
  await set('trk-sort','owned'); const top = await p.evaluate(()=>[...document.querySelectorAll('table.trk tbody tr')].slice(0,5).map(r=>+r.children[1].innerText)); ok(`@${w}: Most owned sorts`, top.every((v,i)=>!i||v<=top[i-1]), top.join(','));
  ok(`@${w}: no sideways scroll`, await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if (shots){ await set('trk-type','creature'); await p.screenshot({path:`${shots}/tracker_${w}.png`}); }
  ok(`@${w}: no page errors`, !errs.length, errs.slice(0,2).join(' | ')); await p.close(); }
console.log(out.join('\n')); await b.close(); })();
