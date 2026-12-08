// Smoke test for a data refresh: a brand-new user (empty database) pastes a short decklist and the app
// should load the card data, the commander's EDHREC page, a short plan with one reason per card, and card images.
// Run from the repository root:  node -r ./tests/serve-hook.js tests/smoke.js
const {chromium} = require('playwright');
(async()=>{
  const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1300, height:1000}}); const errs = []; p.on('pageerror', e=>errs.push(e.message));
  await p.addInitScript(()=>{ window.claude = {use: async n => n==='user' ? {id: async()=>'u_smoke', isOwner: async()=>false} : n==='db' ? {collection:()=>({get: async()=>({docs:[]})}), doc:()=>({set: async()=>{}, delete: async()=>{}})} : null}; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000);
  const out = []; const ok = (n, c, x='') => out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const list = 'Commander\n1 Edgar Markov\n\nDeck\n1 Sol Ring\n1 Bloodline Keeper\n1 Swords to Plowshares\n1 Arcane Signet\n1 Captivating Vampire\n20 Swamp\n10 Mountain\n8 Plains';
  const had = await p.evaluate(list => { const t = document.querySelector('#quick-import'); if (!t) return false; t.value = list; document.querySelector('[data-act=quick-import]').click(); return true; }, list);
  ok('welcome screen takes a pasted decklist', had);
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async()=>{ const L = window.__lab; const d = L.S.decks[0]; if (!d) return {deck:false};
    await new Promise(res=>setTimeout(res, 1500)); const e = L.edhOf(d); const gf = L.greatFits(d);
    const idx = (await (await fetch('img/index.json')).json()).cards; const ei = await (await fetch('edh/index.json')).json();
    return {deck:true, cmd:d.cards.cmd.map(c=>c.name), edh: e ? e.decks : 0, fits: gf.length, top: gf.slice(0,5).map(f=>f.c.name), withImg: gf.slice(0,40).filter(f=>idx.includes(f.c.name.split(/\s+\/\/?\s+/)[0].replace(/[’‘]/g,"'").toLowerCase())).length, commanders: Object.keys(ei.commanders).length, at: ei.at}; });
  ok('the deck is created with its commander', r.deck && r.cmd[0]==='Edgar Markov', JSON.stringify(r.cmd));
  ok('EDHREC snapshot covers hundreds of commanders', r.commanders >= 300, `${r.commanders} commanders, ${r.at}`);
  ok('the commander’s EDHREC page loads', r.edh > 1000, `${r.edh} decks`);
  ok('great fits come back', r.fits >= 40, `${r.fits}: ${(r.top||[]).join(', ')}`);
  ok('most of the top 40 fits have images', r.withImg >= 30, `${r.withImg} of 40`);
  { const im = await p.evaluate(async()=>{ const u = await window.__lab.cardImages('Sol Ring'); if (!u) return null;
      const packs = performance.getEntriesByType('resource').filter(e=>/img\/p\d{3}\.webp/.test(e.name)).length;
      const ok = await new Promise(res=>{ const im = new Image(); im.onload=()=>res(im.naturalWidth); im.onerror=()=>res(0); im.src=u[0]; });
      return {dataUrl:u[0].startsWith('data:image/webp'), kb:Math.round(u[0].length*3/4/1024), width:ok, packs}; });
    ok('a card image is cut from a small pack and draws', im && im.dataUrl && im.width>200 && im.kb < 80 && im.packs < 40, JSON.stringify(im)); }
  await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="sugg"]').click()); await p.waitForTimeout(800);
  const pl = await p.evaluate(()=>{ const rows=[...document.querySelectorAll('.plansec > .swaps > .swap2')]; return {n:rows.length, why:rows.every(r=>r.querySelectorAll('.s-why')[0]?.textContent.trim().length>10), labels:document.querySelectorAll('.swap2 .trust, .s-src').length}; });
  ok('the plan shows a short list in two sections, each swap with a reason and no source labels', pl.n>=1 && pl.n<=14 && pl.why && !pl.labels, JSON.stringify(pl));
  ok('the plan has From your collection and Worth buying', await p.evaluate(()=>document.querySelectorAll('.plansec').length===2 && !!document.querySelector('.impact3 .im-now')));
  await p.evaluate(()=>document.querySelector('[data-act=tab][data-t="status"]').click()); await p.waitForTimeout(500);
  ok('the scorecard renders', await p.evaluate(()=>document.querySelectorAll('.btile').length) >= 12);
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL')) ? 1 : 0);
})();
