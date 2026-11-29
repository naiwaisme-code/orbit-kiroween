// 美国版端到端检查（零依赖）：用本机 Chrome 的 DevTools 协议真实打开页面，按手机和电脑尺寸走一遍主要流程并截图。
//   node scripts/qa-us.mjs [--chrome "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"] [--out qa-shots]
// 检查：页面没有脚本报错、界面上没有残留中文、价格显示 $3 / 封顶 $5、开发模式下单 → 付款确认 → 自动生成主页 → 管理链接、
// 公开页有 “Made with ORBIT” 标记。没有 GPU 的机器上 3D 用软件渲染（SwiftShader），慢但能跑。
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { createApp, PROJECT_ROOT } from '../server/app.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : fallback; };
const CHROME = arg('chrome', process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const OUT = resolve(arg('out', join(PROJECT_ROOT, 'qa-shots')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CJK = /[\u3400-\u9fff]/;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? '✔ ' : '✖ ') + name + (detail ? '  — ' + detail : '')); };

async function launch() {
  const profile = await mkdtemp(join(tmpdir(), 'orbit-qa-chrome-'));
  const child = spawn(CHROME, ['--headless', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let buf = '';
  const ws = await new Promise((ok, bad) => {
    const timer = setTimeout(() => bad(new Error('Chrome did not start')), 30000);
    child.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(timer); ok(m[1]); } });
    child.once('exit', () => bad(new Error('Chrome exited: ' + buf.slice(-500))));
  });
  return { child, ws, profile };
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

async function openPage(c, { width, height, mobile, pin }) {
  const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => c.send(method, params, sessionId);
  const errors = [];
  c.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
  });
  await s('Page.enable'); await s('Runtime.enable');
  // 固定画质档并打开页面自带的 QA 钩子（window.__orbitQA），方便直接走礼物仪式和模板向导
  if (pin !== undefined) await s('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__orbitPin = ' + Number(pin) + '; window.__orbitOnboard = false;' });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const goto = async (url, wait = 4000) => { await s('Page.navigate', { url }); await sleep(wait); };
  const shot = async (name) => { const { data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: 82 }); await writeFile(join(OUT, name + '.jpg'), Buffer.from(data, 'base64')); };
  const close = () => c.send('Target.closeTarget', { targetId });
  return { evaluate, goto, shot, errors, close };
}

// 页面上看得见的中文（忽略 <script> 和 <style>）
const VISIBLE_CJK = `(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest('script,style,noscript')) continue; const t = n.textContent.trim(); if (t && /[\\u3400-\\u9fff]/.test(t)) out.push(t.slice(0, 60)); }
  for (const e of document.querySelectorAll('[aria-label],[placeholder],[title]')) for (const a of ['aria-label', 'placeholder', 'title']) { const v = e.getAttribute(a); if (v && /[\\u3400-\\u9fff]/.test(v)) out.push(a + ': ' + v.slice(0, 60)); }
  return out; })()`;
const click = (sel) => `(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`;

