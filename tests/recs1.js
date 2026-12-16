// One set of recommendations: constraints detected from the list itself (polymorph shell, no tutors, no combos, companion, budget),
// the plan's verdict on any card (shown on every tab and under Claude's replies), and EDHREC's average deck as a planner signal.
// node -r ./tests/serve-hook.js tests/recs1.js tests/intent [shots dir]   (needs a Locust God deck; its notes are cleared here)
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const p=await b.newPage({viewport:{width:1366,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const r = await p.evaluate(async()=>{ const L=window.__lab; await L.loadTexts(); await L.loadEdh(); const d=L.S.decks.find(x=>x.cards.cmd.some(c=>c.name==='The Locust God'));
    if (!d) return null; await L.edhReady(d); const notes = d.strategy; d.strategy = '';   // the list alone has to give the deck away
    const R = L.deckRules(d); const res = {list:Object.fromEntries(Object.entries(R.list).map(([k,v])=>[k, v.why])), big:R.bigCreatures, cheap:R.noCheapCreatures, noTutors:R.noTutors, themes:R.themes.map(x=>x.k), src:R.src,
      brk:['Goblin Electromancer','Mystical Tutor','Frost Titan','Consider'].map(n=>[n, L.noteBreaks(d, L.card(n))])};
    d.ruleOff = {poly:true, noTutors:true}; const R2 = L.deckRules(d); res.off = {big:R2.bigCreatures, cheap:R2.noCheapCreatures, noTutors:R2.noTutors, brk:L.noteBreaks(d, L.card('Goblin Electromancer'))};
    delete d.ruleOff; d.strategy = notes; res.id = d.id;
    // companion rules on their own
    const C = L.COMPANIONS; res.comp = {lurrus:[C['lurrus of the dream-den'].ok(L.card('Sol Ring')), C['lurrus of the dream-den'].ok(L.card('Wurmcoil Engine')), C['lurrus of the dream-den'].ok(L.card('Counterspell'))],
      jeg:[C['jegantha, the wellspring'].ok(L.card('Counterspell')), C['jegantha, the wellspring'].ok(L.card('Lightning Bolt'))], ker:[C['keruga, the macrosage'].ok(L.card('Opt')), C['keruga, the macrosage'].ok(L.card('Island'))]};
    return res; });
  if (!r){ console.log('no Locust God deck in', dir); process.exit(1); }
  ok('list: polymorph shell detected without notes', r.list.poly && r.themes.includes('polymorph') && (r.big || r.cheap), JSON.stringify(r.list));
  ok('list: detected rules are marked as from the list', r.src.bigCreatures==='list' || r.src.noCheapCreatures==='list', JSON.stringify(r.src));
  const B=Object.fromEntries(r.brk); ok('list: a cheap utility creature is out, a big one and a cantrip are fine', B['Goblin Electromancer'] && !B['Frost Titan'] && !B['Consider'], JSON.stringify(r.brk));
  ok('list: no-tutor list keeps tutors out', !r.list.noTutors || !!B['Mystical Tutor'], JSON.stringify(r.list.noTutors));
  ok('settings: switching detected rules off lifts them', !r.off.big && !r.off.cheap && !r.off.noTutors && !r.off.brk, JSON.stringify(r.off));
  ok('companions: Lurrus, Jegantha and Keruga rules', r.comp.lurrus.join()==='true,false,true' && r.comp.jeg.join()==='false,true' && r.comp.ker.join()==='false,true', JSON.stringify(r.comp));
  // open the deck and let the plan settle
  await p.evaluate(id=>{ [...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+id).click(); }, r.id); await p.waitForTimeout(500);
  for (let k=0;k<90;k++){ await p.waitForTimeout(1000); if (await p.evaluate(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return !!(d.simReport && d.simReport.px); }, r.id)) break; }
  await p.waitForTimeout(4000);
  const q = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const rows=L.planRows(d).rows; const inPlan=rows.filter(x=>x.conf==='strong'||x.conf==='good');
    const v = inPlan.map(x=>L.planVerdict(d, x.s.card)); const cutV = inPlan.filter(x=>x.rp).map(x=>L.planVerdict(d, x.rp.name));
    const text = `Try **${inPlan[0]?inPlan[0].s.card:'Opt'}**, and maybe **Goblin Electromancer** or **Mystical Tutor**.`;
    const html = L.chatVerdicts(d, text); const ctx = L.deckContext(d, false); const av = L.avgOf(d);
    return {v:v.map(x=>x.k), first:v[0]&&v[0].t, cut:cutV.map(x=>x.k), elec:L.planVerdict(d,'Goblin Electromancer'), html, nAdds:inPlan.length,
      ctx:{rules:/Constraints the app enforces/.test(ctx), avg:/EDHREC AVERAGE DECK/.test(ctx), poolClean:!/Goblin Electromancer \d+%/.test(ctx)}, av:av&&{n:av.n, match:av.match}, panel:!!L.avgPanel(d), rules:L.rulesPanel(d).length}; }, r.id);
  ok('verdict: every plan add says it is in the plan, with its rank', q.v.every(k=>k==='plan') && /#1/.test(q.first||'#1'), JSON.stringify(q.v)+' '+q.first);
  ok('verdict: every plan cut says the plan cuts it', q.cut.every(k=>k==='cut'), JSON.stringify(q.cut));
  ok('verdict: a card the rules forbid says Not for this deck', q.elec && q.elec.k==='no', JSON.stringify(q.elec));
  ok('chat: cards Claude names carry the same verdicts', /In your plan|Not for this deck/.test(q.html) && /Goblin Electromancer/.test(q.html), q.html.slice(0,200));
  ok('prompt: constraints present, EDHREC pool has no rule-breaking cards', q.ctx.rules && q.ctx.poolClean, JSON.stringify(q.ctx));
  ok('average deck: decoded when the snapshot has it (prompt + Plan panel)', !q.av || (q.av.n >= 40 && q.ctx.avg && q.panel), JSON.stringify(q.av));
  // Settings shows the rule chips, and a click switches one off
  await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='settings'); if (b) b.click(); }); await p.waitForTimeout(800);
  const chips = await p.$$eval('.rulechip', xs=>xs.map(x=>x.textContent.trim())); ok('settings: detected rules show as chips', chips.length>0, chips.join(' | '));
  if (chips.length){ await p.click('.rulechip'); await p.waitForTimeout(600); const off = await p.$$eval('.rulechip.off', xs=>xs.length); ok('settings: a click switches a rule off', off===1); }
  if (shots){ fs.mkdirSync(shots,{recursive:true}); await p.screenshot({path:shots+'/settings-rules.png'}); }
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); console.log(`${out.filter(x=>x.startsWith('PASS')).length}/${out.length} passed`); await b.close(); })();
