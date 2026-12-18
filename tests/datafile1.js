// Friend mode (fix D, sharing with friends): someone the page is shared with as a Viewer/Commenter, with no Claude, sees what still
// works and that their decks live in this browser; Download my data saves a file (or copies it), Restore from a file puts it back.
// The owner with Claude and account storage sees no banner. node -r ./tests/serve-hook.js tests/datafile1.js [folder of deck JSON]
const {chromium}=require('playwright'); const fs=require('fs'); const path=require('path'); const os=require('os');
const dir=process.argv[2]||path.join(__dirname,'fixtures');
const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
  const errs=[];
  // 1. a friend: Commenter (can't write to the db), no Claude, decks in localStorage
  const ctx = await b.newContext({viewport:{width:1300,height:1000}}); const p = await ctx.newPage(); p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(({docs, mode})=>{
    const decks = Object.entries(docs).filter(([id])=>id.startsWith('deck_')).map(([id,v])=>({id:id.slice(5), ...v}));
    if (!localStorage.getItem('spellbook-deck-lab:v2')) localStorage.setItem('spellbook-deck-lab:v2', JSON.stringify({coll:docs.collection, prefs:{}, decks}));
    window.__saved = null;
    window.claude={use:async(n)=>n==='user'?{id:async()=>'u_friend',isOwner:async()=>false,can:async()=>false}:n==='db'?{collection:()=>({get:async()=>({docs:[]})}),doc:()=>({set:async()=>{},delete:async()=>{}})}
      : n==='downloads' && window.__dl ? {save: async x=>{ window.__saved = x; }} : null}; }, {docs});
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
  const home = await p.evaluate(()=>{ const bn=document.querySelector('.banner.friend'); return {store:window.__lab.S.store, ro:!!window.__lab.S.readOnly, n:window.__lab.S.decks.length, txt: bn?bn.innerText:''}; });
  ok('friend: decks load from this browser', home.store==='local' && home.ro && home.n>=3, JSON.stringify(home).slice(0,200));
  ok('friend: Home says Claude is off and what still works', /Claude isn’t available to you/.test(home.txt) && /Plans, grades, playtests/.test(home.txt), home.txt);
  ok('friend: Home says decks are in this browser only, with a download button', /saved in this browser only/.test(home.txt) && /Download my data/.test(home.txt));
  // no downloads capability: falls back to the clipboard (or a text box)
  await ctx.grantPermissions(['clipboard-read','clipboard-write'], {origin:'http://localhost:8765'});
  await p.evaluate(()=>document.querySelector('.banner.friend [data-act=data-dl]').click()); await p.waitForTimeout(800);
  const clip = await p.evaluate(async()=>{ try{ return await navigator.clipboard.readText(); }catch(e){ return ''; } });
  let cv = null; try{ cv = JSON.parse(clip); }catch(e){}
  const shown = await p.evaluate(()=>!!document.querySelector('.datafile textarea[readonly]'));
  ok('without file saving, the data is copied (or shown to copy)', (cv && cv.app==='ringforge' && cv.decks.length===home.n) || shown, clip.slice(0,80));
  // with the downloads capability: a file is saved
  await p.evaluate(()=>{ window.__dl = true; }); await p.evaluate(()=>{ window.__lab.S.view='settings'; window.__lab.render(); }); await p.waitForTimeout(400);
  await p.evaluate(()=>document.querySelector('.datafile [data-act=data-dl]').click()); await p.waitForTimeout(800);
  const saved = await p.evaluate(()=>window.__saved && {fn:window.__saved.filename, data:window.__saved.data});
  let fv = null; try{ fv = JSON.parse(saved.data); }catch(e){}
  ok('Download my data saves a dated JSON file with every deck and the collection', saved && /^ringforge-backup-\d{4}-\d\d-\d\d\.json$/.test(saved.fn) && fv && fv.decks.length===home.n && fv.coll && fv.coll.items.length>0, saved&&saved.fn);
  ok('Settings says when a copy was last saved', await p.evaluate(()=>/You last saved a copy/.test(document.querySelector('.datafile').innerText)));
  ok('after saving, Home keeps only the Claude note', await p.evaluate(()=>{ window.__lab.S.view='home'; window.__lab.render(); const bn=document.querySelector('.banner.friend'); return !!bn && !/browser only/.test(bn.innerText); }));
  // lose decks, then restore from the file
  const tmp = path.join(os.tmpdir(), 'rf-data.json'); fs.writeFileSync(tmp, saved.data);
  const firstName = await p.evaluate(()=>{ const L=window.__lab; const nm=L.S.decks[0].name; L.S.decks.splice(0, 2); L.S.view='settings'; L.render(); return nm; });
  await p.setInputFiles('#data-file', tmp); await p.waitForTimeout(600);
  const ask = await p.evaluate(()=>(document.querySelector('.datafile .banner')||{}).innerText||'');
  ok('restoring asks before replacing, with both deck counts', new RegExp(`\\(${home.n-2} decks? and your collection\\).*has ${home.n} decks`).test(ask), ask);
  await p.evaluate(()=>document.querySelector('[data-act=data-restore]').click()); await p.waitForTimeout(1200);
  const after = await p.evaluate(()=>{ const L=window.__lab; const raw=JSON.parse(localStorage.getItem('spellbook-deck-lab:v2')||'{}'); return {n:L.S.decks.length, names:L.S.decks.map(d=>d.name), saved:(raw.decks||[]).length, coll:L.S.collection.size}; });
  ok('Replace brings every deck back and saves them in this browser', after.n===home.n && after.saved===home.n && after.names.includes(firstName) && after.coll>0, JSON.stringify(after).slice(0,200));
  // a wrong file
  fs.writeFileSync(tmp, '{"hello":1}'); await p.evaluate(()=>{ window.__lab.S.view='settings'; window.__lab.render(); });
  await p.setInputFiles('#data-file', tmp); await p.waitForTimeout(500);
  ok('a file that isn’t a data file is refused, nothing changes', await p.evaluate(n=>/isn’t a Ringforge data file/.test(document.querySelector('.datafile').innerText) && !document.querySelector('[data-act=data-restore]') && window.__lab.S.decks.length===n, home.n));
  // paste works too
  await p.evaluate(()=>document.querySelector('[data-act=data-restore-no]').click()); await p.evaluate(()=>document.querySelector('[data-act=data-paste-open]').click()); await p.waitForTimeout(200);
  await p.fill('#data-paste', saved.data); await p.evaluate(()=>document.querySelector('[data-act=data-paste]').click()); await p.waitForTimeout(300);
  ok('pasting the file’s text asks to restore too', await p.evaluate(()=>!!document.querySelector('[data-act=data-restore]')));
  // Got it / Later hide the banner
  await p.evaluate(()=>{ window.__lab.S.view='home'; window.__lab.render(); document.querySelector('.banner.friend [data-act=friend-ok]').click(); }); await p.waitForTimeout(300);
  ok('Got it hides the banner', await p.evaluate(()=>!document.querySelector('.banner.friend')));
  await ctx.close();
  // 2. the owner: Claude and account storage, no banner
  const q = await b.newPage({viewport:{width:1300,height:1000}}); q.on('pageerror',e=>errs.push(e.message));
  await q.addInitScript(docs=>{ const s = async()=>({text:'{}'}); s.limits = async()=>({maxPromptBytes:150000}); s.json = async()=>({});
    window.claude={use:async(n)=>n==='user'?{id:async()=>'u_owner',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?s:null}; }, docs);
  await q.goto('http://localhost:8765/index.html'); await q.waitForTimeout(4000);
  ok('owner with Claude and account storage: no friend banner', await q.evaluate(()=>window.__lab.S.store==='db' && !document.querySelector('.banner.friend')));
  ok('owner: Settings still offers Download my data', await q.evaluate(()=>{ window.__lab.S.view='settings'; window.__lab.render(); return !!document.querySelector('.datafile [data-act=data-dl]'); }));
  // phone width: banner fits
  await q.setViewportSize({width:390, height:800}); await q.waitForTimeout(300);
  ok('phone: Settings has no sideways scroll', await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0);
})();
