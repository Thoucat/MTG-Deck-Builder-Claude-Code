// Biggest weakness on the Plan tab: the headline (lowest scorecard grade + worst playtest matchup), the swaps tagged as answering it,
// and the fallbacks (before the playtest, no playtest, empty collection, partner commanders, no commander). Desktop dark and phone light.
// node -r ./tests/serve-hook.js tests/weak1.js [folder of deck JSON] [screenshot folder]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path');
const dir=process.argv[2]||path.join(__dirname,'fixtures'); const shots=process.argv[3]||'';
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')); docs[f.replace('.json','')]=r.data||r; }
const GR=['S+','S','A','B','C','D','F'];
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
const open = async (w, h, scheme, dd) => { const p=await b.newPage({viewport:{width:w,height:h}, colorScheme:scheme}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, dd);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500); return {p, errs}; };
const go = async (p, n) => { await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, n); await p.waitForTimeout(300);
  await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(400); };
const settle = async (p, n) => { for (let k=0;k<150;k++){ await p.waitForTimeout(1000); if (await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); return !!d.simReport && !L.S.simRunning[d.id] && !L.S.swapBusy[d.id]; }, n)) break; }
  await p.waitForTimeout(1500); await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(500); };
// read the weakness, recompute it independently from the benchmarks and the playtest, and read the page, in one step
const read = (p, n) => p.evaluate(({n, GR})=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); document.querySelector('[data-act=tab][data-t="sugg"]').click();
  const W=L.weaknessOf(d); const B0=L.benchmarks(d).flatMap(g=>g.items).filter(x=>x.grade && x.id!=='wins');
  const Bs=B0.filter(x=>x.id!=='speed'); const B=Bs.some(x=>GR.indexOf(x.grade)>2) ? Bs : B0.filter(x=>x.id==='speed');   // Clock only leads when no deck-building grade is below A
  const worst=B.length?Math.max(...B.map(x=>GR.indexOf(x.grade))):-1; const r=L.simFresh(d)?d.simReport:null;
  const ws=r&&r.types?Object.entries(r.types).map(([k,v])=>[k,v[4]]).filter(x=>typeof x[1]==='number').sort((a,b)=>a[1]-b[1]):[];
  const rows=L.planRows(d).rows.filter(x=>x.conf!=='call'); const box=document.querySelector('.wkbox');
  const chips=[...document.querySelectorAll('.plansec .swap2 .chip.wk')].length;
  return {W:W&&{grade:W.grade&&{id:W.grade.id,g:W.grade.grade,name:W.grade.name}, opp:W.opp&&{k:W.opp.k,w4:W.opp.w4,bad:W.opp.bad}, tags:[...W.tags.entries()].map(([id,t])=>[rows.find(x=>x.s.id===id), t.map(x=>x.label)]).map(([x,t])=>`${x?x.s.card:'?'}${x&&x.rp?' for '+x.rp.name:''} [${t.join(', ')}]`), inPlan:W.inPlan, next:W.next, nTags:W.tags.size},
    worst: worst<=2 ? null : GR[worst], worstIds:B.filter(x=>GR.indexOf(x.grade)===worst).map(x=>x.id), opp:ws[0]||null, sim:!!r,
    tagIdsInRows: W ? [...W.tags.keys()].every(id=>rows.some(x=>x.s.id===id)) : true,
    box: box ? box.innerText : '', boxFirst: (()=>{ const pl=document.querySelector('.plan2'); if (!pl||!box) return false; const gs=pl.querySelector('.goalstrip, .mbench, .impact3'); return !gs || !!(box.compareDocumentPosition(gs) & Node.DOCUMENT_POSITION_FOLLOWING); })(),
    chips, chipsExpected: [...document.querySelectorAll('.plansec .swap2')].length ? null : 0, cmd:d.cards.cmd.length,
    over: document.documentElement.scrollWidth>innerWidth+1}; }, {n, GR});
const names0 = Object.values(docs).filter(v=>v && v.cards && (v.cards.cmd||[]).length).map(v=>v.name);

