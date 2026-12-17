// Recommendation consistency: the plan, the verdict pills on every tab, great fits and land suggestions must agree,
// respect locks, colors, bans, deck notes and the target bracket, and stay right after settings, collection,
// skip/undo and target changes.
//   node -r ./tests/serve-hook.js tests/consist.js [data folder]      (defaults to tests/fixtures)
const {chromium}=require('playwright'); const fs=require('fs');
const dir = process.argv[2] || 'tests/fixtures';
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
let fails=0; const ok=(name, cond, info)=>{ console.log((cond?'PASS ':'FAIL ')+' '+name+(cond||info==null?'':'  '+JSON.stringify(info).slice(0,process.env.FULL?1e6:400))); if(!cond) fails++; };
(async()=>{ const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000}); sample.json=async()=>({});
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{},get:async()=>({exists:false})})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html');
await p.waitForFunction(()=>window.__lab && !window.__lab.S.loading, null, {timeout:60000});
let quiet=0; for (let i=0;i<120 && quiet<3;i++){ await p.waitForTimeout(1000); const busy=await p.evaluate(()=>Object.values(window.__lab.S.simRunning||{}).some(Boolean)); quiet = busy?0:quiet+1; }
await p.waitForFunction(()=>window.__lab.planRows(window.__lab.S.decks[0]).rows.length>0, null, {timeout:30000}).catch(()=>{});

const R = await p.evaluate(()=>{ const L=window.__lab, S=L.S, out=[];
  const n = x => String(x||'').toLowerCase();
  for (const d of S.decks){ if (!d.cards.cmd.length) continue;
    const rows = L.planRows(d).rows||[]; const IN = rows.filter(r=>r.conf==='strong'||r.conf==='good');
    const adds = IN.map(r=>r.s.card), cuts = IN.filter(r=>r.rp).map(r=>r.rp.name);
    const keep = new Set(((d.likes&&d.likes.keep)||[]).map(x=>n(x.name)));
    const inDeck = new Set([...d.cards.cmd,...d.cards.main].map(c=>n(c.name)));
    const ci = new Set(d.cards.cmd.flatMap(c=>[...(L.card(c.name)||{ci:''}).ci]));
    const st = L.deckStatus(d);
    const bad = {cutTwice:cuts.filter((c,i)=>cuts.indexOf(c)!==i), addTwice:adds.filter((c,i)=>adds.indexOf(c)!==i),
      addInDeck:adds.filter(a=>inDeck.has(n(a)) && !/^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(a)), cutLocked:cuts.filter(c=>keep.has(n(c))), cutCmd:cuts.filter(c=>d.cards.cmd.some(x=>n(x.name)===n(c))),
      addAlsoCut:adds.filter(a=>cuts.some(c=>n(c)===n(a))), offColor:adds.filter(a=>{ const c=L.card(a); return c && [...c.ci].some(ch=>!ci.has(ch)); }),
      banned:adds.filter(a=>{ const c=L.card(a); return c && c.flags.includes('B'); }), notes:adds.filter(a=>{ const c=L.card(a); return c && L.noteBreaks(d,c); }),
      bracket:IN.filter(r=>!r.forced).map(r=>r.s.card).filter(a=>{ const c=L.card(a); return c && L.goalBr(d) && L.bracketBreaks(d, c, st.gc.length, st.extraTurns.length); }),
      verdictAdd:adds.filter(a=>{ const v=L.planVerdict(d,a); return !v || v.k!=='plan'; }), verdictCut:cuts.filter(c=>{ const v=L.planVerdict(d,c); return !v || v.k!=='cut'; })};
    let gf=[]; try{ gf = (L.greatFits(d)||[]).map(x=>x&&x.c&&x.c.name).filter(Boolean); }catch(e){ bad.gfError=[e.message]; }
    bad.fitIsCut = gf.filter(a=>cuts.some(c=>n(c)===n(a))); bad.fitInDeck = gf.filter(a=>inDeck.has(n(a)));
    bad.fitOffColor = gf.filter(a=>{ const c=L.card(a); return c && [...c.ci].some(ch=>!ci.has(ch)); });
    out.push({name:d.name, nAdds:adds.length, bad}); }
  return out; });
for (const x of R){ for (const [k,v] of Object.entries(x.bad)) ok(`${x.name}: ${k}`, !v.length, v); }
ok('every deck has a plan', R.every(x=>x.nAdds>0), R.map(x=>x.name+':'+x.nAdds));

