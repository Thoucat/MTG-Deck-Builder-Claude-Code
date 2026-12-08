// Preload for the test suites: answers requests to http://localhost:8765/ from the files on disk,
// so no local web server is needed.  node -r ./tests/serve-hook.js tests/scen.js <data dir>
// ROOT (env) is the folder to serve; it defaults to the repository root.
const fs = require('fs'), path = require('path');
const pw = require('playwright');
const ROOT = process.env.ROOT || path.resolve(__dirname, '..');
const TYPES = {'.html':'text/html; charset=utf-8', '.json':'application/json', '.js':'text/javascript', '.webp':'image/webp'};
async function route(target){ await target.route('http://localhost:8765/**', r=>{ const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({status:404, body:''});
  r.fulfill({status:200, body:fs.readFileSync(f), contentType:TYPES[path.extname(f)]||'application/octet-stream'}); }); }
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => { const b = await launch(...a);
  const nc = b.newContext.bind(b); b.newContext = async (...x) => { const c = await nc(...x); await route(c); return c; };
  const np = b.newPage.bind(b); b.newPage = async (...x) => { const p = await np(...x); await route(p); return p; };
  return b; };
