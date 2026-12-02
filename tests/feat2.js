// Locks, trim to 100, plain-English search, draw odds, compare, new cards, visual decklist.
// node -r ./tests/serve-hook.js tests/feat2.js <folder of saved app data>
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1300,height:1000}, permissions:['clipboard-read','clipboard-write']}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
await p.addInitScript(docs=>{ window.__prompts=[]; const sample=async()=>({text:'ok'}); sample.json=async(pr)=>{ window.__prompts.push(pr); if (/Turn this Magic/.test(pr)) return {types:['instant'], tags:['removal'], text:[], cmcMax:2, explain:'cheap instant removal'}; await new Promise(r=>setTimeout(r,1e7)); };
  window.claude={use:async n=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const txt = sel => p.evaluate(s=>{ const e=document.querySelector(s); return e ? e.innerText.replace(/\s+/g,' ') : ''; }, sel);
const open = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const D = n => p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes(n)); return {total:[...d.cards.cmd,...d.cards.main].reduce((a,c)=>a+c.q,0), keep:(d.likes&&d.likes.keep||[]).map(x=>x.name)}; }, n);

// home
const home = await txt('.deck-grid'); ok('home tiles show the next step', /next/i.test(home), home.slice(0,160));
ok('sidebar shows the real data date', /Card data from Scryfall, Dec/.test(await txt('.store-note')), await txt('.store-note'));
// visual decklist + lock
await open('Ghalta'); await p.waitForTimeout(300); await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(800);
const tiles = await p.evaluate(()=>document.querySelectorAll('.dtile').length); ok('decklist shows card tiles', tiles>=60, `${tiles} tiles`);
const first = await p.evaluate(()=>{ const t=[...document.querySelectorAll('.dgroup')][1].querySelector('.dtile [data-act=lock]'); const n=t.dataset.n; t.click(); return n; }); await p.waitForTimeout(300);
ok('lock button locks the card', (await D('Ghalta')).keep.includes(first), first);
const picks = await p.evaluate(n=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Ghalta')); const c=L.card(n); let hit=0; for (const x of L.greatFits(d).slice(0,40)) if (L.pickReplacement(d, x.c.name)===n) hit++; return hit; }, first);
ok('a locked card is never picked as a cut', picks===0);
await click('[data-act=groupby][data-v="role"]'); await p.waitForTimeout(300); ok('group by job', /ramp/i.test(await p.evaluate(()=>[...document.querySelectorAll('.dgroup .eyebrow')].map(e=>e.innerText).join('|'))));
// compare
await p.selectOption('#cmp-with', {label:'Giada'}); await p.waitForTimeout(300);
const cmp = await p.evaluate(()=>[...document.querySelectorAll('.panel')].find(x=>x.innerText.startsWith('Compare'))?.innerText.replace(/\s+/g,' ')||'');
ok('compare with another deck', /cards in common/.test(cmp) && /Only in Giada/.test(cmp), cmp.slice(0,140));
// trim: push the deck over 100 with five cards, then cut the top picks
await p.evaluate(()=>{ const L=window.__lab; const d=L.S.decks.find(x=>x.name.includes('Ghalta')); for (const n of ['Llanowar Elves','Elvish Mystic','Fyndhorn Elves','Cultivate','Kodama\'s Reach']) d.cards.main.push({name:n,q:1}); });
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(600);
const tr = await txt('.panel.trim'); ok('trim panel lists cuts with reasons', /cut 5/.test(tr) && /decks|target|costing/.test(tr), tr.slice(0,220));
await click('.panel.trim [data-act=trim-all]'); await p.waitForTimeout(400); ok('cut the top N gets back to 100', (await D('Ghalta')).total===100, String((await D('Ghalta')).total));
ok('the locked card was not cut', await p.evaluate(n=>window.__lab.S.decks.find(x=>x.name.includes('Ghalta')).cards.main.some(c=>c.name===n), first));
// smart search
await p.evaluate(()=>document.getElementById('greatfits').scrollIntoView()); await p.fill('#smart-q','cheap instant removal'); await p.evaluate(()=>document.querySelector('#smart-form button[type=submit]').click()); await p.waitForTimeout(1500);
const sr = await p.evaluate(()=>[...document.querySelectorAll('.smartsearch ~ .gflist .fitrow, #greatfits .smartsearch + p + .gflist .fitrow')].map(r=>r.querySelector('.fit-in b').innerText));
ok('plain-English search returns cards', sr.length>=3, sr.slice(0,5).join(', '));
ok('search results are instants', await p.evaluate(names=>names.every(n=>/Instant/.test(window.__lab.card(n).type)), sr));
// odds
await click('[data-act=tab][data-t="play"]'); await p.waitForTimeout(600);
const od = await txt('.panel.odds'); ok('draw odds panel', /What are the chances/.test(od) && /\d+%/.test(od), od.slice(0,160));
await p.selectOption('#odds-cat','land'); await p.selectOption('#odds-k','3'); await p.selectOption('#odds-turn','3'); await p.waitForTimeout(200);
const big = await txt('.oddsbig'); ok('odds respond to the question', /^\d+%/.test(big), big.slice(0,120));
// news
const news = await p.evaluate(()=>{ const L=window.__lab; return L.S.decks.map(d=>d.name+': '+(L.newsFits?L.newsFits(d).map(f=>f.c.name).join(', '):'?')).join(' | '); });
ok('new-card checks run for each deck', !/\?/.test(news), news.slice(0,300));
ok('no page errors', !errs.length, errs.join(' | '));
console.log(out.join('\n')); await b.close(); })();
