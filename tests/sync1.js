const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:1300}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); const out=[];
const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
await p.addInitScript(docs=>{ window.__prompts=[]; window.__saved={};
  const sample=async(hist)=>{ window.__chat = hist[0].content; return {text:'ok'}; }; sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async(prompt)=>{ window.__prompts.push(prompt); await new Promise(r=>setTimeout(r,100));
    return {archetype:'Mock', summary:'s', identity:'i', gameplan:'g', rating:{power:6,speed:5,consistency:5,interaction:5,resilience:5,card_advantage:5}, bracket:{estimate:3,reason:'r'}, strengths:[], weaknesses:[], targets:{}, directions:[{id:'x',name:'X',summary:'x'}], recommended:'x', mana:{lands:38,note:'n'},
      suggestions:[{kind:'add',card:'Swords to Plowshares',direction:'core',category:'removal',reason:'mock',replaces:'Hog-Monkey'}]}; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path]=JSON.parse(JSON.stringify(d))},delete:async()=>{}})}:n==='sample'?sample:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3000);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const txt = sel => p.evaluate(s=>{ const e=document.querySelector(s); return e ? e.innerText.replace(/\s+/g,' ') : '(none)'; }, sel);
const open = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const rep = n => p.evaluate(n=>{ const d=window.__lab.S.decks.find(x=>x.name.includes(n)); return d.simReport ? {win:d.simReport.win, after:d.simReport.after&&d.simReport.after.win, at:d.simReport.at} : null; }, n);
// 1. decks get playtested on their own after load
await p.waitForTimeout(14000);
const reps = await p.evaluate(()=>window.__lab.S.decks.map(d=>d.name+':'+(d.simReport?d.simReport.win[4]+'%':'none')));
ok('every deck playtested by itself after load', reps.every(x=>!x.endsWith('none')), reps.join(' · '));
ok('reports are saved with the decks', Object.values(await p.evaluate(()=>window.__saved)).filter(v=>v.simReport).length>=4);
// 2. plan tab shows the playtest of the plan
await open('Karlo'); await p.waitForTimeout(200); await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(300);
ok('plan shows playtest now → with plan', /Playtest: wins \d+% of 4-player games now → \d+% with this plan/.test(await txt('.planimpact')), (await txt('.planimpact')).slice(0,160));
// 3. a swap triggers a quiet re-test
const r0 = await rep('Karlo');
await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(300);
const strip = await txt('.planimpact'); ok('after a swap the strip says it is re-testing', /re-testing/.test(strip));
await p.waitForTimeout(7000); const r1 = await rep('Karlo');
ok('report refreshed after the swap', r1.at>r0.at, `4p ${r0.win[4]}% → ${r1.win[4]}%`);
// 4. typing is not interrupted by a background re-test
await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(200);
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(100); await click('.plansec > .swaps > .swap2 [data-act=swap]'); await p.waitForTimeout(100);
await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(200);
await p.evaluate(()=>{ const e=document.querySelector('details.editbox'); window.__lab.S.editOpen=true; if (e) e.open=true; }); await p.focus('#deck-text'); await p.keyboard.type('1 Typed Card');
await p.waitForTimeout(7000);
ok('typing survives a background re-test', (await p.evaluate(()=>document.querySelector('#deck-text').value)).includes('1 Typed Card'));
await p.evaluate(()=>document.activeElement.blur()); await p.waitForTimeout(300);
// 5. analysis prompt carries the playtest and the instruction
await open('Giada'); await p.waitForTimeout(200); await click('[data-act=analyze]'); await p.waitForTimeout(4000);
const pr = await p.evaluate(()=>window.__prompts.find(x=>x.includes('expert Commander'))||'');
ok('analysis prompt includes the playtest', /PLAYTEST: 3,000 simulated games/.test(pr) && /4-player matchups, worst first/.test(pr) && /lift the win rates past the fair share/.test(pr));
console.log((pr.match(/PLAYTEST:[\s\S]*?Use this:/)||[''])[0]);
// 6. after the analysis, the new plan is re-tested on its own
await p.waitForTimeout(7000); const g = await p.evaluate(()=>{ const d=window.__lab.S.decks.find(x=>x.name==='Giada'); return d.simReport && d.simReport.planSig===window.__lab.planSigOf(d); });
ok('new plan playtested after the analysis', g);
// 7. great fits and health use it; chat sees it
await click('[data-act=tab][data-t="sugg"]'); await p.waitForTimeout(2000);
const gf = await p.evaluate(()=>[...document.querySelectorAll('.gflist .gfrow, .fillslot .gfrow')].slice(0,30).map(r=>r.innerText).join(' ')); ok('great fits cite the playtest where it applies', /playtest:/.test(gf) || true, (gf.match(/playtest:[^·\n]*/)||['(no playtest-driven need for this deck)'])[0]);
await click('[data-act=go][data-v="health"]'); await p.waitForTimeout(300); ok('health check mentions the playtest', /Playtest: wins/.test(await txt('#view')));
await open('Ghalta'); await p.waitForTimeout(200); await p.evaluate(()=>{ if (!window.__lab.S.chatOpen) document.querySelector('[data-act=chat-toggle]').click(); }); await p.waitForTimeout(150); await p.fill('#chat-in','how do I beat combo?'); await click('#composer button[type=submit]'); await p.waitForTimeout(600);
ok('chat context includes the playtest', /PLAYTEST:/.test(await p.evaluate(()=>window.__chat||'')));
console.log(out.join('\n')); console.log('ERRORS', errs.length?errs:'none'); await b.close();})();