async function main() {
  await mkdir(OUT, { recursive: true });
  const state = await mkdtemp(join(tmpdir(), 'orbit-qa-state-'));
  const app = await createApp({ market: 'us', devPayments: true, stateFile: join(state, 'state.json') });
  const server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const { child, ws, profile } = await launch();
  const c = cdp(ws); await c.ready;
  try {
    // ① 离线单文件（双击打开的那份），手机 + 电脑
    const file = 'file://' + resolve(PROJECT_ROOT, 'ORBIT_US.html');
    for (const [label, size] of [['phone', { width: 390, height: 844, mobile: true }], ['desktop', { width: 1440, height: 900, mobile: false }]]) {
      const p = await openPage(c, size);
      await p.goto(file, 6000);
      await p.shot(label + '-1-welcome');
      check(label + ': welcome screen has no Chinese', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      await p.evaluate(click('#onboardSkip')); await sleep(2500);
      await p.shot(label + '-2-shelf');
      check(label + ': shelf has no Chinese', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      check(label + ': page fits the screen (no sideways overflow)', await p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'));
      await p.evaluate(click('#btnSheet')); await sleep(1500); await p.shot(label + '-3-reader-view');
      check(label + ': Reader view has no Chinese', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      await p.evaluate(click('#btnSheet')); await sleep(800);
      await p.evaluate(click('#btnTimeline')); await sleep(1500); await p.shot(label + '-4-memories');
      check(label + ': memories timeline has no Chinese', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      const tabs = await p.evaluate(`[...document.querySelectorAll('#timeline button')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 30)`);
      const mapTab = await p.evaluate(`(() => { const b = [...document.querySelectorAll('#timeline button')].find((x) => /star map|places/i.test(x.textContent)); if (!b) return false; b.click(); return true; })()`);
      if (mapTab) { await sleep(1200); await p.shot(label + '-5-star-map'); check(label + ': star map places US memories', await p.evaluate(`document.querySelectorAll('#timeline .fp-star').length >= 5`), 'tabs: ' + tabs.slice(0, 6).join(', ')); }
      check(label + ': no script errors', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
      await p.close();
    }
    // ② 礼物仪式（美国版最强卖点）和模板向导：每一步都不能有中文、不能报错
    {
      const g = await openPage(c, { width: 390, height: 844, mobile: true, pin: 2 });
      await g.goto(file, 6000);
      await g.evaluate('window.__orbitQA.gift(true)'); await sleep(1800);
      const steps = [];
      for (let k = 0; k < 9; k++) {
        await g.shot('gift-' + (k + 1));
        const left = await g.evaluate(VISIBLE_CJK);
        steps.push(left.length);
        if (left.length) check('gift step ' + (k + 1) + ' has no Chinese', false, left.slice(0, 3).join(' | '));
        const moved = await g.evaluate(`(() => { const box = document.getElementById('gift'); if (!box || box.hidden) return 'closed';
          const want = [...box.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent && !/skip/i.test(b.textContent));
          const pick = want.find((b) => /all out|turn the|open (it|the capsule)/i.test(b.textContent)) || want.find((b) => b.classList.contains('gift-focus') && b.getAttribute('aria-pressed') !== 'true') || want.find((b) => b.classList.contains('btn-main')) || want.find((b) => /open|blow|turn|enter|step inside/i.test(b.textContent)) || want[0];
          if (!pick) return 'none'; pick.click(); return pick.textContent.trim().slice(0, 40); })()`);
        if (moved === 'closed' || moved === 'none') break;
        await sleep(1600);
      }
      check('gift ritual screens have no Chinese', steps.every((n) => n === 0), 'steps checked: ' + steps.length);
      await g.evaluate('window.__orbitQA.wizard()'); await sleep(1200); await g.shot('wizard-1-templates');
      check('template wizard has no Chinese', (await g.evaluate(VISIBLE_CJK)).length === 0, (await g.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      const names = await g.evaluate(`[...document.querySelectorAll('.wiz-tpl strong')].map((x) => x.textContent)`);
      check('US templates listed', names.length >= 6, names.join(', '));
      check('gift and wizard: no script errors', g.errors.length === 0, g.errors.slice(0, 3).join(' | '));
      await g.close();
    }
    // ③ 托管站点：开通弹窗价格、开发模式下单 → 付款确认 → 自动生成主页
    const p = await openPage(c, { width: 390, height: 844, mobile: true });
    await p.goto(base + '/', 6000);
    await p.evaluate(click('#onboardSkip')); await sleep(1500);
    await p.evaluate(click('#btnSavePage')); await sleep(2500);
    await p.shot('hosted-1-publish-dialog');
    const price = await p.evaluate(`document.querySelector('#publishAmount').textContent`);
    check('publish dialog shows $3', price === '$3', price);
    await p.evaluate(`(() => { for (const id of ['addonSlug', 'addonNobadge', 'addonPassword']) { const b = document.getElementById(id); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); }
      document.getElementById('addonSlugValue').value = 'mia-lin'; document.getElementById('addonPasswordValue').value = 'sunset'; return true; })()`);
    await sleep(500);
    const total = await p.evaluate(`document.querySelector('#publishAmount').textContent`);
    check('all three add-ons cap at $5', total === '$5', total);
    check('price cap note is visible', await p.evaluate(`!document.querySelector('#publishCap').hidden`));
    check('publish dialog has no Chinese', (await p.evaluate(VISIBLE_CJK)).length === 0, (await p.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
    await p.shot('hosted-2-everything-for-5');
    // 只测不收费的那一档：去掉密码再下单（密码页会挡住后面的截图）
    await p.evaluate(`(() => { const b = document.getElementById('addonPassword'); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await p.evaluate(click('#publishPay')); await sleep(2500);
    const status = await p.evaluate(`document.querySelector('#publishStatus').textContent`);
    const orderId = /ord_[A-Za-z0-9_-]{24}/.exec(status)?.[0];
    check('dev order created (no charge)', !!orderId, status.slice(0, 120));
    if (orderId) {
      const order = (await app.listOrders()).find((o) => o.id === orderId);
      check('server priced the order at $5', order && order.amount === 500 && order.currency === 'USD', order && order.amount + ' ' + order.currency);
      await app.applyVerifiedPayment({ orderId, paid: true, amount: order.amount, currency: 'USD', transactionId: 'QA-' + orderId }, { dev: true });
      await sleep(6000);
      await p.shot('hosted-3-published');
      const url = await p.evaluate(`(document.querySelector('.publish-url') || {}).textContent || ''`);
      check('page published at the custom link', /\/u\/mia-lin$/.test(url), url);
      check('private manage link shown once', await p.evaluate(`!!document.querySelector('.publish-manage-key code')`));
      const v = await openPage(c, { width: 390, height: 844, mobile: true });
      await v.goto(base + '/u/mia-lin', 6000);
      await v.shot('visitor-1-page');
      check('visitor page has no Chinese', (await v.evaluate(VISIBLE_CJK)).length === 0, (await v.evaluate(VISIBLE_CJK)).slice(0, 3).join(' | '));
      check('visitor page: badge removed because it was bought', !(await v.evaluate(`!!document.getElementById('madeWith')`)));
      check('visitor page asks search engines not to index', await v.evaluate(`!!document.querySelector('meta[name=robots][content*=noindex]')`));
      check('visitor page: no script errors', v.errors.length === 0, v.errors.slice(0, 3).join(' | '));
      await v.close();
    }
    check('hosted editor: no script errors', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
    await p.close();
  } finally {
    c.close(); child.kill('SIGTERM');
    await app.idle(); server.closeAllConnections(); server.close();
    await rm(profile, { recursive: true, force: true }).catch(() => {}); await rm(state, { recursive: true, force: true }).catch(() => {});
  }
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed. Screenshots in ' + OUT);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