// 1. every deck, desktop dark: before the playtest, then after
{ const {p, errs} = await open(1366, 900, 'dark', docs);
  for (const n of names0){
    await go(p, n); const pre = await read(p, n);
    ok(`${n}: Plan renders before the playtest`, !errs.length, errs.join(' | '));
    if (pre.W) ok(`${n}: before the playtest the matchup line waits for it`, pre.sim || /playtest/i.test(pre.box), pre.box);
    await settle(p, n);
    // the weakness only reads the plan: the same rows, ranks and counts before and after it is computed and drawn
    const pr = await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); const sig=()=>L.planRows(d).rows.map(x=>`${x.conf} +${x.s.card}${x.rp?' -'+x.rp.name:''}`).join('|');
      const a=sig(); L.weaknessOf({...d, simReport:d.simReport}); L.weaknessPanel(d); document.querySelector('[data-act=tab][data-t="sugg"]').click(); const b=sig(); return {same:a===b, n:a.split('|').length}; }, n);
    ok(`${n}: weakness leaves the plan's rows and ranks unchanged`, pr.same, pr.n+' rows');
    const r = await read(p, n);
    ok(`${n}: weakness computed`, !!r.W);
    ok(`${n}: headline sits at the top of the plan`, r.box.startsWith('BIGGEST WEAKNESS') || /^Biggest weakness/i.test(r.box), r.box.slice(0,80));
    ok(`${n}: headline is above the grades and impact`, r.boxFirst);
    ok(`${n}: grade = the scorecard's lowest (below A)`, r.worst ? (r.W.grade && r.W.grade.g===r.worst && r.worstIds.includes(r.W.grade.id)) : !r.W.grade, JSON.stringify({w:r.W.grade, worst:r.worst, ids:r.worstIds}));
    if (r.W.grade) ok(`${n}: headline names the grade`, r.box.includes(r.W.grade.name) && r.box.includes(r.W.grade.g), r.box);
    ok(`${n}: matchup = the playtest's worst`, r.opp ? (r.W.opp && r.W.opp.k===r.opp[0] && r.W.opp.w4===r.opp[1]) : !r.W.opp, JSON.stringify({w:r.W.opp, opp:r.opp}));
    if (r.W.opp && r.W.opp.bad) ok(`${n}: headline names the worst matchup`, /Worst matchup/.test(r.box) && /\d+% of 4-player/.test(r.box), r.box);
    ok(`${n}: tagged swaps are plan rows`, r.tagIdsInRows);
    ok(`${n}: counts add up`, r.W.inPlan + r.W.next === r.W.nTags, `${r.W.inPlan}+${r.W.next} vs ${r.W.nTags}`);
    ok(`${n}: one chip per tagged swap on the page`, r.chips === r.W.nTags, `${r.chips} chips, ${r.W.nTags} tagged`);
    if (r.W.nTags) ok(`${n}: headline counts the tagged swaps`, /marked\s+Weakness/i.test(r.box), r.box);
    ok(`${n}: no sideways scroll`, !r.over);
    console.log(`--- ${n} (${r.cmd} commander${r.cmd===1?'':'s'})\n  ${r.box.replace(/\n+/g,'\n  ')}\n  tagged: ${r.W.tags.join('; ')||'none'}`);
    if (n===names0[0] && r.cmd===2) ok(`${n}: partner commanders get a weakness`, !!r.W);
  }
  // fallbacks without reloading: no playtest, no grades, no commander, an old saved deck with fields missing
  const f = await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.cards.cmd.length); const res={};
    const tryIt = (k, fn) => { try { res[k] = fn(); } catch(e){ res[k] = 'THREW '+e.message; } };
    tryIt('noSim', ()=>{ const x={...d, simReport:null}; const W=L.weaknessOf(x); return {opp:W&&W.opp, panel:L.weaknessPanel(x)}; });
    tryIt('noCmd', ()=>({W:L.weaknessOf({...d, id:'wk_nocmd', cards:{cmd:[], main:d.cards.main, maybe:[]}}), panel:L.weaknessPanel({...d, id:'wk_nocmd', cards:{cmd:[], main:d.cards.main, maybe:[]}})}));
    tryIt('undef', ()=>({W:L.weaknessOf(undefined), panel:L.weaknessPanel(undefined), chip:L.wkChip(undefined, undefined)}));
    tryIt('oldSave', ()=>{ const x={id:d.id, name:d.name, cards:d.cards}; const W=L.weaknessOf(x); return {ok:true, W:!!W}; });
    tryIt('chipNoRow', ()=>L.wkChip(d, {}));
    return res; });
  ok('no playtest: no matchup, panel says so', f.noSim && !f.noSim.opp && /No playtest|playtest finishes/.test(f.noSim.panel), JSON.stringify(f.noSim).slice(0,200));
  ok('no commander: no weakness, no panel', f.noCmd && f.noCmd.W===null && f.noCmd.panel==='', JSON.stringify(f.noCmd).slice(0,200));
  ok('missing deck: no throw', f.undef && f.undef.W===null && f.undef.panel==='' && f.undef.chip==='', JSON.stringify(f.undef));
  ok('old saved deck with fields missing: no throw', f.oldSave && f.oldSave.ok, JSON.stringify(f.oldSave));
  ok('chip for a row without a swap: empty', f.chipNoRow==='', f.chipNoRow);
  // missing grades: benchmarks throwing must not break the plan
  const mg = await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.cards.cmd.length); try { const W=L.weaknessOf({...d, cards:{cmd:d.cards.cmd, main:[], maybe:[]}}); return {ok:true, grade:W&&W.grade&&W.grade.id}; } catch(e){ return {ok:false, e:e.message}; } });
  ok('deck with no main cards: no throw', mg.ok, JSON.stringify(mg));
  ok('desktop: no page errors', !errs.length, errs.slice(0,3).join(' | '));
  if (shots){ await go(p, names0[0]); await settle(p, names0[0]); await p.screenshot({path:`${shots}/weakness-desktop.png`}); }
  await p.close(); }