// a banned card or a card outside the colors gets the right verdict pill, not "Not in plan yet"
const pills = await p.evaluate(()=>{ const L=window.__lab, d=L.S.decks.find(x=>x.cards.cmd.length); return {banned:L.planVerdict(d,'Dockside Extortionist'), primeval:L.planVerdict(d,'Primeval Titan'), cmd:L.planVerdict(d,d.cards.cmd[0].name)}; });
ok('a banned card reads as not for this deck', pills.banned && pills.banned.k==='no', pills.banned);
ok('the commander reads as your commander', pills.cmd && pills.cmd.k==='deck', pills.cmd);

// cached plan matches a fresh one after each kind of change that doesn't go through a deck save
const fresh = async label => { const r = await p.evaluate(()=>{ const L=window.__lab; return L.S.decks.filter(d=>d.cards.cmd.length).map(d=>{ const a=L.planRows(d).rows.map(r=>r.s.card+'>'+(r.rp?r.rp.name:'')+':'+r.conf+':'+(r.own||r.spare||'')); L.S.planNonce=(L.S.planNonce||0)+1; const b=L.planRows(d).rows.map(r=>r.s.card+'>'+(r.rp?r.rp.name:'')+':'+r.conf+':'+(r.own||r.spare||'')); L.S.planNonce--; L.planRows(d); return {name:d.name, same:JSON.stringify(a)===JSON.stringify(b)}; }); });
  ok(`plan is up to date after ${label}`, r.every(x=>x.same), r.filter(x=>!x.same).map(x=>x.name)); };
await p.evaluate(()=>{ const L=window.__lab; for (const d of L.S.decks) L.planRows(d); });
await p.evaluate(()=>{ const e=document.querySelector('[data-act=go][data-v="settings"]'); if (e) e.click(); }); await p.waitForTimeout(300);
const tog = await p.evaluate(()=>{ const t=document.getElementById('pref-decks-owned'); if (!t) return false; t.click(); return true; }); await p.waitForTimeout(400);
ok('"cards in my decks count as owned" switch found', tog);
if (tog){ await fresh('switching "cards in my decks count as owned"'); await p.evaluate(()=>document.getElementById('pref-decks-owned').click()); await p.waitForTimeout(300); }

// skip a plan row, undo it: the plan comes back exactly as it was
const su = await p.evaluate(async()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.cards.cmd.length && L.planRows(x).rows.some(r=>r.conf==='strong'||r.conf==='good'));
  const snap = () => L.planRows(d).rows.filter(r=>r.conf==='strong'||r.conf==='good').map(r=>r.s.card+'>'+(r.rp?r.rp.name:'')).join(' | ');
  const before = snap(); const row = L.planRows(d).rows.find(r=>r.conf==='strong'||r.conf==='good');
  L.S.view='deck:'+d.id; L.S.tab='sugg'; L.render(); await new Promise(r=>setTimeout(r,200));
  const btn = document.querySelector(`[data-act=dismiss][data-id="${row.s.id}"]`); if (!btn) return {err:'no skip button for '+row.s.card};
  btn.click(); await new Promise(r=>setTimeout(r,200)); const mid = snap();
  for (let i=0;i<3;i++){ btn.click(); }   // rapid repeat clicks on a stale button do nothing more
  const u = document.querySelector('[data-act=undo]'); if (!u) return {err:'no undo'}; u.click(); await new Promise(r=>setTimeout(r,300));
  return {before, mid, after:snap(), card:row.s.card, hist:(d.history||[]).length}; });
ok('skipping a swap takes it out of the plan', su.mid!=null && !su.mid.split(' | ').some(x=>x.startsWith(su.card+'>')), su);
ok('undo after a skip brings the same plan back', su.after===su.before, su);

// changing the target bracket and back gives the same plan
const tb = await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.cards.cmd.length); const snap=()=>L.planRows(d).rows.filter(r=>r.conf==='strong'||r.conf==='good').map(r=>r.s.card+'>'+(r.rp?r.rp.name:'')).join(' | ');
  const g=L.goalBr(d), a=snap(); L.setGoal(d, 2); const mid=snap(); L.setGoal(d, g); return {a, mid, b:snap(), g}; });
ok('target bracket there and back gives the same plan', tb.a===tb.b, tb);

ok('no page errors', !errs.length, errs.slice(0,4));
console.log(fails?`\n${fails} failed`:'\nall passed'); await b.close(); process.exit(fails?1:0); })();
