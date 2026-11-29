// AI 助手：未配置时优雅关闭；配置后经服务端代理调用 OpenAI 兼容接口（这里注入进程内 fetch，不起任何假 HTTP 服务）
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { aiConfigFromEnv, buildPrompt, TEXT_PROVIDERS } from '../server/ai/index.mjs';
import { createApp } from '../server/app.mjs';

const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
async function start(options = {}) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const post = (env, path, body, cookie) => fetch(env.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });

test('AI config comes only from env and needs provider, key and model', () => {
  assert.equal(aiConfigFromEnv({}), null);
  assert.equal(aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'glm', ORBIT_AI_KEY: 'k' }), null, 'model is never guessed');
  assert.equal(aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'openai', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'm' }), null, 'only listed China-available providers');
  assert.equal(aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'glm', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'm', ORBIT_AI_BASE_URL: 'http://x' }), null, 'https only');
  const c = aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'DeepSeek', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'deepseek-chat' });
  assert.equal(c.baseUrl, TEXT_PROVIDERS.deepseek.baseUrl); assert.equal(c.daily, 30); assert.equal(c.maxTokens, 2000);
  const x = aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'deepseek', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'deepseek-flash', ORBIT_AI_EXTRA_BODY: '{"thinking":{"type":"disabled"},"model":"evil"}' });
  assert.deepEqual(JSON.parse(JSON.stringify(x.extra)), { thinking: { type: 'disabled' } }, 'extra body cannot override model');
  assert.equal(aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'glm', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'm', ORBIT_AI_EXTRA_BODY: '{bad' }), null, 'broken JSON disables AI instead of guessing');
  assert.deepEqual(Object.keys(TEXT_PROVIDERS), ['glm', 'deepseek', 'kimi']);
});

test('prompt only uses the facts the user gave', () => {
  const p = buildPrompt('memory', { title: '第一次看海', place: '青岛', notes: '风很大，我们买了两串烤鱿鱼', tone: 'playful' });
  assert.match(p.user, /青岛/); assert.match(p.user, /烤鱿鱼/); assert.match(p.system, /不编造/); assert.match(p.system, /俏皮/);
  assert.throws(() => buildPrompt('memory', {}), /关键词/);
  assert.throws(() => buildPrompt('poem', { notes: 'x' }), /不支持/);
});

test('without a key the AI endpoints say “not configured” and nothing else breaks', async () => {
  const env = await start();
  try {
    const status = await (await fetch(env.base + '/api/ai')).json();
    assert.equal(status.text.available, false); assert.equal(status.image.available, false);
    const c = cookieOf(await fetch(env.base + '/api/product'));
    const r = await post(env, '/api/ai/write', { task: 'memory', input: { notes: 'x' } }, c);
    assert.equal(r.status, 503); assert.equal((await r.json()).error, 'AI_NOT_CONFIGURED');
    assert.equal((await post(env, '/api/ai/cover', {}, c)).status, 503);
  } finally { await env.close(); }
});

test('with a provider the server proxies, labels the result, never echoes the key, and enforces a daily quota', async () => {
  const calls = [];
  const aiFetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '<think>先想想语气</think>  那天风很大，我们站在栈桥上分一串烤鱿鱼。  ' } }] }) };
  };
  const env = await start({ aiConfig: { ...aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'glm', ORBIT_AI_KEY: 'sk-secret', ORBIT_AI_MODEL: 'glm-test' }), daily: 2 }, aiFetch });
  try {
    const status = await (await fetch(env.base + '/api/ai')).json();
    assert.equal(status.text.available, true); assert.equal(status.text.model, 'glm-test');
    assert.ok(!JSON.stringify(status).includes('sk-secret'));
    const c = cookieOf(await fetch(env.base + '/api/product'));
    const r = await post(env, '/api/ai/write', { task: 'memory', input: { title: '看海', notes: '烤鱿鱼' } }, c);
    assert.equal(r.status, 200);
    const out = await r.json();
    assert.equal(out.text, '那天风很大，我们站在栈桥上分一串烤鱿鱼。'); assert.equal(out.generated, true);
    assert.match(out.model, /glm-test/); assert.match(out.label, /AI/); assert.equal(out.left, 1);
    assert.equal(calls[0].url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-secret');
    assert.equal(JSON.parse(calls[0].init.body).model, 'glm-test'); assert.equal(JSON.parse(calls[0].init.body).max_tokens, 2000);
    assert.equal((await post(env, '/api/ai/write', { task: 'letter', input: {} }, c)).status, 400, 'bad input does not use quota');
    assert.equal((await post(env, '/api/ai/write', { task: 'letter', input: { notes: '生日' } }, c)).status, 200);
    const limited = await post(env, '/api/ai/write', { task: 'letter', input: { notes: '生日' } }, c);
    assert.equal(limited.status, 429); assert.equal((await limited.json()).error, 'AI_DAILY_LIMIT');
  } finally { await env.close(); }
});

test('upstream failures become friendly errors and do not consume quota', async () => {
  const env = await start({ aiConfig: { ...aiConfigFromEnv({ ORBIT_AI_PROVIDER: 'kimi', ORBIT_AI_KEY: 'k', ORBIT_AI_MODEL: 'm' }), daily: 1 },
    aiFetch: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  try {
    const c = cookieOf(await fetch(env.base + '/api/product'));
    const r = await post(env, '/api/ai/write', { task: 'moments', input: { notes: '异地恋' } }, c);
    assert.equal(r.status, 502); assert.match((await r.json()).message, /暂时不可用/);
    assert.equal((await post(env, '/api/ai/write', { task: 'moments', input: { notes: '异地恋' } }, c)).status, 502, 'still not 429');
  } finally { await env.close(); }
});
