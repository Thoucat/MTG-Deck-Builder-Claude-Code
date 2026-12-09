// Target bracket per deck: Settings picks it, the plan swaps out what breaks it and adds nothing that does,
// Claude's prompts carry the rules, the playtest table follows it, and undo / saving / old decks all work.
// node -r ./tests/serve-hook.js tests/bracket1.js [data folder, default tests/fixtures] [screenshot dir]   (DECK=Tymna by default: it holds 2 Game Changers)
const {chromium}=require('playwright'); const fs=require('fs'); const dir=process.argv[2]||__dirname+'/fixtures'; const shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const DECK=process.env.DECK||'Tymna';
(async()=>{const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,400)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){ const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async n=>n==='user'?{id:async()=>'u',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4500);
const ev=(f,a)=>p.evaluate(f,a); const click=s=>ev(s=>{const e=document.querySelector(s); if(e) e.click(); return !!e;},s);
const base=await ev(async n=>{ const L=window.__lab; await L.loadTexts(); const d=L.S.decks.find(x=>x.name.includes(n)); await L.edhReady(d); document.querySelector(`[data-act=go][data-v="deck:${d.id}"]`).click();
  const st=L.deckStatus(d); return {goal:L.goalBr(d), gc:st.gc, pg:L.powerGoal(d), ctx:/no bracket limit/.test(L.deckContext(d)), gcAdds:L.planRows(d).rows.filter(r=>r.conf!=='call' && L.card(r.s.card)?.flags.includes('G')).length}; }, DECK);
ok(`${W}: an old deck has no target and plans as before`, base.goal===0 && base.pg===7.5 && base.ctx, JSON.stringify(base));
await click('[data-act=tab][data-t="settings"]'); await p.waitForTimeout(300);
ok(`${W}: Settings offers No limit and brackets 1-5`, await ev(()=>{ const s=document.querySelector('#st-bracket'); return s && s.options.length===6 && s.value==='0'; }));
await ev(()=>{ const s=document.querySelector('#st-bracket'); s.value='2'; s.dispatchEvent(new Event('change',{bubbles:true})); }); await p.waitForTimeout(600);
const s2=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); const pr=L.planRows(d); const live=pr.rows.filter(r=>r.conf!=='call');
  const ser=L.serialDeck(d);
  return {goal:L.goalBr(d), ser:ser.goalBr, pg:L.powerGoal(d), forced:pr.rows.filter(r=>r.forced).map(r=>[r.s.card, r.rp.name, r.cutWhy]), gcAdds:live.filter(r=>L.card(r.s.card)?.flags.includes('G')).map(r=>r.s.card),
    after:L.cardsAfterPlan(d).filter(c=>L.card(c.name)?.flags.includes('G')).map(c=>c.name), ctx:L.deckContext(d), pill:document.querySelector('.deck-head')?.innerText||'', note:document.querySelector('#st-bracket')?.parentElement.innerText||'',
    hist:(d.history||[]).slice(-1)[0]?.label}; }, DECK);
