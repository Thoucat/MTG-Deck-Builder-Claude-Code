// Saved-data resilience: loads decks whose saved documents are damaged or come from older versions
// (missing fields, nulls, wrong types, half playtest reports, no commander, empty collection, signed out)
// and checks the app always finishes loading, lists every deck, and opens every tab without a page error.
//   node -r ./tests/serve-hook.js tests/oldsave.js [data folder]      (defaults to tests/fixtures)
const {chromium}=require('playwright'); const fs=require('fs');
const dir = process.argv[2] || 'tests/fixtures';
const base={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); base[f.replace('.json','')]=r.data||r; }
const clone = o => JSON.parse(JSON.stringify(o));
const deckIds = Object.keys(base).filter(k=>k.startsWith('deck_'));
const onEach = fn => docs => { for (const k of deckIds) fn(docs[k], k); };
const SCEN = {
  'null lists': onEach(d=>{ for (const k of ['suggestions','chat','history','games','versions','maybeRep','considered','likes','original','analysis']) d[k]=null; }),
  'junk entries': onEach(d=>{ d.suggestions=[null, {}, 7, {add:'Sol Ring'}, {cut:'Island', status:'open'}, ...(d.suggestions||[])]; d.chat=[null, {role:'user'}, {role:'assistant', content:null}]; d.history=[null, {}, 'x']; d.games=[null, {}]; d.versions=[null, {at:1}]; d.considered=[null, {}]; }),
  'junk cards': onEach(d=>{ d.cards={cmd:d.cards.cmd, main:[...d.cards.main.slice(0,90), null, {q:2}, {name:'Sol Ring', q:'1'}, {name:42, q:1}, {name:'Arcane Signet', q:-3}], maybe:null}; }),
  'no cards object': docs=>{ docs[deckIds[0]].cards=null; docs[deckIds[1%deckIds.length]].cards={cmd:'Atraxa', main:{}, maybe:7}; },
  'no commander': onEach(d=>{ d.cards.cmd=[]; }),
  'odd likes': onEach(d=>{ d.likes={keep:null, avoid:[null, {}, 'Sol Ring', {name:'Island'}]}; }),
  'odd analysis': onEach((d,k)=>{ d.analysis = [ {}, {summary:'x', suggestions:'none', rating:null, targets:null, directions:'x'}, {rating:{power:'high'}, strengths:null, weaknesses:7, sig:5} ][deckIds.indexOf(k)%3]; }),
  'old playtest report': onEach(d=>{ if (d.simReport){ for (const k of ['feel','cover','pattern','plan','ex','swaps','mt']) delete d.simReport[k]; } else d.simReport={win:{}, types:{}}; d.pathProj={x:null}; d.declRec=[]; }),
  'odd settings': onEach(d=>{ d.name=null; d.strategy=null; d.goalBr='3'; d.bracket=null; d.budget='2'; d.path={id:1}; d.ruleOff='noTutors'; d.optFor=5; d.powerGoal='x'; d.curveProfile=[]; d.prime=7; d.fitPicks=[]; d.popular=[]; d.recFrom='x'; d.maybeRep=[]; d.autoFirst=true; d.updatedAt='yesterday'; }),
  'odd prefs and collection': docs=>{ docs.prefs={decksOwned:'yes', anaMs:'abc', openMore:null, chatPlan:7}; docs.collection={items:[[null,1], ['Sol Ring','2'], 'bad', ['Command Tower']], baseline:[['x'], null], diff:7, undo:{items:null}, at:'x'}; docs.tags={x:null}; },
  'empty collection': docs=>{ delete docs.collection; docs.prefs=null; },
  'signed out': 'signedout',
};
(async()=>{ const b=await chromium.launch(); const bad=[]; let ok=0;
for (const [name, mut] of Object.entries(SCEN).filter(([n])=>!process.env.ONLY||n===process.env.ONLY)){
  const docs=clone(base); if (typeof mut==='function') mut(docs);
  const who = mut==='signedout' ? 'signedout' : 'owner';
  const p=await b.newPage({viewport:{width:1300,height:900}}); const errs=[];
  p.on('pageerror',e=>errs.push(process.env.STACK?e.stack:e.message));
  await p.addInitScript(([docs, who])=>{
    if (who==='signedout'){   // an older version's browser save, no account
      const decks = Object.entries(docs).filter(([k])=>k.startsWith('deck_')).map(([k,v])=>({id:k.slice(5), ...v}));
      try{ localStorage.setItem('spellbook-deck-lab:v2', JSON.stringify({coll:docs.collection||null, prefs:null, decks:[...decks, null, {id:'zz'}]})); }catch(e){}
      window.claude={use:async()=>null}; return; }
    const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000}); sample.json=async()=>({});
    window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>Object.freeze(JSON.parse(JSON.stringify(v)))}))})}),doc:()=>({set:async(d)=>{JSON.stringify(d);},delete:async()=>{},get:async()=>({exists:false})})}:n==='sample'?sample:null}; }, [docs, who]);
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
  const st = await p.evaluate(()=>({loading:window.__lab.S.loading, err:window.__lab.S.loadErr, n:window.__lab.S.decks.length, nav:document.querySelectorAll('.nav [data-v^="deck:"]').length, stuck:/Loading your decks/.test(document.body.innerText)}));
  const want = deckIds.length + (who==='signedout' ? 1 : 0);   // the signed-out save also holds a bare {id:'zz'} deck, which is kept
  const probs=[];
  if (st.loading || st.stuck) probs.push('stuck on Loading');
  if (st.err) probs.push('load error: '+st.err);
  if (st.n < deckIds.length) probs.push(`only ${st.n} of ${want} decks loaded`);
  if (!probs.length){
    const decks = await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].map(x=>x.dataset.v));
    for (const dv of decks){
      await p.evaluate(v=>document.querySelector(`.nav [data-v="${v}"]`).click(), dv); await p.waitForTimeout(150);
      const tabs = await p.evaluate(()=>[...document.querySelectorAll('[data-act=tab]')].map(x=>x.dataset.t));
      for (const t of [...new Set(tabs)]){ await p.evaluate(t=>{ const e=document.querySelector(`[data-act=tab][data-t="${t}"]`); if (e) e.click(); }, t); await p.waitForTimeout(120);
        if (/Something went wrong/i.test(await p.evaluate(()=>document.querySelector('#view')?.innerText||''))) probs.push(`${dv} ${t}: error panel`); }
    }
    for (const v of ['home','collection','health']) await p.evaluate(v=>{ const e=document.querySelector(`[data-act=go][data-v="${v}"]`); if (e) e.click(); }, v);
    await p.waitForTimeout(300);
  }
  for (const e of [...new Set(errs)]) probs.push('page error: '+e.slice(0,process.env.STACK?900:160));
  if (probs.length){ bad.push(name); console.log('FAIL', name); for (const x of probs.slice(0,8)) console.log('   ', x); } else { ok++; console.log('ok  ', name, `(${st.n} decks)`); }
  await p.close();
}
console.log(`\n${ok}/${ok+bad.length} scenarios load cleanly`); await b.close(); process.exit(bad.length?1:0); })();
