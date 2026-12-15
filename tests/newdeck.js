// New deck flow: pick the commander first (search), then paste the other 99; plus the analysis time estimate.
// node -r ./tests/serve-hook.js tests/newdeck.js [data folder, default tests/fixtures] [screenshot dir]
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]||'tests/fixtures'; const SHOT=process.argv[3]||''; const docs={};
for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
docs.prefs = {...(docs.prefs||{}), anaMs: 4906755};   // a learned average polluted by a run left in a background tab (82 min)
const LIST = ['The Locust God','Ancient Silver Dragon','Consecrated Sphinx','Etali, Primal Storm','Hullbreaker Horror','Niv-Mizzet, Parun','Tidespout Tyrant','Utvara Hellkite','Abrade','Arcane Denial','Brainstorm','Chaos Warp','Consider','Counterspell','Cyclonic Rift','Dig Through Time','Fact or Fiction','Frantic Search','Izzet Charm','Negate','Opt','Pongify','Prismari Command','Rapid Hybridization','Reality Shift','Reweave','Thrill of Possibility','Valakut Awakening','Blasphemous Act','Chart a Course','Dragon Fodder','Expressive Iteration','Faithless Looting','Gitaxian Probe','Hordeling Outburst',"Krenko's Command",'Mass Polymorph','Polymorph','Ponder','Preordain','Serum Visions','Transmogrify','Vandalblast','Windfall','Arcane Signet','Fellwar Stone','Izzet Signet','Lightning Greaves','Midnight Clock','Mind Stone','Proteus Staff','Skullclamp','Sol Ring','Swiftfoot Boots','Talisman of Creativity','Bident of Thassa','Coastal Piracy','Impact Tremors','Metallurgic Summonings','Reconnaissance Mission','Rhystic Study','Shark Typhoon','Command Tower','Desolate Lighthouse','Exotic Orchard','Fabled Passage','Fiery Islet','Frostboil Snarl','Izzet Boilerworks','Myriad Landscape','Mystic Sanctuary','Reliquary Tower','Scalding Tarn','Shivan Reef','Steam Vents','Stormcarved Coast','Sulfur Falls','Temple of Epiphany','Training Center'];
const basics = n => [`${n} Island`, `${99-(LIST.length-1)-n} Mountain`];
const list99 = (withCmd) => [...(withCmd?['1 The Locust God']:[]), ...LIST.slice(1).map(n=>'1 '+n), ...basics(11)].join('\n');
const mock=(docs)=>{ window.__prompts=[];
  const sample=async()=>({text:'ok'}); sample.limits=async()=>({maxPromptBytes:150000});
  sample.json=async(prompt, opts)=>{ window.__prompts.push(prompt.slice(0,80)); for (let i=1;i<=4;i++){ await new Promise(r=>setTimeout(r,400)); opts&&opts.onText&&opts.onText({text:'x'.repeat(i*1500)}); }
    if (/final quality check/.test(prompt)) return {rows:[], extra:[]};
    if (!/Reply with JSON only, in exactly this shape/.test(prompt)) return {};
    return {archetype:'Mock', summary:'s', identity:'i', gameplan:'g', rating:{power:6,speed:5,consistency:6,interaction:5,resilience:5,card_advantage:5}, bracket:{estimate:3,reason:'r'}, strengths:['a'], weaknesses:['b'], targets:{}, directions:[{id:'core-x',name:'X',summary:'x'}], recommended:'core-x', mana:{lands:36,note:'n'}, suggestions:[]}; };
  window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:n==='sample'?sample:null}; };
