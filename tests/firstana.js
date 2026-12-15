// A new deck is analyzed on its own, once, when it reaches 100 cards that are all recognized (mocked Claude).
// node -r ./tests/serve-hook.js tests/firstana.js [data folder, default tests/fixtures]
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]||'tests/fixtures'; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
const src=Object.values(docs).find(d=>d.cards&&d.name&&d.name.includes('Atraxa'))||Object.values(docs).find(d=>d.cards);
const text=(cards, drop=0, bad=false)=>{ const main=cards.main.slice(0, cards.main.length-drop).map(c=>`${c.q} ${c.name}`); if (bad) main[main.length-1]='1 Totally Made Up Cardname';
  return 'Commander\n'+cards.cmd.map(c=>`${c.q} ${c.name}`).join('\n')+'\n\nDeck\n'+main.join('\n'); };
const SHOT=process.env.SHOTS||require('os').tmpdir()+'/';
const mock=(docs, noClaude)=>{ window.__prompts=[];
  const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async(prompt, opts)=>{ window.__prompts.push(prompt.slice(0,120)); for (let i=1;i<=3;i++){ await new Promise(r=>setTimeout(r,150)); opts&&opts.onText&&opts.onText({text:'x'.repeat(i*1200)}); }
    if (/final quality check/.test(prompt)) return {rows:[], extra:[]};
    if (/cards that would|SHORTLIST|tags?/i.test(prompt) && !/Reply with JSON only, in exactly this shape/.test(prompt)) return {};
    return {archetype:'Mock first', summary:'s', identity:'i', gameplan:'g', rating:{power:6,speed:5,consistency:6,interaction:5,resilience:5,card_advantage:5}, bracket:{estimate:3,reason:'r'}, strengths:['a'], weaknesses:['b'], targets:{}, directions:[{id:'core-x',name:'X',summary:'x'}], recommended:'core-x', mana:{lands:37,note:'n'}, suggestions:[]}; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?(noClaude?null:sample):null}; };
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){
  const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(mock, docs); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
  const ev=(f,a)=>p.evaluate(f,a); const prompts=()=>ev(()=>window.__prompts.length);
  const paste=t=>ev(t=>{ document.querySelector('[data-act=tab][data-t="list"]')?.click(); const ta=document.querySelector('#deck-text'); ta.value=t; document.querySelector('[data-act=list-save]').click(); }, t);
  await p.waitForTimeout(9000);
  ok(`${W}: decks saved before this change (no analysis) are not analyzed on load`, await prompts()===0 && await ev(()=>!Object.keys(window.__lab.S.busy).length));
  await ev(()=>document.querySelector('[data-act=new-deck]').click()); await p.waitForTimeout(500);
  // the new-deck page: pick the commander, create it with nothing else yet, then paste the list in the Decklist tab
  await ev(n=>document.querySelector('#nd-q').value='', null); await p.fill('#nd-q', src.cards.cmd[0].name); await p.waitForTimeout(300);
  await p.click(`#nd-res [data-act=nd-pick][data-n="${src.cards.cmd[0].name}"]`); await p.waitForTimeout(300); await p.click('[data-act=nd-create]'); await p.waitForTimeout(500);
  const id=await ev(()=>window.__lab.S.decks[0].id);
  await paste(text(src.cards,1)); await p.waitForTimeout(6000);
  const note=await ev(()=>{ document.querySelector('[data-act=tab][data-t="status"]')?.click(); return (document.querySelector('#first-note')||{}).textContent; });
  ok(`${W}: 99 cards: nothing runs, the header says it will`, await prompts()===0 && /100 cards/.test(note||''), note);
  await p.screenshot({path:SHOT+`first_wait_${W}.png`});
  await paste(text(src.cards,0,true)); await p.waitForTimeout(6000);
  ok(`${W}: 100 cards with one unrecognized name: nothing runs`, await prompts()===0 && await ev(id=>!window.__lab.S.busy[id], id));
  await paste(text(src.cards)); await p.waitForTimeout(5500);
  const st=await ev(id=>({busy:!!window.__lab.S.busy[id], auto:window.__lab.S.busy[id]&&window.__lab.S.busy[id].auto, flag:window.__lab.S.decks.find(d=>d.id===id).autoFirst, bar:!!document.querySelector("#busy-bar"), note:document.querySelector(".progbox")?.parentElement?.innerText}), id);
  ok(`${W}: 100 recognized cards: the full analysis starts on its own with a progress bar`, st.busy && st.auto && /100 cards/.test(st.note||"") && st.flag==='done', JSON.stringify(st));
  await p.screenshot({path:SHOT+`first_run_${W}.png`});
  try{ await p.waitForFunction(id=>!window.__lab.S.busy[id], id, {timeout:240000}); }catch(e){}
  const done=await ev(id=>{ const d=window.__lab.S.decks.find(x=>x.id===id); return {arch:d.analysis&&d.analysis.archetype, prime:!!d.prime, sim:!!d.simReport, toast:document.querySelector('#toast').innerText, saved:window.__lab.serialDeck(d).autoFirst}; }, id);
  ok(`${W}: it ran the whole Re-analyze pipeline (Claude, plan check, playtest)`, done.arch==='Mock first' && done.prime && done.sim && /100 cards/.test(done.toast) && done.saved==='done', JSON.stringify(done));
  await p.screenshot({path:SHOT+`first_done_${W}.png`});
  const n0=await prompts();
  await paste(text(src.cards,1)); await p.waitForTimeout(1000); await paste(text(src.cards)); await p.waitForTimeout(8000);
  ok(`${W}: dropping to 99 and back to 100 later does not start it again`, await prompts()===n0 && await ev(id=>!window.__lab.S.busy[id], id));
  // Build a deck path: newDeck(text) is what Create runs
  await ev(t=>window.__lab.newDeck(t), text(src.cards)); await p.waitForTimeout(5500);
  ok(`${W}: a built deck with 100 cards starts on its own`, await ev(()=>{ const d=window.__lab.S.decks[0]; return !!window.__lab.S.busy[d.id] && d.autoFirst==='done'; }));
  try{ await p.waitForFunction(()=>!Object.keys(window.__lab.S.busy).length, null, {timeout:240000}); }catch(e){}
  ok(`${W}: no horizontal overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
  ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
  await p.close();
}
// no Claude in this view (e.g. shared outside the organization): nothing runs and no error shows
{ const p=await b.newPage({viewport:{width:390,height:844}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(mock, docs);
  await p.addInitScript(()=>{ const u=window.claude.use; window.claude.use=async n=>n==='sample'?null:u(n); });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
  await p.evaluate(t=>window.__lab.newDeck(t), text(src.cards)); await p.waitForTimeout(7000);
  const r=await p.evaluate(()=>{ const d=window.__lab.S.decks[0]; return {busy:window.__lab.S.busy[d.id]||null, flag:d.autoFirst, err:document.body.innerText.includes('went wrong')}; });
  ok('no Claude: nothing starts, no error, the deck keeps waiting', !r.busy && r.flag==='wait' && !r.err, JSON.stringify(r));
  ok('no Claude: no page errors', !errs.length, errs.join(' | ')); }
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
