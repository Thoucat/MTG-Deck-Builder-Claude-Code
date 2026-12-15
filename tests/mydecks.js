// My decks page: search (name, commander, card), color and bracket filters, sort, table/tiles, keyboard open.
// node -r ./tests/serve-hook.js tests/mydecks.js [folder of deck docs, default tests/fixtures] [shots dir]
const {chromium}=require('playwright');const fs=require('fs');
const dir=process.argv[2]||'tests/fixtures', shots=process.argv[3]; const docs={}; for (const f of fs.readdirSync(dir)){ const r=JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')); docs[f.replace('.json','')]=r.data||r; }
(async()=>{const b=await chromium.launch();const out=[];const ok=(n,c,x='')=>out.push(`${c?'PASS':'FAIL'}  ${n}${x?'  ('+x+')':''}`);
for (const w of [1300,390]){ const errs=[];
const p=await b.newPage({viewport:{width:w,height:900}});p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(docs=>{ window.claude={use:async(n)=>n==='user'?{id:async()=>'u_test',isOwner:async()=>true}:n==='db'?{collection:()=>({get:async()=>({docs:Object.entries(docs).map(([id,v])=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(v))}))})}),doc:()=>({set:async()=>{},delete:async()=>{}})}:null}; }, docs);
await p.goto('http://localhost:8765/index.html');await p.waitForTimeout(5000);
await p.evaluate(()=>document.querySelector('#rail [data-v=decks]').click());await p.waitForTimeout(600);
const n0=await p.evaluate(()=>document.querySelectorAll('#view .deck-card').length); const N=await p.evaluate(()=>window.__lab.S.decks.length);
ok(w+' tiles show every deck', n0===N && N>0, `${n0}/${N}`);
if (shots) await p.screenshot({path:`${shots}/mydecks-${w}.png`, fullPage:true});
await p.fill('#dk-q','sol ring');await p.waitForTimeout(500);
const r1=await p.evaluate(()=>({n:document.querySelectorAll('#view .deck-card').length, has:[...document.querySelectorAll('#view .deck-card .muted.small')].some(x=>/Has Sol Ring/.test(x.textContent)), focus:document.activeElement.id}));
ok(w+' card search finds decks with Sol Ring and keeps focus', r1.n>0 && r1.has && r1.focus==='dk-q', JSON.stringify(r1));
const cmd=await p.evaluate(()=>window.__lab.S.decks[0].cards.cmd[0].name);
await p.fill('#dk-q',cmd.split(/[ ,]/)[0]);await p.waitForTimeout(500);
ok(w+' commander search', await p.evaluate(()=>document.querySelectorAll('#view .deck-card').length)>=1, cmd);
await p.fill('#dk-q','');await p.waitForTimeout(400);
await p.click('[data-act=dk-color][data-v=G]');await p.waitForTimeout(300);
const g=await p.evaluate(()=>[...document.querySelectorAll('#view .deck-card')].length); const gN=await p.evaluate(()=>window.__lab.S.decks.filter(d=>window.__lab.deckStatus(d).ci.has('G')).length);
ok(w+' color filter (including green)', g===gN, `${g}/${gN}`);
await p.click('[data-act=dk-clear]');await p.waitForTimeout(300);
await p.selectOption('#dk-sort','name');await p.waitForTimeout(300);
await p.click('[data-act=dk-view][data-v=table]');await p.waitForTimeout(500);
const t=await p.evaluate(()=>({rows:[...document.querySelectorAll('.dktbl tbody tr')].map(r=>r.querySelector('b').textContent), over:document.documentElement.scrollWidth-innerWidth}));
const sorted=[...t.rows].sort((a,b)=>a.localeCompare(b));
ok(w+' table view, sorted by name', t.rows.length===N && JSON.stringify(t.rows)===JSON.stringify(sorted), t.rows.join(', '));
ok(w+' no page overflow', t.over<=0, String(t.over));
if (shots) await p.screenshot({path:`${shots}/mydecks-table-${w}.png`, fullPage:true});
await p.focus('.dktbl tbody tr');await p.keyboard.press('Enter');await p.waitForTimeout(500);
ok(w+' Enter on a row opens the deck', await p.evaluate(()=>window.__lab.S.view.startsWith('deck:')));
await p.evaluate(()=>{ window.__lab.S.dk.view='cards'; });
ok(w+' no page errors', !errs.length, errs.join('; '));
await p.close();}
console.log(out.join('\n'));await b.close();})();