(async()=>{ const b=await chromium.launch(); const out=[]; const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+String(x).slice(0,300)+')':''}`);
for (const [W,H] of [[1300,950],[390,844]]){
  const p=await b.newPage({viewport:{width:W,height:H}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(mock, docs); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(4000);
  const ev=(f,a)=>p.evaluate(f,a); const n0=await ev(()=>window.__lab.S.decks.length);
  ok(`${W}: a learned analysis time over 10 minutes is dropped on load`, await ev(()=>window.__lab.S.prefs.anaMs==null));
  await p.click('#view [data-act=new-deck], .rail [data-act=new-deck]'); await p.waitForTimeout(400);
  ok(`${W}: + New deck opens the commander search, focused`, await ev(()=>window.__lab.S.view==='new' && document.activeElement && document.activeElement.id==='nd-q'));
  await p.keyboard.type('locust god'); await p.waitForTimeout(300);
  const res = await ev(()=>[...document.querySelectorAll('#nd-res .ndopt')].map(x=>x.dataset.n));
  ok(`${W}: typing finds The Locust God first`, res[0]==='The Locust God', res.join(', '));
  ok(`${W}: typing doesn't redraw the page (the box keeps focus)`, await ev(()=>document.activeElement.id==='nd-q'));
  await ev(()=>window.__lab.S.prefs.anaMs==null);
  if (SHOT) await p.screenshot({path:`${SHOT}/search_${W}.png`});
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  ok(`${W}: Enter picks it and moves on to the 99`, await ev(()=>window.__lab.S.nd.cmd==='The Locust God' && document.activeElement.id==='nd-text' && !!document.querySelector('.ndpicked')));
  await p.fill('#nd-text', list99(true)); await p.waitForTimeout(600);
  const chk = await ev(()=>document.querySelector('#nd-check').innerText);
  ok(`${W}: the check counts 99 of 99 and leaves the commander out of the count`, /99 of 99/.test(chk) && /is your commander/.test(chk), chk);
  if (SHOT) await p.screenshot({path:`${SHOT}/paste_${W}.png`, fullPage:true});
  await p.click('[data-act=nd-create]'); await p.waitForTimeout(1500);
  const d = await ev(()=>{ const d=window.__lab.S.decks[0]; return {name:d.name, cmd:d.cards.cmd.map(c=>c.name), n:d.cards.main.reduce((a,c)=>a+c.q,0), tab:window.__lab.S.tab, view:window.__lab.S.view}; });
  ok(`${W}: Create makes the deck with its commander and 99 cards`, d.cmd.join()==='The Locust God' && d.n===99 && d.name==='The Locust God' && d.view.startsWith('deck:'), JSON.stringify(d));
  await p.waitForTimeout(6000);
  const bz = await ev(()=>{ const d=window.__lab.S.decks[0]; const b=window.__lab.S.busy[d.id]; return b ? {left:b.left, eta:(document.querySelector('#busy-eta')||{}).textContent} : null; });
  ok(`${W}: the first analysis starts on its own and estimates minutes, not half an hour`, bz && bz.left < 6*60000, JSON.stringify(bz));
  if (SHOT) await p.screenshot({path:`${SHOT}/analysis_${W}.png`});
  try{ await p.waitForFunction(()=>!Object.keys(window.__lab.S.busy).length, null, {timeout:240000}); }catch(e){}
  ok(`${W}: the run learns a sane time`, await ev(()=>{ const v=window.__lab.S.prefs.anaMs; return v>0 && v<=600000; }), await ev(()=>window.__lab.S.prefs.anaMs));
  // a full Moxfield export: the commander is found from *CMDR*, nothing to pick
  await p.click('.rail [data-act=new-deck]'); await p.waitForTimeout(300);
  await p.fill('#nd-text', '1 The Locust God (HOU) 139 *CMDR*\n'+list99(false)); await p.waitForTimeout(700);
  ok(`${W}: pasting an export that marks the commander picks it`, await ev(()=>window.__lab.S.nd.cmd==='The Locust God' && /99 of 99/.test(document.querySelector('#nd-check').innerText)));
  // no marker, commander pasted first in the list (what happened with the real deck)
  await p.click('[data-act=nd-change]'); await ev(()=>{ window.__lab.S.nd.text=''; }); await p.fill('#nd-text', ''); await p.waitForTimeout(300);
  await p.fill('#nd-text', list99(true)); await p.waitForTimeout(700);
  ok(`${W}: a plain list that starts with the commander picks it`, await ev(()=>window.__lab.S.nd.cmd==='The Locust God'));
  await p.click('[data-act=go][data-v=home]'); await p.waitForTimeout(300);
  // an old deck with no commander: the Decklist tab asks for one, suggesting cards from the list
  await ev(t=>{ const L=window.__lab; L.newDeck(t); const d=L.S.decks[0]; d.cards.main.unshift(...d.cards.cmd); d.cards.cmd=[]; d.name='New deck'; L.S.tab='list'; }, list99(true).replace(/^1 The Locust God\n/,'Deck\n1 The Locust God\n'));
  await ev(()=>window.__lab.render ? window.__lab.render() : null); await p.click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(500);
  const cand = await ev(()=>[...document.querySelectorAll('[data-act=set-cmd]')].map(x=>x.dataset.n));
  ok(`${W}: a deck with no commander offers the commander from its own list`, cand[0]==='The Locust God', cand.join(', '));
  if (SHOT) await p.screenshot({path:`${SHOT}/nocmd_${W}.png`});
  await p.click('[data-act=set-cmd][data-n="The Locust God"]'); await p.waitForTimeout(500);
  ok(`${W}: one click makes it the commander`, await ev(()=>{ const d=window.__lab.S.decks[0]; return d.cards.cmd[0]&&d.cards.cmd[0].name==='The Locust God' && !d.cards.main.some(c=>c.name==='The Locust God') && d.name==='The Locust God'; }));
  try{ await p.waitForFunction(()=>!Object.keys(window.__lab.S.busy).length, null, {timeout:240000}); }catch(e){}
  ok(`${W}: no horizontal overflow`, !(await ev(()=>document.documentElement.scrollWidth>innerWidth+1)));
  ok(`${W}: no page errors`, !errs.length, errs.join(' | '));
  await p.close();
}
console.log(out.join('\n')); await b.close(); process.exit(out.some(l=>l.startsWith('FAIL'))?1:0); })();
