// Sharing: each person gets their own space; Commenters keep their work in the browser; a weekly backup copy can be restored.
// Run from the repository root:  node -r ./tests/serve-hook.js tests/share1.js
const {chromium} = require('playwright');
const mock = (role, seed) => {
  // an in-memory db keyed by full path, shared with the test through window.__store
  const store = window.__store = seed || {}; const writes = window.__writes = [];
  const snap = (id, data) => ({id, exists: data !== undefined, data: () => data});
  const db = {
    collection: p => ({get: async () => ({docs: Object.keys(store).filter(k => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(k => snap(k.slice(p.length + 1), store[k]))})}),
    doc: p => ({get: async () => snap(p.split('/').pop(), store[p]), set: async v => { if (role === 'view') throw Object.assign(new Error('denied'), {code: 'permission_denied'}); writes.push(p); store[p] = JSON.parse(JSON.stringify(v)); }, delete: async () => { writes.push('-' + p); delete store[p]; }})};
  window.claude = {use: async n => n === 'user' ? {id: async () => 'u_' + role, isOwner: async () => role === 'owner', can: async x => x === 'data.write' ? role !== 'view' : null} : n === 'db' ? db : null};
};
(async () => {
  const b = await chromium.launch(); const out = []; const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'}  ${n}${x ? '  (' + x + ')' : ''}`);
  const errs = [];
  const open = async (role, seed, width = 1300) => { const p = await b.newPage({viewport: {width, height: 900}}); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(([f, role, seed]) => { eval('(' + f + ')')(role, seed); }, [mock.toString(), role, seed]);
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500); return p; };
  const list = 'Commander\n1 Edgar Markov\n\nDeck\n1 Sol Ring\n1 Bloodline Keeper\n20 Swamp\n10 Mountain\n8 Plains';
  const paste = p => p.evaluate(list => { const t = document.querySelector('#quick-import'); t.value = list; document.querySelector('[data-act=quick-import]').click(); }, list);

  // 1. A Commenter: no account writes, work kept in the browser, told how to get Contributor access
  let p = await open('view');
  ok('Commenter sees the welcome screen', await p.evaluate(() => !!document.querySelector('.welcome')));
  ok('Commenter is told their work stays in this browser', await p.evaluate(() => /Contributor access/.test(document.querySelector('.welcome').textContent) && /browser only/.test(document.querySelector('.store-note').textContent)));
  await paste(p); await p.waitForTimeout(2000);
  const v = await p.evaluate(() => ({decks: window.__lab.S.decks.length, store: window.__lab.S.store, writes: window.__writes.length, ls: !!localStorage.getItem('spellbook-deck-lab:v2')}));
  ok('Commenter can still build a deck, saved in the browser', v.decks === 1 && v.store === 'local' && v.ls && !v.writes, JSON.stringify(v));
  await p.close();

  // 2. A Contributor starting fresh: own space, empty, deck saves there, no backup until there is something to copy
  p = await open('interact');
  await paste(p); await p.waitForTimeout(2500);
  const c = await p.evaluate(() => ({store: window.__lab.S.store, keys: Object.keys(window.__store)}));
  ok('Contributor saves to their own space', c.store === 'db' && c.keys.some(k => k.startsWith('data/users/u_interact/deck_')) && c.keys.every(k => k.startsWith('data/users/u_interact/')), JSON.stringify(c.keys));
  const seed = await p.evaluate(() => window.__store); await p.close();

  // 3. Next visit: a backup copy is taken of what loaded
  p = await open('interact', seed); await p.waitForTimeout(5000);
  const k = await p.evaluate(() => Object.keys(window.__store));
  ok('a backup copy is made on the next visit', k.includes('data/users/u_interact/bak_meta') && k.some(x => x.includes('/bak_deck_')) && !k.some(x => x.includes('/bak_bak_')), JSON.stringify(k));
  const seed2 = await p.evaluate(() => window.__store); await p.close();

  // 4. Lose the deck, then restore from the backup in Health check
  p = await open('interact', seed2);
  ok('no new backup within the week', await p.evaluate(() => new Promise(r => setTimeout(() => r(!window.__writes.some(w => w.includes('/bak_'))), 5000))));
  await p.evaluate(() => { const L = window.__lab; const d = L.S.decks[0]; d.cards.main = d.cards.main.slice(0, 1); L.saveDeck(d); }); await p.waitForTimeout(1200);
  await p.evaluate(() => { document.querySelector('[data-act=go][data-v=health]').click(); }); await p.waitForTimeout(500);
  const btn = await p.evaluate(() => { const x = document.querySelector('[data-act=bak-restore]'); if (!x) return false; x.click(); return true; }); await p.waitForTimeout(300);
  const ask = await p.evaluate(() => { const x = document.querySelector('[data-act=bak-restore][data-v=yes]'); if (!x) return false; x.click(); return true; }); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({n: window.__lab.S.decks[0].cards.main.length, saved: window.__store[Object.keys(window.__store).find(k => /\/deck_/.test(k))].cards.main.length}));
  ok('Health check offers Restore and asks before doing it', btn && ask);
  ok('restore puts the deck back on screen and in the account', r.n > 1 && r.saved > 1, JSON.stringify(r));
  await p.close();

  // 5. The owner keeps their data, at phone width too
  p = await open('owner', {'data/users/u_owner/collection': {items: [['Sol Ring', 2]], at: 1}, 'data/users/u_owner/deck_abc': {name: 'Mine', cards: {cmd: [{name: 'Edgar Markov', q: 1}], main: [{name: 'Swamp', q: 99}], maybe: []}}}, 390);
  const o = await p.evaluate(() => ({decks: window.__lab.S.decks.map(d => d.name), coll: window.__lab.S.collection.size, store: window.__lab.S.store, wide: document.documentElement.scrollWidth}));
  ok('owner sees their own decks and collection', o.decks[0] === 'Mine' && o.coll === 1 && o.store === 'db', JSON.stringify(o));
  ok('no sideways scroll at phone width', o.wide <= 392, o.wide);
  await p.close();

  ok('no page errors', !errs.length, errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
})();
