// Fair grades and the deck's own philosophy: notes become enforced rules, the plan respects them, every Claude prompt carries the
// philosophy, the play-experience rules and the playtest coverage, and the Play experience grade shows next to power.
// node -r ./tests/serve-hook.js tests/intent1.js tests/intent [shots dir]   (any folder with a Locust God deck and these notes works)
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const p=await b.newPage({viewport:{width:1366,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const r = await p.evaluate(async()=>{ const L=window.__lab; await L.loadTexts(); await L.loadEdh(); const d=L.S.decks.find(x=>x.cards.cmd.some(c=>c.name==='The Locust God'));
    if (!d) return null; await L.edhReady(d); const R=L.deckRules(d);
    return {rules:{noTutors:R.noTutors, noCombos:R.noCombos, big:R.bigCreatures, cheap:R.noCheapCreatures, themes:R.themes.map(x=>x.k), avoid:R.avoid},
      brk:['Goblin Electromancer','Dockside Extortionist','Sage of the Falls','Mystical Tutor','Gamble','Trinket Mage','Archmage Emeritus','Frost Titan','Consider'].map(n=>[n, L.noteBreaks(d, L.card(n))]),
      core:['Polymorph','Mass Polymorph','Dragon Fodder','Opt','Consecrated Sphinx','Arcane Signet'].map(n=>[n, (L.noteCore(d, L.card(n))||{}).k||'']),
      id:d.id}; });
  if (!r){ console.log('no Locust God deck in', dir); process.exit(1); }
  ok('notes: no tutors, no combos, big creatures only', r.rules.noTutors && r.rules.noCombos && r.rules.big, JSON.stringify(r.rules));
  ok('notes: themes are polymorph, spells, tokens and not wheels', ['polymorph','spells','tokens'].every(k=>r.rules.themes.includes(k)) && !r.rules.themes.includes('wheels'), r.rules.themes.join(','));
  ok('notes: named cards are off-limits', ['goblin electromancer','dockside extortionist','sage of the falls'].every(k=>r.rules.avoid.includes(k)), r.rules.avoid.join(', '));
  const B=Object.fromEntries(r.brk); ok('breaks: cheap creatures, tutors and named cards are out', B['Goblin Electromancer'] && B['Mystical Tutor'] && B['Gamble'] && B['Trinket Mage'] && B['Sage of the Falls'], JSON.stringify(r.brk));
  ok('breaks: a big creature and a cantrip are fine', !B['Frost Titan'] && !B['Consider'], `${B['Frost Titan']} / ${B['Consider']}`);
  const C=Object.fromEntries(r.core); ok('core: polymorph spells, token makers, cantrips and the creature pool are protected', C['Polymorph'] && C['Mass Polymorph'] && C['Dragon Fodder'] && C['Opt'] && C['Consecrated Sphinx'] && !C['Arcane Signet'], JSON.stringify(r.core));
  // open the deck, let the playtest and plan settle
  await p.evaluate(id=>{ [...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+id).click(); }, r.id); await p.waitForTimeout(500);
  for (let k=0;k<90;k++){ await p.waitForTimeout(1000); if (await p.evaluate(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return !!(d.simReport && d.simReport.cover && d.simReport.px); }, r.id)) break; }
  await p.waitForTimeout(4000);
  const q = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const rows=L.planRows(d).rows.filter(x=>x.conf==='strong'||x.conf==='good');
    const ctx=L.deckContext(d, false);
    return {adds:rows.map(x=>x.s.card), bad:rows.filter(x=>L.noteBreaks(d, L.card(x.s.card))).map(x=>x.s.card), coreCut:rows.filter(x=>{ if (!x.rp) return false; const c=L.noteCore(d, L.card(x.rp.name)); const a=L.noteCore(d, L.card(x.s.card)); return c && !(a && a.k===c.k); }).map(x=>x.rp.name+' for '+x.s.card),
      win:d.simReport&&d.simReport.win, cover:d.simReport&&d.simReport.cover, px:d.simReport&&d.simReport.px, power:L.liveRatings(d).power,
      ctx:{phil:/DECK PHILOSOPHY AND CONSTRAINTS/.test(ctx) && /every non-token creature must be a big/.test(ctx), fun:/PLAY EXPERIENCE RULES/.test(ctx) && /Suggestion filter/.test(ctx), cover:/PLAYTEST COVERAGE/.test(ctx), px:/PLAY EXPERIENCE \(measured/.test(ctx), first:ctx.startsWith("THE PLAYER'S DECK PHILOSOPHY")}}; }, r.id);
  ok('plan: no swap breaks the notes', !q.bad.length, q.bad.join(', '));
  ok('plan: no swap cuts the polymorph core (except for a card doing the same job)', !q.coreCut.length, q.coreCut.join('; '));
  ok('playtest: Locust God deck wins a fair share now (was 4% of 4-player games)', q.win && q.win[4] >= 20, JSON.stringify(q.win));
  ok('playtest: coverage measured', q.cover && q.cover.share>0, JSON.stringify(q.cover));
  ok('play experience: four parts and a score', q.px && ['fun','variance','pacing','resilience','score'].every(k=>q.px[k]>=1 && q.px[k]<=10), JSON.stringify(q.px&&{...q.px, notes:q.px.notes.length}));
  ok('prompts: philosophy first, fun rules, coverage and play experience', Object.values(q.ctx).every(Boolean), JSON.stringify(q.ctx));
  ok('power is no longer pinned to D', q.power >= 5, q.power.toFixed(2));
  const pp = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const r=d.simReport; return {now:L.liveRatings(d).power, after:L.planRatings(d).power, win:r.win[4], winAfter:r.after&&r.after.win[4], fresh:L.simPlanFresh(d), w:[10,13,20,30,40].map(L.winPower)}; }, r.id);
  ok('a plan that wins at least as often never shows lower power', !(pp.fresh && pp.winAfter>=pp.win) || pp.after >= pp.now - 1e-9, JSON.stringify(pp));
  ok('win rate maps to power smoothly through the grade lines', pp.w.every((x,i)=>!i || x>pp.w[i-1]) && Math.abs(pp.w[1]-4)<1e-9, JSON.stringify(pp.w));
  console.log('plan adds:', q.adds.join(', '));
  // big-creature decks (Ghalta): team pumps, doubling, cost reducers, haste, team trample and fight spells are read, and so is trample with reminder text
  const gh = await p.evaluate(()=>{ const L=window.__lab; const r=n=>{ const o=L.podCard(n); return !!(o.read && (o.eff || !o.abil)); };
    return {reads:['Overwhelming Stampede','Unnatural Growth',"Rhonas's Monument",'Goreclaw, Terror of Qal Sisma','Surrak, the Hunt Caller','Surrak and Goreclaw',"Garruk's Uprising",'Managorger Hydra','Ram Through','Bite Down','Monstrous Onslaught'].filter(n=>!r(n)),
      tramp:L.podCard('Ghalta, Primal Hunger').evasive, stamp:L.podCard('Overwhelming Stampede').pumpX, red:L.podCard('Goreclaw, Terror of Qal Sisma').costRed}; });
  ok('big-creature support cards are read by the playtest', !gh.reads.length && gh.tramp && gh.stamp==='gp' && gh.red && gh.red.minP===4, JSON.stringify(gh));
  // Ashling: a strong list the playtest only roughly models. With Claude rating it 8, a low simulated win rate can't drag it below a B.
  const ash = await p.evaluate(async()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.cards.cmd.some(c=>c.name==='Ashling, the Limitless')); if (!d) return null;
    for (let k=0;k<60 && !(d.simReport&&d.simReport.cover);k++){ if (k===0) document.querySelector(`[data-v="deck:${d.id}"]`)?.click(); await new Promise(r=>setTimeout(r,1000)); }
    const base=L.localScores([...d.cards.cmd,...d.cards.main]).s; d.analysis={at:Date.now(), rating:{power:8,speed:7,consistency:7,interaction:7,resilience:7,card_advantage:8}, base};
    return {cover:d.simReport&&d.simReport.cover, win:d.simReport&&d.simReport.win, power:L.liveRatings(d).power}; });
  if (ash){ ok('Ashling: its commander is only roughly modeled, so coverage is not high', ash.cover && ash.cover.level!=='high', JSON.stringify(ash.cover&&{share:ash.cover.share, level:ash.cover.level}));
    ok('Ashling: a strong rating survives a low simulated win rate (B or better)', ash.power >= 6, `${ash.power.toFixed(2)} with ${JSON.stringify(ash.win)}`); }
  // the grade tiles
  await p.evaluate(()=>{ const t=document.querySelector('[data-act=tab][data-t="analysis"]')||document.querySelector('[data-act=tab][data-t="overview"]'); if (t) t.click(); }); await p.waitForTimeout(800);
  const ui = await p.evaluate(()=>({tile:[...document.querySelectorAll('.rating .eyebrow')].some(e=>/Play experience/.test(e.textContent)), box:!!document.querySelector('.pxbox'), over:document.documentElement.scrollWidth>innerWidth+1, line:/play experience [A-F]/.test(document.body.innerText)}));
  ok('UI: Play experience shows next to power', ui.tile || ui.line, JSON.stringify(ui));
  ok('UI: no sideways scroll', !ui.over);
  if (shots){ const el = await p.$('.pxbox'); if (el){ await el.scrollIntoViewIfNeeded(); } await p.screenshot({path:`${shots}/px_desktop.png`}); }
  ok('no page errors', !errs.length, errs.slice(0,3).join(' | '));
  console.log(out.join('\n')); await b.close(); })();
