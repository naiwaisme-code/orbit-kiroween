// ORBIT Play QA runner. Zero dependencies (Node 22+ for the global WebSocket).
// Serves a built folder on 127.0.0.1, opens it in headless Chrome, runs a step file, saves screenshots.
//
//   node scripts/play-qa.mjs --site <dir> --steps <file.mjs> [--out <dir>] [--path /] [--w 1280] [--h 800]
//                              [--mobile] [--reduced] [--pin 1] [--chrome <path>] [--timeout 600]
//
// The step file default-exports `async (p) => { ... }`. p has:
//   p.goto(path, waitMs)      open origin + path (default the --path)
//   p.eval(expr)              Runtime.evaluate, awaits promises, returns the value
//   p.click(selector)         element.click() inside the page
//   p.tap(x, y)               real mouse press + release at CSS pixels
//   p.drag(x0, y0, x1, y1, n, whileHeld)
//                             real mouse drag in n steps; optional async whileHeld() runs after the last move
//                             with the button still down (shot or check mid-gesture), then the release follows
//   p.key(key)                one key press ('Escape', 'ArrowLeft', ' ' ...)
//   p.shot(name)              JPEG screenshot into --out, returns the path
//   p.sleep(ms), p.log(...), p.errors (page errors so far), p.urls (requests so far), p.assert(ok, label)
//
// Chrome runs are limited to 3 at a time (memory). The runner waits for a free slot under
// $KIROCREW_SCRATCH/chrome-slots (or $TMPDIR) and frees it on exit. It removes only what it created: its own
// slot folder and its own Chrome profile folder, one exact path each. It stops only the Chrome it started.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, rmdirSync, writeFileSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve, extname, sep } from 'node:path';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
const SITE = resolve(flag('site', 'site'));
const STEPS = flag('steps');
const OUT = resolve(flag('out', join(process.env.KIROCREW_SCRATCH || process.env.TMPDIR || '.', 'play-shots')));
const PATH0 = flag('path', '/');
const W = Number(flag('w', 1280)), H = Number(flag('h', 800));
const MOBILE = args.includes('--mobile');
const PIN = flag('pin', '1');
const CHROME = flag('chrome', process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const TIMEOUT = Number(flag('timeout', 600)) * 1000;
const BASE_TMP = process.env.KIROCREW_SCRATCH || process.env.TMPDIR;
if (!STEPS) { console.error('usage: --site <dir> --steps <file.mjs>'); process.exit(2); }
if (!BASE_TMP || BASE_TMP.startsWith('/tmp')) { console.error('Set TMPDIR (or KIROCREW_SCRATCH) to a writable scratch folder outside /tmp.'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

// ── Chrome slots (3 at a time) ──
// LUMEN_SLOTS_DIR lets workers in different sandboxes share one queue (for example a folder on the external drive)
const SLOTS = process.env.LUMEN_SLOTS_DIR || join(BASE_TMP, 'chrome-slots');
mkdirSync(SLOTS, { recursive: true });
let mySlot = null;
function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
async function takeSlot() {
  const t0 = Date.now();
  for (;;) {
    for (const k of [0, 1, 2]) {
      const dir = join(SLOTS, 'slot-' + k);
      try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); mySlot = dir; return; } catch { /* taken */ }
      // a slot whose owner process is gone (crashed run) is freed; a live owner's slot is never touched
      try { const pid = Number(readFileSync(join(dir, 'pid'), 'utf8')); if (pid && !alive(pid)) { rmSync(join(dir, 'pid'), { force: true }); rmdirSync(dir); } } catch { /* pid file not written yet */ }
    }
    if (Date.now() - t0 > 40 * 60 * 1000) throw new Error('No free Chrome slot after 40 minutes');
    if (Date.now() - t0 < 1500) console.log('Waiting for a free Chrome slot...');
    await sleep(3000);
  }
}
function freeSlot() { if (!mySlot) return; try { rmSync(join(mySlot, 'pid'), { force: true }); rmdirSync(mySlot); } catch { /* already gone */ } mySlot = null; }

// ── static server ──
const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const requests = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  requests.push(url.pathname);
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = resolve(SITE, '.' + p);
  if (file !== SITE && !file.startsWith(SITE + sep)) { res.writeHead(403).end('no'); return; }
  try { const s = await stat(file); if (!s.isFile()) throw new Error('x'); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.writeHead(404).end('not found'); }
});

let child = null, profile = null;
function cleanup() {
  if (child && child.exitCode === null) { try { child.kill('SIGTERM'); } catch { /* gone */ } }
  try { server.close(); } catch { /* not listening */ }
  freeSlot();
}
process.on('exit', () => { cleanup(); if (profile) { try { rmSync(profile, { recursive: true, force: true }); } catch { /* best effort */ } } });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

function cdp(url) {
  const sock = new WebSocket(url);
  let id = 0;
  const pending = new Map(), listeners = [];
  sock.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const { ok, bad } = pending.get(msg.id); pending.delete(msg.id); msg.error ? bad(new Error(msg.error.message)) : ok(msg.result); }
    else for (const l of listeners) l(msg);
  };
  const ready = new Promise((ok) => { sock.onopen = ok; });
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { const n = ++id; pending.set(n, { ok, bad }); sock.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });
  return { ready, send, on: (fn) => listeners.push(fn), close: () => sock.close() };
}

