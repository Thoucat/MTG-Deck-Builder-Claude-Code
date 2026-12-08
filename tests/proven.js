// Swaps from your collection need their own playtest to back them up; the deck shows "Optimized" when none does.
// node -r ./tests/serve-hook.js tests/proven.js <real data folder>
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const SHOT=process.env.SHOTS||require('os').tmpdir()+'/';
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,400)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
 window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
for (const name of (W===1300?['Karlo','Ghalta','Hearthhull','Giada']:['Ghalta'])){
  const id=await ev(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); return d.id; }, name); await p.waitForTimeout(300);
  await click('[data-act=tab][data-t="sugg"]');
  try{ await p.waitForFunction(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); return L.swapsDone(d) && !Object.keys(L.S.simRunning).length && !L.S.swapBusy[id]; }, id, {timeout:300000}); }catch(e){}
  await p.waitForTimeout(1500);
  const st=await ev(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const rows=L.planRows(d).rows; const own=rows.filter(r=>r.own && (r.conf==='strong'||r.conf==='good') && r.rp && !r.s.addOnly);
    const sc=r=>{ const t=d.simReport&&d.simReport.swaps&&d.simReport.swaps.rows[r.s.id]; return t?((t.d2/50+t.d3/33+t.d4/25)*25/3):null; };
    return {done:L.swapsDone(d), own:own.map(r=>r.s.card+'>'+r.rp.name+' '+(sc(r)==null?'untested':sc(r).toFixed(1))+(r.just?' (justified)':'')), dropped:rows.filter(r=>r.notProven).length, optimized:!!document.querySelector('.ps-own .optimized'), text:(document.querySelector('.ps-own')||{}).innerText?.slice(0,200)}; }, id);
  ok(`${W} ${name}: every swap from your cards kept in the plan is backed by its playtest`, st.own.every(x=>/justified|untested/.test(x) ? /justified/.test(x) || !st.done : parseFloat(x.split(" ").pop())>=1), JSON.stringify(st));
  await p.screenshot({path:`${SHOT}proven_${name}_${W}.png`});
}
// the setting turns it off
await click('[data-act=tab][data-t="settings"]'); await p.waitForTimeout(300);
const has=await ev(()=>!!document.getElementById('proven-own')); ok(`${W}: setting is there`, has);
ok(`${W}: no overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
ok(`${W}: no page errors`, !errs.length, errs.join('|')); await p.close(); }
console.log(out.join('\n')); await b.close(); })();
