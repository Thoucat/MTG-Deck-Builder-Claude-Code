const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
// make Karlov's basics lopsided so the color tool has something to fix
for (const d of Object.values(docs)) if (d.name==='Le Grand Karlo'){ for (const c of d.cards.main){ if (c.name==='Plains') c.q=19; if (c.name==='Swamp') c.q=3; } }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:1300}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
await p.addInitScript(docs=>{ window.__prompts=[]; window.__saved={};
  const sample=async(hist, opts)=>{ const T=n=>opts.tools.find(t=>t.name===n); const fits = await T('best_fits').execute({owned_only:false, limit:5});
    window.__fits = fits; const first = fits.split('\n')[0].split(' | ')[0];
    await T('suggest_changes').execute({suggestions:[{kind:'add', card:first, reason:'Fills the last slot', add_only:true}]});
    return {text:`Add **${first}**.`}; };
  sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async(prompt)=>{ window.__prompts.push(prompt);
    if (prompt.includes('SHORTLIST')) return {picks:[{id:'F2',why:'Best mock pick.'},{id:'F1',why:'Second.'}], skip:[{id:'F3',why:'Popular but weak here.'}]};
    return {archetype:'Mock', summary:'s', identity:'i', gameplan:'g', rating:{power:5,speed:5,consistency:5,interaction:5,resilience:5,card_advantage:5}, bracket:{estimate:2,reason:'r'}, strengths:[], weaknesses:[], targets:{}, directions:[{id:'core-x',name:'X',summary:'x'}], recommended:'core-x', mana:{lands:38,note:'n'}, suggestions:[]}; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path]=d},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const txt = sel => p.evaluate(s=>{ const e=document.querySelector(s); return e ? e.innerText.replace(/\s+/g,' ') : '(none)'; }, sel);
const open = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const total = n => p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); return d.cards.cmd.length+d.cards.main.reduce((a,c)=>a+c.q,0); }, n);

// 1. Plan tab shows impact
await open('Ghalta'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(300);
const pi = await txt('.plan2'); const chips = await p.evaluate(()=>[...document.querySelectorAll('.swap2 .impact')].slice(0,3).map(e=>e.innerText));
ok('plan shows what all swaps do', /Power [\d.]+ → [\d.]+/.test(pi), pi.slice(0,160)); ok('each swap shows its impact', chips.length>0, chips.join(' | '));
const pl = await p.$('.plan2'); await p.screenshot({path:'plan_impact.png'});

// 2. Hearthhull (99): chat recommends an add-only card
await open('Hearthhull'); await p.waitForTimeout(200);
await p.evaluate(()=>{ if (!window.__lab.S.chatOpen) document.querySelector('[data-act=chat-toggle]').click(); }); await p.waitForTimeout(150); await p.fill('#chat-in', 'im missing a card, what should I add?'); await click('#composer button[type=submit]'); await p.waitForTimeout(800);
const fitsTxt = await p.evaluate(()=>window.__fits||''); ok('chat can rank fits', fitsTxt.split('\n').length>=3, fitsTxt.split('\n')[0]);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(300);
const addOnly = await p.evaluate(()=>{ const r=[...document.querySelectorAll('.swap2')].find(x=>x.innerText.includes('fills an open slot')); return r ? r.querySelector('.s-in .s-nm').innerText : null; });
ok('chat add shows as add-only in the plan', !!addOnly, addOnly);
await p.evaluate(()=>{ const r=[...document.querySelectorAll('.swap2')].find(x=>x.innerText.includes('fills an open slot')); r.querySelector('[data-act=apply]').click(); }); await p.waitForTimeout(300);
ok('Add fills the deck to 100', (await total('Hearthhull'))===100, String(await total('Hearthhull')));
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200); ok('undo takes it back out', (await total('Hearthhull'))===99);

// 3. fill-slot panel and great fits Add
await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(300);
ok('next step offers the best card for the open slot', /open slot/i.test(await txt('.dock')), (await txt('.dock')).slice(0,140));
await click('.dock [data-act=apply]'); await p.waitForTimeout(300);
ok('one click fills the slot', (await total('Hearthhull'))===100); await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200);

