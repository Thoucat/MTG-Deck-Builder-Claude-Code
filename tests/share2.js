// Share Build codes (list + commander + grades, compressed) and the pod playtest with 2-4 real decks.
// node -r ./tests/serve-hook.js tests/share2.js tests/intent [shots dir]   (needs the Locust God and Ashling decks)
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2], shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
  const ctx=await b.newContext({viewport:{width:1300,height:900}}); await ctx.grantPermissions(['clipboard-read','clipboard-write']); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const id = await p.evaluate(async()=>{ const L=window.__lab; await L.loadTexts(); await L.loadEdh(); const d=L.S.decks.find(x=>x.cards.cmd.some(c=>c.name==='The Locust God')); await L.edhReady(d); return d.id; });
  await p.evaluate(id=>{ [...document.querySelectorAll('[data-v^="deck:"]')].find(x=>x.dataset.v==='deck:'+id).click(); }, id);
  for (let k=0;k<90;k++){ await p.waitForTimeout(1000); if (await p.evaluate(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return !!(d.simReport && d.simReport.px && d.simReport.types); }, id)) break; }
  const r = await p.evaluate(async id=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.id===id); const code = await L.shareCode(d); const x = await L.readShareCode('hey, try my deck:\n'+code+'\nthanks');
    const same = JSON.stringify(x.cards.main.map(c=>[c.name,c.q])) === JSON.stringify(d.cards.main.map(c=>[c.name,c.q])) && x.cards.cmd[0].name===d.cards.cmd[0].name;
    let bad = ''; try { await L.readShareCode('RF1.' + code.slice(4, 40).split('').reverse().join('') + 'AAAAAAAAAAAAAAAAAAAA'); } catch(e){ bad = e.message || String(e); }
    let none = ''; try { await L.readShareCode('nothing here'); } catch(e){ none = e.message; }
    return {len:code.length, same, g:x.g, arch:x.arch, arch0:L.deckArch(d), bad, none, code}; }, id);
  ok('code: round trip keeps the list and commander', r.same, `${r.len} characters`);
  ok('code: compact (under 2,500 characters for 100 cards)', r.len < 2500, String(r.len));
  ok('code: carries power, play experience, win rates and per-archetype results', r.g.p>0 && r.g.x>0 && r.g.w && r.g.t && Object.keys(r.g.t).length>=15, JSON.stringify({p:r.g.p, x:r.g.x, w:r.g.w, t:r.g.t&&Object.keys(r.g.t).length}));
  ok('code: a broken or missing code gives a plain error', /damaged/.test(r.bad) && /No share code/.test(r.none), `${r.bad} / ${r.none}`);
  // Settings: make a code
  await p.evaluate(()=>{ [...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='settings').click(); }); await p.waitForTimeout(600);
  await p.click('[data-act="share-make"]'); await p.waitForTimeout(800);
  const txt = await p.$eval('.sharecode', x=>x.value).catch(()=>''); ok('settings: Make a share code shows the block with the code', /RF1\./.test(txt) && /Power /.test(txt), txt.split('\n')[0]);
  if (shots){ fs.mkdirSync(shots,{recursive:true}); const el=await p.$('.sharebox'); if (el) await el.screenshot({path:shots+'/share-code.png'}); }
  // New deck: open the shared build
  const n0 = await p.evaluate(()=>window.__lab.S.decks.length);
  await p.evaluate(()=>{ window.__lab.S.view='new'; window.__lab.S.nd={text:''}; }); await p.evaluate(()=>document.querySelector('[data-act="go"]') && 0); await p.evaluate(()=>{ const L=window.__lab; L.S.view='new'; });
  await p.evaluate(()=>{ const b=document.createElement('button'); b.dataset.act='go'; b.dataset.v='new'; document.body.appendChild(b); b.click(); b.remove(); }); await p.waitForTimeout(600);
  await p.fill('#share-in', txt); await p.click('[data-act="share-read"]'); await p.waitForTimeout(800);
  const pv = await p.$eval('.sharepv', x=>x.textContent).catch(()=>''); ok('new deck: the code previews with the friend’s grades', /Power/.test(pv) && /The Locust God/.test(pv), pv.slice(0,120));
  if (shots){ const el=await p.$('.shareimp'); if (el) await el.screenshot({path:shots+'/share-open.png'}); }
  await p.click('[data-act="share-open"]'); await p.waitForTimeout(1000);
  const nd = await p.evaluate(id=>{ const L=window.__lab; const d=L.S.decks[0]; const o=L.S.decks.find(x=>x.id===id); return {n:L.S.decks.length, name:d.name, cards:d.cards.main.length, same:d.cards.main.length===o.cards.main.length, from:!!d.sharedFrom, view:L.S.view}; }, id);
  ok('new deck: Add to my decks creates the deck', nd.n===n0+1 && nd.same && nd.from && nd.view.startsWith('deck:'), JSON.stringify(nd));
  // the pod: Locust + Ashling (mine) + the shared copy as a code
  await p.evaluate(id=>{ const b=document.createElement('button'); b.dataset.act='go'; b.dataset.v='deck:'+id; document.body.appendChild(b); b.click(); b.remove(); }, id); await p.waitForTimeout(600);
  await p.evaluate(()=>{ [...document.querySelectorAll('[data-act="tab"]')].find(x=>x.dataset.t==='play').click(); }); await p.waitForTimeout(1500);
  ok('playtest: Your pod panel shows', await p.$('.podpanel')!==null);
  const ash = await p.evaluate(()=>{ const s=document.querySelector('#pod-mine'); const o=[...s.options].find(x=>/ashling/i.test(x.textContent)) || s.options[1]; s.value=o.value; return o.textContent; });
  await p.click('[data-act="pod-add-mine"]'); await p.waitForTimeout(400);
  await p.fill('#pod-code', r.code); await p.click('[data-act="pod-add-code"]'); await p.waitForTimeout(800);
  const seats = await p.$$eval('.podseats .pill', xs=>xs.length); ok('pod: your deck, one of your others and a shared code', seats===3, `${seats} seats, added ${ash}`);
  await p.click('[data-act="pod-run"]');
  for (let k=0;k<120;k++){ await p.waitForTimeout(1000); if (await p.evaluate(id=>{ const P=window.__lab.podDecks(window.__lab.S.decks.find(x=>x.id===id)); return !!(P.res || P.err); }, id)) break; }
  const res = await p.evaluate(id=>{ const P=window.__lab.podDecks(window.__lab.S.decks.find(x=>x.id===id)); return {err:P.err, res:P.res}; }, id);
  const tot = res.res ? res.res.seats.reduce((a,s)=>a+s.share,0) : 0;
  ok('pod: every deck gets an expected share of wins, adding up to 100%', res.res && res.res.seats.length===3 && tot>=98 && tot<=102, res.err || JSON.stringify(res.res.seats.map(s=>[s.name, s.arch, s.share])));
  ok('pod: matchup table shows', await p.$('.podres table')!==null);
  if (shots){ const el=await p.$('.podpanel'); if (el) await el.screenshot({path:shots+'/pod.png'}); }
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); console.log(`${out.filter(x=>x.startsWith('PASS')).length}/${out.length} passed`); await b.close(); })();