async function main() {
  await takeSlot();   // waiting in the queue does not count toward --timeout
  const killer = setTimeout(() => { console.error('Timed out after ' + TIMEOUT / 1000 + ' s'); process.exit(3); }, TIMEOUT);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  profile = join(BASE_TMP, 'chrome-prof-' + process.pid + '-' + Date.now());
  mkdirSync(profile);
  child = spawn(CHROME, ['--headless', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let buf = '';
  const ws = await new Promise((ok, bad) => {
    const timer = setTimeout(() => bad(new Error('Chrome did not start')), 30000);
    child.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(timer); ok(m[1]); } });
    child.once('exit', () => bad(new Error('Chrome exited: ' + buf.slice(-300))));
  });
  const c = cdp(ws); await c.ready;
  const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => c.send(method, params, sessionId);
  const errors = [], urls = [], logs = [];
  c.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((a) => a.value !== undefined ? String(a.value) : a.description).join(' ');
      if (m.params.type === 'error') errors.push(text); else logs.push(text);
    }
    if (m.method === 'Network.requestWillBeSent') urls.push(m.params.request.url);
  });
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  if (PIN !== 'none') await s('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__orbitPin = ' + Number(PIN) + '; window.__orbitOnboard = false;' });
  // --init "<js>" runs before the page's own scripts (for example: window.__lumenStage = true)
  if (flag('init')) await s('Page.addScriptToEvaluateOnNewDocument', { source: String(flag('init')) });
  await s('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: MOBILE ? 2 : 1, mobile: MOBILE });
  if (MOBILE) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (args.includes('--reduced')) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  let shots = 0;
  const mouse = (type, x, y, extra = {}) => s('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
  const p = {
    origin, errors, urls, logs, requests,
    sleep,
    log: (...a) => console.log('  ·', ...a),
    async goto(path = PATH0, wait = 5000) { await s('Page.navigate', { url: /^file:\/\//.test(path) ? path : origin + path }); await sleep(wait); },
    async eval(expression) {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n  in: ' + expression.slice(0, 200));
      return r.result.value;
    },
    async click(sel) { const ok = await p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); if (!ok) throw new Error('click: no element ' + sel); },
    async tap(x, y) { await mouse('mouseMoved', x, y, { button: 'none' }); await mouse('mousePressed', x, y); await sleep(60); await mouse('mouseReleased', x, y); },
    // whileHeld (optional): awaited after the last move while the button is still down (a mid-gesture shot or
    // check); the release always follows, even when it throws. Without it the behaviour is unchanged.
    async drag(x0, y0, x1, y1, n = 12, whileHeld) {
      await mouse('mouseMoved', x0, y0, { button: 'none' }); await mouse('mousePressed', x0, y0);
      for (let i = 1; i <= n; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, { buttons: 1 }); await sleep(16); }
      if (typeof whileHeld !== 'function') return mouse('mouseReleased', x1, y1);
      try { await whileHeld(); } finally { await mouse('mouseReleased', x1, y1); }
    },
    async key(key) {
      const map = { Escape: ['Escape', 27], Enter: ['Enter', 13], ' ': ['Space', 32], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40] };
      const [code, kc] = map[key] || ['Key' + key.toUpperCase(), key.toUpperCase().charCodeAt(0)];
      await s('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: kc, text: key.length === 1 ? key : undefined });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc });
    },
    // a real window resize (the page's resize handlers run and the shelf may rebuild with another column count)
    async resize(width, height, mobile = false) {
      await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
      await s('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
    },
    async shot(name) {
      const r = await s('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      const file = join(OUT, String(++shots).padStart(2, '0') + '-' + name.replace(/[^a-z0-9_-]+/gi, '-') + '.jpg');
      writeFileSync(file, Buffer.from(r.data, 'base64'));
      console.log('  📷 ' + file);
      return file;
    },
    checks: [],
    assert(ok, label, detail = '') { p.checks.push({ ok: !!ok, label }); console.log((ok ? '  ✔ ' : '  ✖ ') + label + (detail ? '  — ' + String(detail).slice(0, 200) : '')); return !!ok; },
  };
  const steps = (await import(pathToFileURL(resolve(STEPS)).href)).default;
  let failed = false;
  try { await steps(p); }
  catch (e) { failed = true; console.error('Step error: ' + (e && e.stack || e)); }
  const remote = urls.filter((u) => !u.startsWith(origin) && !/^(data|blob|about|chrome|file):/.test(u));
  p.assert(remote.length === 0, 'no remote requests', remote.slice(0, 3).join(' | '));
  p.assert(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
  const bad = p.checks.filter((x) => !x.ok).length;
  console.log(`\n${p.checks.length - bad}/${p.checks.length} checks passed${failed ? ' (a step threw)' : ''}. Screenshots: ${OUT}`);
  clearTimeout(killer);
  try { await c.send('Target.closeTarget', { targetId }); } catch { /* closing anyway */ }
  c.close();
  // stop our Chrome, wait for it to let go of its profile, then remove the profile folder (one exact path we made)
  if (child && child.exitCode === null) {
    const gone = once(child, 'exit');
    try { child.kill('SIGTERM'); } catch { /* already gone */ }
    await Promise.race([gone, sleep(5000)]);
  }
  if (profile) { try { rmSync(profile, { recursive: true, force: true }); } catch { /* best effort */ } profile = null; }
  process.exit(bad || failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
