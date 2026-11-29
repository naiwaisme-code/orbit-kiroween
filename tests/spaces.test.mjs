// 双人共享空间：邀请、人数上限、乐观并发、历史版本，以及前端的按条目三方合并
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { createApp, MAX_EDITORS } from '../server/app.mjs';

const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const doc = (title, extra = {}) => ({ version: 1, profile: { name: '小满和予星' }, settings: {}, sections: [
  { id: 'memories', name: '我们的记忆', kind: 'memory', items: [{ id: 'm1', title, date: '2026.01.01' }, { id: 'm2', title: '私密的一段', private: true, date: '2026.02.02' }] },
], ...extra });
async function start(options = {}) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body } = {}) => fetch(env.base + path, { method: body === undefined ? 'GET' : 'POST',
  headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

test('a space is shared with one invited editor, keeps private memories for editors only, and refuses a third person', async () => {
  const env = await start();
  try {
    const a = cookieOf(await req(env, '/api/product')), b = cookieOf(await req(env, '/api/product')), c = cookieOf(await req(env, '/api/product'));
    const created = await req(env, '/api/spaces', { cookie: a, body: { content: doc('第一次见面') } });
    assert.equal(created.status, 201);
    const sp = await created.json();
    assert.match(sp.id, /^spc_[A-Za-z0-9_-]{24}$/); assert.match(sp.invite, /^[A-Za-z0-9_-]{16}$/);
    assert.equal(sp.role, 'owner'); assert.equal(sp.version, 1); assert.equal(MAX_EDITORS, 2);
    assert.equal((await req(env, '/api/spaces/' + sp.id, { cookie: b })).status, 404, 'not a member yet');
    assert.equal((await req(env, '/api/spaces/' + sp.id + '/join', { cookie: b, body: { invite: 'x'.repeat(16) } })).status, 403);
    const joined = await req(env, '/api/spaces/' + sp.id + '/join', { cookie: b, body: { invite: sp.invite } });
    assert.equal(joined.status, 200); assert.equal((await joined.json()).role, 'editor');
    const got = await (await req(env, '/api/spaces/' + sp.id, { cookie: b })).json();
    assert.equal(got.editors, 2);
    assert.equal(got.content.sections[0].items.length, 2, 'editors see private memories in the shared draft');
    assert.equal((await req(env, '/api/spaces/' + sp.id + '/join', { cookie: c, body: { invite: sp.invite } })).status, 409, 'third person refused');
    const unchanged = await (await req(env, '/api/spaces/' + sp.id + '?since=1', { cookie: b })).json();
    assert.equal(unchanged.unchanged, true); assert.equal(unchanged.content, undefined);
  } finally { await env.close(); }
});

test('saves use optimistic concurrency: a stale base gets 409 with the latest content, and history versions are kept on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-space-'));
  const env = await start({ stateFile: join(dir, 'state.json') });
  try {
    const a = cookieOf(await req(env, '/api/product')), b = cookieOf(await req(env, '/api/product'));
    const sp = await (await req(env, '/api/spaces', { cookie: a, body: { content: doc('v1') } })).json();
    await req(env, '/api/spaces/' + sp.id + '/join', { cookie: b, body: { invite: sp.invite } });
    const saveA = await req(env, '/api/spaces/' + sp.id, { cookie: a, body: { baseVersion: 1, content: doc('A 改的') } });
    assert.equal(saveA.status, 200); assert.equal((await saveA.json()).version, 2);
    const saveB = await req(env, '/api/spaces/' + sp.id, { cookie: b, body: { baseVersion: 1, content: doc('B 改的') } });
    assert.equal(saveB.status, 409);
    const conflict = await saveB.json();
    assert.equal(conflict.error, 'SPACE_CONFLICT'); assert.equal(conflict.version, 2);
    assert.equal(conflict.content.sections[0].items[0].title, 'A 改的');
    const retry = await req(env, '/api/spaces/' + sp.id, { cookie: b, body: { baseVersion: 2, content: doc('合并后') } });
    assert.equal((await retry.json()).version, 3);
    const files = (await readdir(join(dir, 'spaces', sp.id))).sort();
    assert.deepEqual(files, ['v1.json', 'v2.json', 'v3.json'], 'every version is kept, nothing overwritten');
    assert.match(await readFile(join(dir, 'spaces', sp.id, 'v2.json'), 'utf8'), /A 改的/);
    // 只有创建者能重置邀请；重置并移出对方后，对方再访问是 404
    assert.equal((await req(env, '/api/spaces/' + sp.id + '/invite', { cookie: b, body: {} })).status, 403);
    const reset = await (await req(env, '/api/spaces/' + sp.id + '/invite', { cookie: a, body: { removeOthers: true } })).json();
    assert.equal(reset.editors, 1); assert.notEqual(reset.invite, sp.invite);
    assert.equal((await req(env, '/api/spaces/' + sp.id, { cookie: b })).status, 404);
    assert.equal((await req(env, '/api/spaces/' + sp.id + '/join', { cookie: b, body: { invite: sp.invite } })).status, 403, 'old invite is dead');
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});

test('cross-site writes to a space are rejected', async () => {
  const env = await start();
  try {
    const a = cookieOf(await req(env, '/api/product'));
    const r = await fetch(env.base + '/api/spaces', { method: 'POST', headers: { Cookie: a, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify({ content: doc('x') }) });
    assert.equal(r.status, 403);
  } finally { await env.close(); }
});

// 前端合并函数：直接从 src/index.html 取出来跑
const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
const pick = (re) => { const m = html.match(re); assert.ok(m, String(re)); return m[0]; };
const mergeSrc = [pick(/^const J = .+;$/m), pick(/^function mergeKeyed\([\s\S]*?^\}/m), pick(/^function mergeFields\([\s\S]*?^\}/m), pick(/^function mergeContent\([\s\S]*?^\}/m)].join('\n');
const ctx = vm.createContext({}); vm.runInContext(mergeSrc + '\nthis.mergeContent = mergeContent;', ctx);
const mergeContent = ctx.mergeContent;
const sec = (items) => ({ profile: { name: 'N' }, settings: { music: 'a' }, sections: [{ id: 's', name: '记忆', items }] });

test('three-way merge keeps both people\'s edits and never silently drops edited content', () => {
  const base = sec([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }]);
  const mine = sec([{ id: 'a', title: 'A 我改了' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }, { id: 'm', title: '我新加的' }]);
  mine.profile.name = '我改了名字';
  const theirs = sec([{ id: 'a', title: 'A' }, { id: 'b', title: 'B 对方改了' }, { id: 't', title: '对方新加的' }]);   // 对方删了 c
  theirs.settings.music = 'b';
  const out = mergeContent(base, mine, theirs);
  const titles = JSON.parse(JSON.stringify(out.sections[0].items.map((x) => x.title)));
  assert.deepEqual(titles, ['A 我改了', 'B 对方改了', '对方新加的', '我新加的']);
  assert.equal(out.profile.name, '我改了名字'); assert.equal(out.settings.music, 'b');
  // 一方删除、另一方修改：保留修改
  const keep = mergeContent(base, sec([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C 我改了' }]), sec([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]));
  assert.ok(keep.sections[0].items.some((x) => x.title === 'C 我改了'));
});
