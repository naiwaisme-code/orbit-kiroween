// 静态站点检查：用本机 Chrome 的 DevTools 协议，从一个本地静态服务器真实打开两个应用，各自检查：
//   标题、首屏、模板清单、点开 Publish 显示模拟价格页、页面没有脚本报错、整个过程没有任何 /api 请求。
//   node scripts/check-static.mjs <站点文件夹> [--base /前缀] [--chrome <路径>] [--wait-lock <锁目录>] [--list]
//   --base       把站点放在子路径下提供（例如 /orbit），检查链接在子路径下是否还能用
//   --wait-lock  只等待：这个目录存在时（别的任务在用 Chrome）就等，不会创建它
//   --list       只打印检查项的名字，不启动 Chrome
// 由 QA 任务运行；构建站点见 `npm run build:site`。零依赖。
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, stat, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { once } from 'node:events';
import { APP_IDS, loadApp } from '../server/apps.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
const LIST = args.includes('--list');
const SITE = resolve(args.find((a, i) => !a.startsWith('--') && !['--base', '--chrome', '--wait-lock'].includes(args[i - 1])) || 'site');
const BASE = (flag('base', '') || '').replace(/\/+$/, '');
const CHROME = flag('chrome', process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHECKS = (id) => [
  id + ': the page title is the app title',
  id + ': first screen shows the welcome card of this app',
  id + ': the template list is the app list',
  id + ': Publish shows "Demo · no payment is taken"',
  id + ': no script or console error',
  id + ': no request to /api',
  id + ': no Chinese text on the first screen',
];
if (LIST) { for (const id of APP_IDS) for (const c of CHECKS(id)) console.log(c); process.exit(0); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css', '.js': 'text/javascript' };
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log((ok ? '✔ ' : '✖ ') + name + (detail ? '  — ' + detail : '')); };

async function waitLock(dir) {
  if (!dir) return;
  for (let i = 0; i < 90; i++) {
    try { await access(dir); } catch { return; }
    if (i === 0) console.log('Chrome lock held (' + dir + '), waiting...');
    await sleep(20000);
  }
  throw new Error('Chrome lock still held after 30 minutes: ' + dir);
}

function serve(root, base) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    requests.push(url.pathname + url.search);
    let p = decodeURIComponent(url.pathname);
    if (base) { if (p !== base && !p.startsWith(base + '/')) { res.writeHead(404).end('not found'); return; } p = p.slice(base.length) || '/'; }
    if (p.endsWith('/')) p += 'index.html';
    const file = resolve(root, '.' + p);
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end('no'); return; }
    try { const s = await stat(file); if (!s.isFile()) throw new Error('x'); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
    catch { res.writeHead(404).end('not found'); }
  });
  return { server, requests };
}

async function launch() {
  const profile = await mkdtemp(join(tmpdir(), 'orbit-static-chrome-'));
  const child = spawn(CHROME, ['--headless', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let buf = '';
  const ws = await new Promise((ok, bad) => {
    const timer = setTimeout(() => bad(new Error('Chrome did not start')), 30000);
    child.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(timer); ok(m[1]); } });
    child.once('exit', () => bad(new Error('Chrome exited: ' + buf.slice(-300))));
  });
  return { child, ws };
}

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

async function openPage(c, { width, height, mobile }) {
  const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => c.send(method, params, sessionId);
  const errors = [], urls = [];
  c.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
    if (m.method === 'Network.requestWillBeSent') urls.push(m.params.request.url);
  });
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  await s('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__orbitOnboard = false;' }); // 页面自带的 QA 钩子：不要自动收起欢迎卡
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const goto = async (url, wait = 5000) => { await s('Page.navigate', { url }); await sleep(wait); };
  return { evaluate, goto, errors, urls, close: () => c.send('Target.closeTarget', { targetId }) };
}

const VISIBLE_CJK = `(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest('script,style,noscript')) continue; const t = n.textContent.trim(); if (t && /[\\u3400-\\u9fff]/.test(t)) out.push(t.slice(0, 60)); }
  return out; })()`;

async function main() {
  await waitLock(flag('wait-lock'));
  const { server, requests } = serve(SITE, BASE);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const { child, ws } = await launch();
  const c = cdp(ws); await c.ready;
  try {
    for (const id of APP_IDS) {
      const app = await loadApp(id);
      for (const [label, size] of [['390', { width: 390, height: 844, mobile: true }], ['1440', { width: 1440, height: 900, mobile: false }]]) {
        const tag = id + ' @' + label;
        const p = await openPage(c, size);
        const before = requests.length;
        await p.goto(origin + BASE + '/' + id + '/');
        check(tag + ': the page title is the app title', (await p.evaluate('document.title')).includes(app.title), await p.evaluate('document.title'));
        check(tag + ': first screen shows the welcome card of this app', await p.evaluate(`(() => { const e = document.querySelector('.onboard-eyebrow'); const r = document.querySelector('.onboard-card'); return !!e && !!r && e.textContent.includes(${JSON.stringify(app.name)}) && r.getBoundingClientRect().width > 0; })()`));
        check(tag + ': no Chinese text on the first screen', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
        const ids = await p.evaluate('TEMPLATES.map((t) => t.id)');
        check(tag + ': the template list is the app list', JSON.stringify(ids) === JSON.stringify(app.templates.slice().sort((a, b) => ids.indexOf(a) - ids.indexOf(b))) && ids.length === app.templates.length, ids.join(','));
        await p.evaluate(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); })()`); await sleep(2000);
        await p.evaluate('openPublish()'); await sleep(800);
        const status = await p.evaluate(`document.querySelector('#publishStatus').textContent`);
        check(tag + ': Publish shows "Demo · no payment is taken"', status.startsWith('Demo · no payment is taken'), status.slice(0, 60));
        const apiNet = p.urls.filter((u) => new URL(u).pathname.includes('/api'));
        const apiSrv = requests.slice(before).filter((u) => u.includes('/api'));
        check(tag + ': no request to /api', apiNet.length === 0 && apiSrv.length === 0, apiNet.concat(apiSrv).slice(0, 3).join(' | '));
        check(tag + ': no script or console error', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
        await p.close();
      }
    }
  } finally {
    c.close(); child.kill(); server.close();
  }
  const bad = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - bad.length) + '/' + results.length + ' checks passed.');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