ok(`${W}: choosing bracket 2 saves it with the deck`, s2.goal===2 && s2.ser===2, JSON.stringify([s2.goal,s2.ser]));
ok(`${W}: Settings explains what bracket 2 allows`, /no Game Changers/.test(s2.note) && /bracket 2 table/.test(s2.note), s2.note);
ok(`${W}: every Game Changer in the deck gets swapped out, with the reason`, base.gc.length>0 && s2.forced.length===base.gc.length && s2.forced.every(f=>base.gc.includes(f[1]) && /Over your bracket 2 target: Game Changer/.test(f[2])), JSON.stringify(s2.forced));
ok(`${W}: the plan adds no Game Changer, and none are left after it`, !s2.gcAdds.length && !s2.after.length, JSON.stringify([s2.gcAdds, s2.after]));
ok(`${W}: Claude is told the target and its rules`, /BRACKET 2 \(Core\)/.test(s2.ctx) && /no Game Changers/.test(s2.ctx) && !/no bracket limit/.test(s2.ctx));
ok(`${W}: the playtest seats it at a bracket 2 table`, s2.pg===5.5, s2.pg);
ok(`${W}: the header shows the target, warning while the deck is above it`, /Bracket ~3 · target 2/.test(s2.pill) && await ev(()=>!!document.querySelector('.deck-head .pill.warn')), s2.pill.slice(0,200));
ok(`${W}: the change is one undo step`, s2.hist==='Target bracket 2', s2.hist);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1200);
const ui=await ev(()=>({strip:document.querySelector('.goalstrip')?.innerText||'', eyebrow:document.querySelector('.plan2 .eyebrow')?.innerText||'', cutWhy:[...document.querySelectorAll('.swap2')].map(x=>x.innerText).filter(t=>/Over your bracket 2 target/.test(t)).length}));
ok(`${W}: the Plan tab shows the target, Game Changers count and the swaps that fix it`, /Target bracket 2 · Core/.test(ui.strip) && /Game Changers 2 → 0 of 0/.test(ui.strip) && /take out what breaks the target/.test(ui.strip) && /bracket 2/i.test(ui.eyebrow), JSON.stringify(ui));
ok(`${W}: the forced swaps show on the plan with their reason`, ui.cutWhy>=1, ui.cutWhy);
if (shots) await p.screenshot({path:`${shots}/bracket-plan-${W}.png`, fullPage:false});
// bracket 3: up to three Game Changers; a Claude idea that would make a fourth is set aside with the reason
const s3=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); L.setGoal(d,3);
  L.applyAnalysis(d, {archetype:'x', summary:'s', rating:{power:7}, suggestions:[{kind:'add',card:'Rhystic Study',direction:'core',reason:'draw'},{kind:'add',card:'Smothering Tithe',direction:'core',reason:'mana'},{kind:'add',card:'Cyclonic Rift',direction:'core',reason:'reset'}]});
  const pr=L.planRows(d); const after=L.cardsAfterPlan(d).filter(c=>L.card(c.name)?.flags.includes('G')).length;
  return {after, forced:pr.rows.filter(r=>r.forced).length, calls:pr.rows.filter(r=>r.overGoal).map(r=>r.s.card+': '+r.note), ctx:/BRACKET 3/.test(L.deckContext(d))}; }, DECK);
ok(`${W}: at bracket 3 the deck keeps at most 3 Game Changers and nothing is forced out`, s3.after<=3 && s3.forced===0, JSON.stringify(s3));
ok(`${W}: Claude ideas past the 3 Game Changers are set aside with the reason`, s3.calls.length>=1 && s3.calls.every(c=>/Not for this deck’s bracket 3 target: a 4th Game Changer/.test(c)), JSON.stringify(s3.calls));
// combos: bracket 2 never completes a two-card infinite combo
const cb=await ev(()=>{ const L=window.__lab; const res=[]; for (const d of L.S.decks){ const near=L.comboStatus(d).near.filter(c=>c.infinite); if (!near.length) continue; const g0=L.goalBr(d); L.setGoal(d,2);
  const adds=L.planRows(d).rows.filter(r=>r.conf!=='call').map(r=>r.s.card); res.push({d:d.name, hit:near.filter(c=>adds.includes(c.add.name)).map(c=>c.add.name)}); L.setGoal(d,g0); } return res; });
ok(`${W}: at bracket 2 no plan completes a two-card infinite combo`, cb.length && cb.every(x=>!x.hit.length), JSON.stringify(cb));
// back to no limit, undo, and an old saved deck
const s0=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); L.setGoal(d,0); const gcAdds=L.planRows(d).rows.filter(r=>r.conf!=='call' && L.card(r.s.card)?.flags.includes('G')).length;
  const old=L.fixDeck({name:'old', cards:{cmd:[],main:[]}, bracket:3}); return {goal:L.goalBr(d), pg:L.powerGoal(d), gcAdds, old:L.goalBr(old), oldSer:L.serialDeck(old).goalBr}; }, DECK);
ok(`${W}: No limit brings the built-to-win plan back`, s0.goal===0 && s0.pg===7.5 && s0.gcAdds===base.gcAdds, JSON.stringify(s0));
ok(`${W}: a deck saved by an older version loads with no target (bracket 3 setting ignored)`, s0.old===0 && s0.oldSer===0);
const un=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); d.history=[]; L.setGoal(d,0); const sn=null; return true; }, DECK);
await click('[data-act=tab][data-t="settings"]'); await p.waitForTimeout(300);
await ev(()=>{ const s=document.querySelector('#st-bracket'); s.value='1'; s.dispatchEvent(new Event('change',{bubbles:true})); }); await p.waitForTimeout(400);
const u=await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); const a=L.goalBr(d); L.undoLast(d); return [a, L.goalBr(d)]; }, DECK);
ok(`${W}: undo puts the old target back`, u[0]===1 && u[1]===0, JSON.stringify(u));
if (shots){ await ev(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); L.setGoal(d,2); }, DECK); await click('[data-act=tab][data-t="status"]'); await click('[data-act=tab][data-t="settings"]'); await p.waitForTimeout(400); await p.screenshot({path:`${shots}/bracket-settings-${W}.png`}); }
ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
await p.close(); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
