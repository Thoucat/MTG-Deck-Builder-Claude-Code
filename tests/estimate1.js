// Playtest numbers are labeled as estimates when the playtest can't read all of a deck (fix B, sharing with friends):
// mid coverage keeps the grades with an "estimate" pill and note; low coverage stops grading Win rate/Clock/Wipe recovery,
// keeps them out of Biggest weakness and Roast, and every playtest view says so. High coverage shows none of it.
// node -r ./tests/serve-hook.js tests/estimate1.js [folder of deck JSON]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path');
const dir=process.argv[2]||path.join(__dirname,'fixtures');
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
  const p=await b.newPage({viewport:{width:1300,height:1000}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const name = await p.evaluate(()=>window.__lab.S.decks.find(d=>d.cards.cmd.length).name);
  await p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name===n); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click(); }, name);
  for (let k=0;k<150;k++){ await p.waitForTimeout(1000); if (await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); return !!d.simReport && d.simReport.cover && !L.S.simRunning[d.id]; }, name)) break; }
  await p.waitForTimeout(1500);
  const look = level => p.evaluate(async ({n, level})=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name===n); const r=d.simReport;
    r.cover = {...r.cover, level, share: level==='high'?92:level==='mid'?74:55, cmdRead: level!=='low', unread: level==='high'?[]:['Test Card A','Test Card B']}; r.at = (r.at||0)+1;
    // make sure the playtest has something bad to say, so the low case has something to hide
    r.win = [r.win[0], r.win[1], 10, 8, 6]; r.medWin4 = 14;
    const B = L.benchmarks(d).flatMap(g=>g.items); const pick = id => B.find(x=>x.id===id);
    const W = L.weaknessOf(d); const R = L.roastOf(d);
    document.querySelector('[data-act=tab][data-t="status"]').click(); await new Promise(res=>setTimeout(res, 500));
    const ov = {pills:[...document.querySelectorAll('.btile .estpill')].map(x=>x.textContent), note: !!document.querySelector('.feelcard .estnote') || !d.simReport.feel, head: (document.querySelector('.scorehead')||{}).innerText||''};
    document.querySelector('[data-act=tab][data-t="play"]').click(); await new Promise(res=>setTimeout(res, 800));
    const pt = (document.querySelector('.estnote')||{}).innerText||'';
    return {wins:pick('wins'), speed:pick('speed'), wipe:pick('wipe'), wg:W&&W.grade&&W.grade.id, wopp:!!(W&&W.opp), roast:R?R.burns.map(x=>x.id):null, ov, pt}; }, {n:name, level});
  const hi = await look('high');
  ok('high coverage: playtest grades shown with no estimate labels', hi.wins.grade && !hi.wins.est && !hi.ov.pills.length && !hi.pt, JSON.stringify({g:hi.wins.grade, pills:hi.ov.pills, pt:hi.pt}));
  ok('high coverage: win rate F shows in Roast', (hi.roast||[]).includes('wins'), JSON.stringify(hi.roast));
  const mid = await look('mid');
  ok('mid coverage: grades kept, marked as estimates', mid.wins.grade==='F' && mid.wins.est==='mid' && mid.speed.est==='mid', JSON.stringify([mid.wins.grade, mid.wins.est, mid.speed.est]));
  ok('mid coverage: tiles carry an "estimate" pill', mid.ov.pills.length>=2 && mid.ov.pills.every(x=>x==='estimate'), JSON.stringify(mid.ov.pills));
  ok('mid coverage: the Overview header says the win rate is an estimate', /an estimate/.test(mid.ov.head), mid.ov.head);
  ok('mid coverage: Playtest tab explains what it can’t read', /Estimate:.*74%.*Test Card A/s.test(mid.pt), mid.pt);
  ok('mid coverage: the feel card has the note', mid.ov.note);
  ok('mid coverage: Biggest weakness never leads with a playtest grade', !['speed','wipe','wins'].includes(mid.wg), mid.wg);
  const lo = await look('low');
  ok('low coverage: Win rate, Clock and Wipe recovery are not graded', !lo.wins.grade && !lo.speed.grade && (!lo.wipe.grade) && lo.wins.est==='low' && /Not graded/.test(lo.wins.why), JSON.stringify([lo.wins.grade, lo.speed.grade, lo.wipe.grade, lo.wins.why]));
  ok('low coverage: tiles say "not graded"', lo.ov.pills.length>=2 && lo.ov.pills.every(x=>x==='not graded'), JSON.stringify(lo.ov.pills));
  ok('low coverage: Playtest tab calls it a rough guess and names the commander', /Rough guess:.*55%.*and not .*main ability/s.test(lo.pt), lo.pt);
  ok('low coverage: no playtest matchup in Biggest weakness', !lo.wopp);
  ok('low coverage: Roast drops playtest burns', lo.roast && !lo.roast.some(x=>/^(wins|opp-|loss-combo|stall|wipe|mull|cmdrem)/.test(x)), JSON.stringify(lo.roast));
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0);
})();