// 2. empty collection + a deck with no commander, phone light
{ const dd = JSON.parse(JSON.stringify(docs)); for (const k of Object.keys(dd)) if (/collection/.test(k)) delete dd[k];
  const base = Object.entries(dd).find(([k,v])=>v && v.cards && v.cards.cmd && v.cards.cmd.length);
  dd.deck_wknocmd = {...JSON.parse(JSON.stringify(base[1])), id:'deck_wknocmd', name:'No commander (test)', cards:{cmd:[], main:base[1].cards.main.slice(0,40), maybe:[]}, simReport:null, analysis:null, suggestions:[]};
  const {p, errs} = await open(390, 844, 'light', dd);
  const n = names0[0]; await go(p, n); await settle(p, n); const r = await read(p, n);
  ok('empty collection: weakness still computed', !!r.W && r.box.length>20, r.box.slice(0,120));
  ok('empty collection: chips match tags', r.chips === (r.W?r.W.nTags:0), `${r.chips} vs ${r.W&&r.W.nTags}`);
  ok('phone: no sideways scroll', !r.over);
  console.log(`--- empty collection, ${n}\n  ${r.box.replace(/\n+/g,'\n  ')}`);
  await p.evaluate(()=>{ document.querySelector('[data-act=go][data-v="deck:deck_wknocmd"]')?.click(); }); await p.waitForTimeout(400);
  await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]')?.click()); await p.waitForTimeout(400);
  const nc = await p.evaluate(()=>({box:!!document.querySelector('.wkbox'), txt:(document.querySelector('.tabpanel')||{}).innerText||''}));
  ok('no commander: Plan shows the add-a-commander message, no weakness', !nc.box && /commander/i.test(nc.txt), nc.txt.slice(0,120));
  ok('phone/empty collection: no page errors', !errs.length, errs.slice(0,3).join(' | '));
  if (shots){ await go(p, n); await p.screenshot({path:`${shots}/weakness-phone.png`}); }
  await p.close(); }
console.log(out.join('\n')); console.log(`${out.filter(x=>x.startsWith('PASS')).length} passed, ${out.filter(x=>x.startsWith('FAIL')).length} failed`); await b.close(); })();
