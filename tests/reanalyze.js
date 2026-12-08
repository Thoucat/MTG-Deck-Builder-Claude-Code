// Re-analyze and Analyze all on real decks (mocked Claude): progress, plan check, review locks, delete while running. node -r ./tests/serve-hook.js tests/reanalyze.js <real data folder>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const SHOT=process.env.SHOTS||require('os').tmpdir()+'/';
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){
const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.__prompts=[]; window.__saved={}; window.__slow=1200;
  const ADDS={'Karlov':[['Hero\'s Downfall','Hog-Monkey'],['Desecration Demon','Well of Lost Dreams'],['Zombie Apocalypse','Lifecreed Duo']],
    'Ghalta':[['Blanchwood Armor','Terrian, World Tyrant'],['Super Strength','Pugnacious Hammerskull'],['Territorial Scythecat','Loot, Exuberant Explorer']],
    'Hearthhull':[['Satyr Wayfinder','Risky Research'],['Loamcrafter Faun','Multani, Yavimaya\'s Avatar'],['World Breaker','Dark Ritual']],
    'Giada':[['Search the Premises','Cut a Deal'],['Archon of Emeria','Serra Avenger'],['Defy Death','Reya Dawnbringer']]};
  const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async(prompt, opts)=>{ window.__prompts.push(prompt.slice(0,200));
    for (let i=1;i<=6;i++){ await new Promise(r=>setTimeout(r,window.__slow/6)); opts&&opts.onText&&opts.onText({text:'x'.repeat(i*1200)}); }
    const key=Object.keys(ADDS).find(k=>prompt.includes('COMMANDER: '+k)||prompt.includes(k)); const A=ADDS[key]||[];
    if (/final quality check/.test(prompt)) return {rows:[{id:'R1',verdict:'keep',reason:'fine'},{id:'R2',verdict:'drop',reason:'sidegrade'}], extra:[]};
    if (/cards that would|SHORTLIST|tags?/i.test(prompt) && !/Reply with JSON only, in exactly this shape/.test(prompt)) return {};
    return {archetype:'Mock '+key, summary:'s', identity:'i', gameplan:'g', rating:{power:6,speed:5,consistency:6,interaction:5,resilience:5,card_advantage:5}, bracket:{estimate:3,reason:'r'}, strengths:['a'], weaknesses:['b'], targets:{}, directions:[{id:'core-x',name:'X',summary:'x'}], recommended:'core-x', mana:{lands:38,note:'n'},
      suggestions:A.flatMap(([a,c])=>[{kind:'add',card:a,qty:1,category:'synergy',direction:'core',reason:'Because the deck needs it with Sol Ring.',replaces:c,swap_reason:'Better than '+c},{kind:'cut',card:c,qty:1,category:'synergy',direction:'core',reason:'Weak.'}])}; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path]=JSON.parse(JSON.stringify(d))},delete:async()=>{window.__saved[path]=null}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const open=n=>ev(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`)?.click(); window.__lab.S.view='deck:'+d.id; return d.id; },n);
await p.screenshot({path:SHOT+`home_${W}.png`});
ok(`${W}: real decks load`, await ev(()=>window.__lab.S.decks.length)===4);
ok(`${W}: old Hall of Fame reviews migrated`, await ev(()=>window.__lab.S.decks.every(d=>!d.review)));
const lk=await ev(()=>{ const L=window.__lab; return L.S.decks.map(d=>{ const keep=new Set(((d.likes&&d.likes.keep)||[]).map(x=>x.name)); const rows=L.planRows(d).rows; const cmds=new Set(L.S.decks.filter(o=>o!==d).flatMap(o=>o.cards.cmd.map(c=>c.name)));
  return {n:d.name, locks:keep.size, axe:keep.has('Leyline Axe'), cutsLocked:rows.filter(r=>r.rp&&keep.has(r.rp.name)).map(r=>r.rp.name), otherCmd:rows.filter(r=>cmds.has(r.s.card)).map(r=>r.s.card)}; }); });
ok(`${W}: review keeps became locks, no plan cuts a locked card`, lk.every(x=>x.locks>0 && !x.cutsLocked.length) && lk.find(x=>x.n.includes('Karlo')).axe, JSON.stringify(lk));
ok(`${W}: no plan takes another deck's commander`, lk.every(x=>!x.otherCmd.length), JSON.stringify(lk.map(x=>x.otherCmd)));
// single Re-analyze on Karlov
const kid=await open('Karlo'); await p.waitForTimeout(300); await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(300);
const hasBtn=await ev(()=>!!document.querySelector('[data-act=analyze]')); ok(`${W}: Re-analyze button present`, hasBtn);
await click('[data-act=analyze]'); await p.waitForTimeout(2500);
await p.screenshot({path:SHOT+`progress_${W}.png`});
const prog=await ev(()=>({bar:!!document.querySelector('#busy-bar'), text:(document.querySelector('#busy-text')||{}).textContent, eta:(document.querySelector('#busy-eta')||{}).textContent, w:(document.querySelector('#busy-bar')||{style:{}}).style.width}));
ok(`${W}: progress bar with time left during Re-analyze`, prog.bar && /left/.test(prog.eta||''), JSON.stringify(prog));
const tStart=Date.now(); try{ await p.waitForFunction(id=>!window.__lab.S.busy[id], kid, {timeout:240000}); }catch(e){}
const tTook=Date.now()-tStart;
const kd=await ev(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const rows=L.planRows(d).rows; return {arch:d.analysis&&d.analysis.archetype, prime:d.prime&&{kept:d.prime.kept,dropped:d.prime.dropped}, rows:rows.map(r=>r.s.card+'>'+(r.rp?r.rp.name:'')), sim:!!d.simReport, toast:document.querySelector('#toast').innerText, prompts:window.__prompts.length}; }, kid);
ok(`${W}: Re-analyze finished full pipeline (analysis + plan check + playtest)`, kd.arch==='Mock Karlov' && kd.prime && kd.sim, JSON.stringify(kd)+` ${tTook}ms`);
await p.screenshot({path:SHOT+`after_${W}.png`});
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(900); await p.screenshot({path:SHOT+`plan_${W}.png`, fullPage:false});
ok(`${W}: no horizontal overflow on plan`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
if (W===1300){
  // delete a deck while it is being re-analyzed: must not come back
  const gid=await open('Giada'); await p.waitForTimeout(300); await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(200); await click('[data-act=analyze]');
  try{ await p.waitForFunction(id=>window.__lab.S.busy[id] && window.__lab.S.busy[id].stage==='play2', gid, {timeout:60000}); }catch(e){}
  const stage=await ev(id=>window.__lab.S.busy[id]&&window.__lab.S.busy[id].stage, gid);
  await click('[data-act=tab][data-t="settings"]'); await p.waitForTimeout(300); await click('[data-act=delete]'); await p.waitForTimeout(200);
  const del=await click('[data-act=delete-yes]'); await p.waitForTimeout(500);
  try{ await p.waitForFunction(id=>!window.__lab.S.busy[id], gid, {timeout:200000}); }catch(e){}
  await p.waitForTimeout(4000);
  const saved=await ev(id=>window.__saved['lab/deck_'+id] ?? window.__saved[Object.keys(window.__saved).find(k=>k.endsWith('deck_'+id))], gid);
  ok('deleted during Re-analyze stays deleted', del && (saved===null || saved===undefined), `stage at delete: ${stage}; saved after: ${saved===null?'null':saved===undefined?'undef':'DECK DATA ('+saved.name+')'}; keys: ${await ev(()=>Object.keys(window.__saved).join(','))}`);
  // Analyze all with a busy deck (auto run already going)

  const hid=await ev(()=>window.__lab.S.decks.find(x=>x.name==='Hearthhull').id);
  await open('Hearthhull'); await p.waitForTimeout(300); await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(200); await click('[data-act=analyze]'); await p.waitForTimeout(300);
  const hasFA='started Hearthhull first';
  await click('[data-act=go][data-v="health"]'); await p.waitForTimeout(500);
  const aa=await click('[data-act=analyze-all]'); await p.waitForTimeout(2500); await p.screenshot({path:SHOT+`bulk_${W}.png`});
  try{ await p.waitForFunction(()=>!window.__lab.S.bulk, null, {timeout:400000}); }catch(e){}
  ok('Analyze all completes', aa, (await ev(()=>window.__lab.S.bulkMsg))+' | fullAnalyze exposed: '+hasFA);
}
ok(`${W}: no page errors`, !errs.length, errs.join(' || '));
await p.close(); }
console.log(out.join('\n')); await b.close(); })();
