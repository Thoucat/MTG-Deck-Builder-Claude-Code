// Regression suite that works with any saved data (default: tests/fixtures). Used to vet every weekly update.
// node -r ./tests/serve-hook.js tests/regress.js [data folder]
const {chromium} = require('playwright'); const fs = require('fs'); const path = require('path');
const dir = process.argv[2] || path.join(__dirname, 'fixtures');
const docs = {}; for (const f of fs.readdirSync(dir)){ const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); docs[f.replace('.json','')] = r.data || r; }
// one deck carries a playtest report saved by an older version (five opponent types), the way real accounts do
{ const k = Object.keys(docs).find(x=>x.startsWith('deck_')); if (k) docs[k] = {...docs[k], simReport:{at:1, sig:'old', planSig:'', goal:7, cal:1, bracket:3, win:{2:40,3:30,4:25}, stall4:2, medWin4:10, how4:{combat:80}, lossBy4:{aggro:30},
  types:Object.fromEntries(['aggro','midrange','control','ramp','combo'].map(t=>[t,{2:40,4:25}])), wipe:{pct:20,rebuild:2,never:20,empty:20}, cmdTurn:3, cmdRemoved:40, swing:[], mull:null, mana:null, after:null}}; }
(async()=>{
  const b = await chromium.launch(); const out = []; const errs = []; const t0 = Date.now();
  const ok = (n, c, x='') => out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,220)+')':''}`);
  for (const [w, h, scheme] of [[1300, 1000, 'dark'], [400, 860, 'light']]){
    const p = await b.newPage({viewport:{width:w, height:h}, colorScheme:scheme}); p.on('pageerror', e=>errs.push(`${w}px: ${e.message}`));
    await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
      window.claude = {use: async n => n==='user' ? {id: async()=>'u_reg', isOwner: async()=>true} : n==='db' ? {collection:()=>({get: async()=>({docs:Object.entries(docs).map(([id,v])=>({id, exists:true, data:()=>JSON.parse(JSON.stringify(v))}))})}), doc:()=>({set: async()=>{}, delete: async()=>{}})} : n==='sample' ? sample : null}; }, docs);
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
    const ev = (f, a) => p.evaluate(f, a);
    const decks = await ev(()=>window.__lab.S.decks.map(d=>({id:d.id, name:d.name})));
    if (w===1300) ok('decks load', decks.length >= 1, decks.map(d=>d.name).join(', '));
    const over = [];
    for (const d of (w===1300 ? decks : decks.slice(0,1))){
      await ev(id=>document.querySelector(`[data-act=go][data-v="deck:${id}"]`).click(), d.id); await p.waitForTimeout(400);
      for (const t of ['status','sugg','roast','curve','maybe','play','list','settings']){
        await ev(t=>document.querySelector(`[data-act=tab][data-t="${t}"]`).click(), t); await p.waitForTimeout(t==='sugg'?900:300);
        if (await ev(()=>document.documentElement.scrollWidth > innerWidth+1)) over.push(`${d.name}/${t}`);
      }
      if (w!==1300) continue;
      const st = await ev(id=>{ const L=window.__lab; const dd=L.S.decks.find(x=>x.id===id); const r=L.planRows(dd).rows; return {rows:r.length, confs:r.map(x=>x.conf), cutsUnique: new Set(r.filter(x=>x.rp).map(x=>x.rp.name)).size===r.filter(x=>x.rp).length, total:[...dd.cards.cmd,...dd.cards.main].reduce((a,c)=>a+c.q,0)}; }, d.id);
      ok(`${d.name}: plan has no cut twice`, st.cutsUnique, `${st.rows} rows ${st.confs.join(',')}`);
      const pq = await ev(id=>{ const L=window.__lab; const dd=L.S.decks.find(x=>x.id===id); const rows=L.planRows(dd).rows; const plan=rows.filter(r=>r.conf==='strong'||r.conf==='good');
        const cs = L.comboStatus ? L.comboStatus(dd) : {near:[]}; const cuts = new Set(rows.filter(r=>r.rp).map(r=>r.rp.name));
        // a combo card the planner parked (no cut, with a note) is not being added
        // a card that finishes several combos (Exquisite Blood with Sanguine Bond or Aetherflux Reservoir) is broken only when every one of them loses a piece
        const broken = rows.filter(r=>r.rp).filter(r=>{ const cc = cs.near.filter(x=>x.add.name===r.s.card); return cc.length && cc.every(c=>c.cards.some(n=>cuts.has(n))); }).map(r=>r.s.card);
        return {n:plan.length, broken, reasons: plan.every(r=>(r.addWhy||'').length>10 && (!r.rp || (r.cutWhy||'').length>10))}; }, d.id);
      ok(`${d.name}: short plan (at most 8 own + 6 to buy), every swap explained, no combo it adds is cut`, pq.n<=14 && pq.reasons && !pq.broken.length, JSON.stringify(pq));
      ok(`${d.name}: 100 cards`, st.total===100, String(st.total));
      await ev(()=>document.querySelector('[data-act=tab][data-t="status"]').click()); await p.waitForTimeout(300);
      ok(`${d.name}: scorecard renders`, await ev(()=>document.querySelectorAll('.btile').length) >= 12);
      await ev(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(600);
      const sw = await ev(()=>{ const btn=document.querySelector('.plansec > .swaps > .swap2 [data-act=swap]'); if (!btn) return null; const r=btn.dataset.r; btn.click(); return r; });
      if (sw){ await p.waitForTimeout(400); const has = await ev(([id,r])=>window.__lab.S.decks.find(x=>x.id===id).cards.main.some(c=>c.name===r), [d.id, sw]);
        await ev(()=>document.querySelector('.deck-head [data-act=undo]').click()); await p.waitForTimeout(300);
        const back = await ev(([id,r])=>window.__lab.S.decks.find(x=>x.id===id).cards.main.some(c=>c.name===r), [d.id, sw]);
        ok(`${d.name}: a swap applies and undoes`, !has && back, sw); }
    }
    ok(`no horizontal overflow at ${w}px (${scheme})`, !over.length, over.join(', '));
    if (w===1300){
      // playtest runs and reports every opponent type
      await ev(id=>document.querySelector(`[data-act=go][data-v="deck:${id}"]`).click(), decks[0].id); await p.waitForTimeout(300);
      await ev(()=>document.querySelector('[data-act=tab][data-t="play"]').click());
      try{ await p.waitForFunction(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); return d.simReport && !Object.keys(L.S.simRunning).length; }, null, {timeout:90000}); }catch(e){}
      const sim = await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); return d.simReport ? {w:d.simReport.win, types:Object.keys(d.simReport.types)} : null; });
      ok('playtest runs against every opponent type', sim && sim.types.length >= 10 && sim.w[4] > 0 && sim.w[4] < 100, JSON.stringify(sim));
      // build a deck
      await ev(()=>document.querySelector('[data-act=go][data-v="build"]').click()); await p.waitForTimeout(2500);
      ok('build page ranks commanders', await ev(()=>document.querySelectorAll('.cmdrow').length) >= 5);
      await ev(()=>document.querySelector('[data-act=build-go]').click()); try{ await p.waitForFunction(()=>window.__lab.S.build && !window.__lab.S.build.busy, null, {timeout:60000}); }catch(e){}
      const bres = await ev(()=>{ const B=window.__lab.S.build; return B && B.res ? ['owned','b3','max'].map(m=>B.res[m].main.reduce((a,c)=>a+c.q, B.d.cards.cmd.length)) : B && B.err; });
      ok('three builds of exactly 100 cards', Array.isArray(bres) && bres.every(n=>n===100), JSON.stringify(bres));
      // guide
      await ev(()=>document.querySelector('[data-act=go][data-v="guide"]').click()); await p.waitForTimeout(500);
      ok('guide and FAQ render', await ev(()=>document.querySelectorAll('.gsec').length) >= 8 && await ev(()=>document.querySelectorAll('.faq').length) >= 10);
      // collection quick add
      await ev(()=>document.querySelector('[data-act=go][data-v="collection"]').click()); await p.waitForTimeout(500);
      await p.fill('#qadd-q', 'Sol Ring'); await ev(()=>document.querySelector('#qadd-form button[type=submit]').click()); await p.waitForTimeout(300);
      ok('quick add works', /Added Sol Ring/.test(await ev(()=>document.querySelector('#toast').innerText)));
      ok('a quick-added card is listed as recently added', await ev(()=>!!document.querySelector('#view') && /Recently added/.test(document.querySelector('#view').innerText)));
      await ev(id=>document.querySelector(`[data-act=go][data-v="deck:${id}"]`).click(), decks[0].id); await p.waitForTimeout(300);
      await ev(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(500);
      await ev(()=>document.querySelector('[data-act=plan-refresh]').click()); await p.waitForTimeout(500);
      ok('Refresh re-plans', /Plan refreshed/.test(await ev(()=>document.querySelector('#toast').innerText)));
      // consider a card: verdict, a cut, and it can go into the plan
      const cand = await ev(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); const have=new Set(d.cards.main.map(c=>c.name)); return ['Mind Stone','Thought Vessel','Wayfarer\'s Bauble','Fellwar Stone','Hedron Archive'].find(n=>!have.has(n)); });
      await p.fill('#cons-q', cand); await ev(()=>document.querySelector('#cons-form button[type=submit]').click()); await p.waitForTimeout(500);
      const cres = await ev(()=>{ const e=document.querySelector('#consider .consres'); return e ? {pill:(e.querySelector('.cons-sum .pill')||{}).textContent, cut:!!e.querySelector('[data-act=cons-plan]'), opts:e.querySelectorAll('#cons-cut option').length} : null; });
      ok('consider a card gives a verdict and a cut', cres && /Strong add|Good add|Your call|Not recommended/.test(cres.pill) && cres.cut && cres.opts > 5, JSON.stringify(cres));
      await p.fill('#cons-q', 'Swords to Plowshares'); await ev(()=>document.querySelector('#cons-form button[type=submit]').click()); await p.waitForTimeout(300);
      ok('consider explains cards that can’t go in', await ev(()=>!!document.querySelector('#consider .cons-bad, #consider .consres')));
      await p.fill('#cons-q', cand); await ev(()=>document.querySelector('#cons-form button[type=submit]').click()); await p.waitForTimeout(300);
      await ev(()=>document.querySelector('[data-act=cons-plan]').click()); await p.waitForTimeout(400);
      ok('a considered card can go into the plan', await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); return d.suggestions.some(x=>x.status==='open' && x.card===n && x.source==='user' && x.replaces); }, cand));
      ok('considered cards are remembered', await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===L.S.view.slice(5)); return (d.considered||[]).includes(n); }, cand));
    }
    await p.close();
  }
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); console.log(`(${Math.round((Date.now()-t0)/1000)} s)`); await b.close();
  process.exit(out.some(l=>l.startsWith('FAIL')) ? 1 : 0);
})();