// 4. Ask Claude for the best 5
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1500);
await p.evaluate(()=>{ const g=document.getElementById('greatfits'); if (g) g.open=true; }); await click('[data-act=gf-claude]'); await p.waitForTimeout(800);
const picks = await txt('.gfpicks'); ok('Claude picks shown with reasons', /Best mock pick/.test(picks) && /skip/i.test(picks), picks.slice(0,160));
const prompt = await p.evaluate(()=>window.__prompts.find(x=>x.includes('SHORTLIST'))||''); ok('fit prompt tells Claude the deck is short', /cards, so the player wants cards to ADD/.test(prompt));
// Plan swap from great fits on a 100-card deck
await open('Giada'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(1500);
const gname = await p.evaluate(()=>{ const r=[...document.querySelectorAll('.gflist .gfrow')].find(x=>x.querySelector('[data-act=gf-plan]')); r.querySelector('[data-act=gf-plan]').click(); return r.querySelector('.gfbody b').innerText; }); await p.waitForTimeout(300);
const tst = await txt('#toast'); ok('Add to plan pairs it with a cut', new RegExp('replacing').test(tst), tst);

// 5. colors: Karlov with 19 Plains / 3 Swamps
await open('Karlo'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="curve"]'); await p.waitForTimeout(300);
const cpanel = await p.evaluate(()=>{ const x=[...document.querySelectorAll('.panel')].find(e=>e.innerText.includes('Color balance')); return x ? x.innerText.replace(/\s+/g,' ') : ''; });
ok('color tool suggests Swamp for Plains', /Swamp/.test(cpanel) && /Plains/.test(cpanel) && /Add to plan/.test(cpanel), cpanel.slice(0,330));
for (const x of await p.$$('.panel')){ if ((await x.innerText()).includes('Color balance')) await x.screenshot({path:'colors_fix.png'}); }
await click('[data-act=go][data-v="health"]'); await p.waitForTimeout(300); ok('health check flags the colors (before fixing)', /Black is short|colors could be more even/.test(await txt('#view'))); await open('Karlo'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="curve"]'); await p.waitForTimeout(300);
await click('[data-act=colorfix-all], [data-act=colorfix]'); await p.waitForTimeout(300);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(300);
const manaRows = await p.evaluate(()=>[...document.querySelectorAll('.swap2')].filter(x=>/Swamp/.test(x.querySelector('.s-in .s-nm')?.innerText||'')).length);
ok('color fixes land in the plan as separate swaps', manaRows>=1, String(manaRows));
await click('[data-act=tab][data-t="status"]'); await p.waitForTimeout(200);
const hl = await p.evaluate(()=>{ window.__lab.S.view='health'; return 1; }); await click('[data-act=go][data-v="health"]'); await p.waitForTimeout(300);
ok('health check flags the colors', /Black is short|colors could be more even/.test(await txt('#view')));

// 6. target change: plan updates, re-analysis queued and runs
await open('Karlo'); await p.waitForTimeout(200); await click('[data-act=target]'); await p.waitForTimeout(100);
const n0 = await p.evaluate(()=>window.__prompts.length);
await p.evaluate(()=>{ const r=document.querySelector('#tg-power'); r.value='5'; r.dispatchEvent(new Event('change',{bubbles:true})); }); await p.waitForTimeout(300);
ok('power goal saved', await p.evaluate(()=>window.__lab.S.decks.find(x=>x.name.includes('Karlo')).powerGoal)===5);
await p.waitForTimeout(6800);
const n1 = await p.evaluate(()=>window.__prompts.length); const lastP = await p.evaluate(()=>window.__prompts[window.__prompts.length-1]||'');
ok('re-analysis ran after the target change', n1>n0 && /POWER GOAL: about 5\/10/.test(lastP), `${n1-n0} call(s)`);
await click('.deck-head [data-act=undo]'); await p.waitForTimeout(200);
console.log(out.join('\n')); console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
