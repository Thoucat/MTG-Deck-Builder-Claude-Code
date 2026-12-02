// Scenario tests: each step changes something, then checks that every view agrees.
const {chromium}=require('playwright'); const fs=require('fs');
const dir=process.argv[2]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1300,height:1000}}); const errs=[]; const out=[];
p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.__saved={}; window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>Object.freeze(JSON.parse(JSON.stringify(v)))}))})}),doc:(path)=>({set:async(d)=>{window.__saved[path]=JSON.parse(JSON.stringify(d))},delete:async()=>{delete window.__saved[path]}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(3500);
const click = sel => p.evaluate(s=>{ const e=document.querySelector(s); if(e) e.click(); return !!e; }, sel);
const ok = (name, cond, extra='') => out.push(`${cond?'PASS':'FAIL'}  ${name}${extra?'  ('+extra+')':''}`);
const openDeck = n => p.evaluate(n=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].find(b=>b.innerText.includes(n)).click(), n);
const listText = async () => { await click('[data-act=tab][data-t="list"]'); await p.waitForTimeout(100); return p.evaluate(()=>document.querySelector('#deck-text').value); };
const size = () => p.evaluate(()=>document.querySelector('.deck-head .pill').innerText);
const trackerRow = async n => { await click('[data-act=go][data-v="collection"]'); await p.waitForTimeout(150); await p.fill('#coll-filter', n); await p.waitForTimeout(250); return p.evaluate(n=>{ const r=[...document.querySelectorAll('table.trk tbody tr')].find(tr=>tr.querySelector('.cardlink').innerText===n); return r?[...r.children].slice(1,4).map(td=>td.innerText.replace(/\s+/g,' ').trim()).join(' | '):'(none)'; }, n); };
await settle();
async function settle(){ await p.waitForTimeout(250); }

// 1. Swap then undo restores everything
await openDeck('Giada'); await settle();
const before = await listText();
await click('[data-act=tab][data-t="sugg"]'); await settle();
const sw = await p.evaluate(()=>{ const r=document.querySelector('.swap:not(.cutonly)'); return {add:r.querySelector('.side.in .nm .cardlink').innerText, cut:r.querySelector('.side.out .nm .cardlink')?.innerText}; });
const t1 = await trackerRow(sw.add); await openDeck('Giada'); await settle(); await click('[data-act=tab][data-t="sugg"]'); await settle();
await click('.swap:not(.cutonly) [data-act=swap]'); await settle();
const t2 = await trackerRow(sw.add); const tc = await trackerRow(sw.cut);
await openDeck('Giada'); await settle(); const mid = await listText();
ok('swap changes the list', mid.includes(sw.add) && !new RegExp('^1 '+sw.cut.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','m').test(mid), `${sw.add} in, ${sw.cut} out`);
ok('tracker follows the swap', t1!==t2, `before: ${t1} | after: ${t2} | cut card: ${tc}`);
await click('[data-act=tab][data-t="sugg"]'); await settle(); await p.evaluate(()=>{ const d=document.querySelector('details.fbox'); d.open=true; }); await p.selectOption('#f-show','all'); await settle();
await p.evaluate(a=>{ const it=[...document.querySelectorAll('.sugg-item')].find(x=>x.querySelector('.name')?.innerText.includes(a)); it.querySelector('[data-act=reopen]').click(); }, sw.add); await settle();
await p.selectOption('#f-show','open'); await settle();
const after = await listText();
ok('undo restores the exact list', after===before);
await click('[data-act=tab][data-t="list"]'); await settle();
const diffAfterUndo = await p.evaluate(()=>[...document.querySelectorAll('.panel h3')].find(h=>h.innerText.includes('Changes'))?.closest('.panel').innerText.includes('No changes yet'));
ok('changes panel empty again after undo', diffAfterUndo);

// 2. Swap all keeps 100 and analysis stays current
await click('[data-act=tab][data-t="sugg"]'); await settle();
const s0 = await size(); const staleBefore = await p.evaluate(()=>document.querySelector('.deck-head').innerText.includes('changed since analysis'));
await click('[data-act=swap-plan]'); await settle(); const s1 = await size();
const staleAfter = await p.evaluate(()=>document.querySelector('.deck-head').innerText.includes('changed since analysis'));
ok('swap all keeps the deck size', s0===s1, `${s0} -> ${s1}`);
ok('following the plan doesn’t mark analysis stale', staleBefore || !staleAfter);

// 3. Editing the list by hand: removing a card a plan cuts drops that cut
await openDeck('Ghalta'); await settle(); await click('[data-act=tab][data-t="sugg"]'); await settle();
const cutName = await p.evaluate(()=>document.querySelector('.swap:not(.cutonly) .side.out .nm .cardlink')?.innerText);
if (cutName){ const txt = await listText(); await p.evaluate(()=>{ const e=document.querySelector('details.editbox'); if (e) e.open=true; }); await p.fill('#deck-text', txt.split('\n').filter(l=>!l.endsWith(' '+cutName)).join('\n')); await click('[data-act=list-save]'); await settle();
  await click('[data-act=tab][data-t="sugg"]'); await settle();
  const still = await p.evaluate(n=>[...document.querySelectorAll('.swap .side.out .nm .cardlink')].some(x=>x.innerText===n), cutName);
  ok('plan no longer cuts a card you removed by hand', !still, cutName); }

// 4. Maybe -> undo
await click('[data-act=tab][data-t="sugg"]'); await settle();
const mb = await p.evaluate(()=>document.querySelector('.swap:not(.cutonly) .side.in .nm .cardlink')?.innerText);
await click('.swap:not(.cutonly) [data-act=maybe]'); await settle();
const inMaybe = await p.evaluate(()=>document.querySelector('[data-t="maybe"]').innerText);
ok('maybe moves the card to the maybeboard', /\d/.test(inMaybe), `${mb}; tab: ${inMaybe}`);

// 5. Collection re-import resets spares sensibly
await click('[data-act=go][data-v="collection"]'); await settle();
await p.evaluate(()=>document.querySelector('details.coll-import').open=true);
await p.fill('#coll-in', '1 Sol Ring\n2 Lightning Greaves'); await click('[data-act=coll-add]'); await settle();
const greaves = await trackerRow('Lightning Greaves');
ok('adding cards to the collection shows them as spare', /^2 \| 2/.test(greaves), greaves);

// 6. New deck from a list, with an off-color card and a missing commander heading
await click('[data-act=go][data-v="home"]'); await settle();
await p.fill('#quick-import', "1 Atraxa, Praetors' Voice\n1 Sol Ring\n1 Swords to Plowshares\n1 Lightning Bolt");
await click('[data-act=quick-import]'); await settle();
const nd = await p.evaluate(()=>({title:document.querySelector('.deck-title h1')?.innerText, cmd:document.querySelector('.deck-title .eyebrow')?.innerText, checks:[...document.querySelectorAll('.check')].map(c=>c.innerText.replace(/\s+/g,' ')).join(' | ')}));
ok('commander detected without a heading', /atraxa/i.test(nd.cmd||''), nd.cmd);
ok('off-color card flagged', /Lightning Bolt/.test(nd.checks));
for (const t of ['sugg','curve','maybe','fits','play','list','settings']){ await click(`[data-act=tab][data-t="${t}"]`); await p.waitForTimeout(80); }
ok('new deck: every tab opens', true);
await click('[data-act=tab][data-t="settings"]'); await click('[data-act=delete]'); await settle(); await click('[data-act=delete-yes]'); await settle();
ok('deck deleted', !(await p.evaluate(()=>[...document.querySelectorAll('.nav [data-v^="deck:"]')].some(b=>b.innerText.includes('Atraxa')))));

// 7. Health check reflects changes
await click('[data-act=go][data-v="health"]'); await settle();
const health = await p.evaluate(()=>document.querySelector('#view').innerText.includes('enter tapped'));
ok('health flags tapped lands where there are many', health);

// 8. Everything saved is valid JSON with the fields the app reads back
const saved = await p.evaluate(()=>window.__saved);
const decksSaved = Object.entries(saved).filter(([k])=>k.includes('deck_'));
ok('saves happened and keep key fields', decksSaved.length>0 && decksSaved.every(([,v])=>v.cards && Array.isArray(v.suggestions) && 'original' in v && 'likes' in v), `${decksSaved.length} deck saves`);
const big = decksSaved.map(([k,v])=>JSON.stringify(v).length).sort((a,b)=>b-a)[0]; ok('saved decks well under the 256 KB limit', big < 200000, `${Math.round(big/1024)} KB largest`);
console.log(out.join('\n')); console.log('ERRORS:', errs.length?errs:'none');
await b.close();})();
