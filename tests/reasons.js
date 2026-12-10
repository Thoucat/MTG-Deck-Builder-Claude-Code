// Swap reasons stay true to the swap shown: node -r ./tests/serve-hook.js tests/reasons.js
// The Karlov deck in tests/reasons copies suggestions from a real account that read wrong in the 2026-12-07 audit:
// a re-pointed swap keeping its old reason, a card that isn't in the deck, Claude arguing with itself, a budget stand-in.
const {chromium} = require('playwright'); const fs = require('fs'); const path = require('path');
const dir = process.argv[2] || path.join(__dirname, 'reasons');
const docs = {}; for (const f of fs.readdirSync(dir)){ const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); docs[f.replace('.json','')] = r.data || r; }
(async()=>{
  const b = await chromium.launch(); const out = []; const errs = [];
  const ok = (n, c, x='') => out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
  const p = await b.newPage({viewport:{width:1300, height:1000}}); p.on('pageerror', e=>errs.push(e.message));
  await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.json=async()=>{ await new Promise(r=>setTimeout(r,1e7)); };
    window.claude = {use: async n => n==='user' ? {id: async()=>'u_r', isOwner: async()=>true} : n==='db' ? {collection:()=>({get: async()=>({docs:Object.entries(docs).map(([id,v])=>({id, exists:true, data:()=>JSON.parse(JSON.stringify(v))}))})}), doc:()=>({set: async()=>{}, delete: async()=>{}})} : n==='sample' ? sample : null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
  const r = await p.evaluate(async()=>{ const L = window.__lab; const d = L.S.decks.find(x=>x.name.startsWith('Karlov'));
    for (let i=0; i<40 && L.planRows(d).pending; i++) await new Promise(r=>setTimeout(r, 250));
    const rows = L.planRows(d).rows; const by = n => rows.find(x=>x.s.card===n);
    const txt = x => x ? (x.addWhy||'') + ' | ' + (x.cutWhy||'') : null;
    return {all: rows.map(x=>({add:x.s.card, cut:x.rp&&x.rp.name, why:txt(x), conf:x.conf})), archon: by('Celestial Archon'), demon: by('Desecration Demon'), cleric: by('Starscape Cleric'), bastion: by('Bastion of Remembrance'), priest: by('Marauding Blight-Priest'), tenacity: !!by('Enduring Tenacity'), twice: rows.filter(x=>x.rp && x.conf!=='call').length - new Set(rows.filter(x=>x.rp && x.conf!=='call').map(x=>x.rp.name)).size}; });
  const t = x => x ? `${x.addWhy} | ${x.cutWhy}` : '';
  ok('the plan has rows', r.all.length > 3, r.all.length);
  ok('no two swaps cut the same card', r.twice === 0, r.twice);
  ok('a re-pointed swap drops the reason written for its old cut', r.archon && !/Exquisite Blood|combo piece/.test(t(r.archon)), t(r.archon));
  ok('a card that isn’t in the deck is never cited (Unholy Annex)', r.demon && !/Unholy Annex/.test(t(r.demon)), t(r.demon));
  ok('no budget talk after "no budget limits"', r.cleric && !/budget|\$/.test(t(r.cleric)), t(r.cleric));
  ok('the card passed over for price competes again (Enduring Tenacity)', r.tenacity);
  ok('no reason argues with itself ("so keep it", "though")', !r.all.some(x=>/so keep it|, though,|so cut/i.test(x.why||'')), r.all.filter(x=>/so keep it|, though,|so cut/i.test(x.why||'')).map(x=>x.why).join(' / '));
  ok('no reason names a card not in the deck or plan (Speaker of the Heavens)', !r.all.some(x=>/Speaker of the Heavens/.test(x.why||'')));
  const cuts = new Set(r.all.filter(x=>x.cut && x.conf!=='call').map(x=>x.cut));
  // names of added cards are blanked first: "Scheming Silvertongue // Sign in Blood" isn't the cut Sign in Blood
  const adds = r.all.map(x=>x.add).filter(Boolean).sort((a,b)=>b.length-a.length);
  const bare = w => adds.reduce((t,a)=>t.split(a).join('\u2022'), w||'');
  const leans = x => [...cuts].some(c=>c!==x.cut && bare(x.why).includes(c));
  ok('no reason leans on a card another swap cuts', !r.all.some(leans), r.all.filter(leans).map(x=>x.add+': '+x.why).join(' / '));
  ok('every swap still has a reason on both sides', r.all.filter(x=>x.conf!=='call' && x.cut).every(x=>x.why.split(' | ').every(s=>s.length>15)));
  ok('no page errors', !errs.length, errs.join(' / '));
  console.log(out.join('\n')); await b.close();
  if (out.some(x=>x.startsWith('FAIL'))) process.exitCode = 1;
})();
