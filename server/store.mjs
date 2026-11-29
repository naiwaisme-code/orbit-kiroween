// 持久化：state.json 只存索引（会话哈希、订单、页面、交易号），每个订单的内容快照单独存一个文件。
// 写入顺序：先原子写快照文件，再原子写 state.json（临时文件 + rename）。
// 跨进程：所有修改都在 state.lock 文件锁里进行，进锁后先从磁盘重新读一次最新状态，
// 这样命令行工具（dev:mark-paid）和正在运行的服务不会互相覆盖。
import { readFile, writeFile, mkdir, rename, unlink, open, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';

const SNAPSHOT_ID = /^ord_[A-Za-z0-9_-]{24}$/;
const SPACE_ID = /^spc_[A-Za-z0-9_-]{24}$/;
export const SPACE_HISTORY = 20;   // 共享空间每次保存都留一个版本文件，最近 20 个版本可找回
export function freshState() { return { version: 2, sessions: {}, orders: {}, pages: {}, transactions: {}, likes: {}, spaces: {}, media: {}, mediaPrivate: {}, stats: {} }; }
function validateState(value) {
  if (value && value.version === 1) value.version = 2;   // v1（展示版）格式兼容：结构相同
  if (!value || value.version !== 2 || ['sessions', 'orders', 'pages', 'transactions'].some((k) => !value[k] || typeof value[k] !== 'object' || Array.isArray(value[k]))) {
    throw new Error('Invalid state file; keep it for recovery instead of replacing it');
  }
  if (!value.likes || typeof value.likes !== 'object' || Array.isArray(value.likes)) value.likes = {};   // 旧数据没有“点亮”记录
  if (!value.spaces || typeof value.spaces !== 'object' || Array.isArray(value.spaces)) value.spaces = {};   // 旧数据没有双人共享空间
  if (!value.media || typeof value.media !== 'object' || Array.isArray(value.media)) value.media = {};      // 媒体文件引用计数（删除主页时回收）
  if (!value.mediaPrivate || typeof value.mediaPrivate !== 'object' || Array.isArray(value.mediaPrivate)) value.mediaPrivate = {};   // 不对外提供的媒体（定制伙伴的原始照片）
  if (!value.stats || typeof value.stats !== 'object' || Array.isArray(value.stats)) value.stats = {};   // 旧数据没有需求计数
  return value;
}
export async function atomicWrite(path, text) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = path + '.' + randomBytes(8).toString('hex') + '.tmp';
  try {
    await writeFile(temporary, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } catch (error) { await unlink(temporary).catch(() => {}); throw error; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createStore(stateFile) {
  const memory = new Map();          // 未指定 stateFile 时（测试）用内存
  const dir = stateFile ? dirname(stateFile) : null;
  const lockFile = stateFile ? stateFile + '.lock' : null;
  let stamp = '';

  async function readDisk() {
    if (!stateFile) return null;
    try {
      const [text, info] = await Promise.all([readFile(stateFile, 'utf8'), stat(stateFile)]);
      stamp = info.mtimeMs + ':' + info.size;
      return validateState(JSON.parse(text));
    } catch (error) { if (error.code === 'ENOENT') { stamp = 'none'; return freshState(); } throw error; }
  }
  async function changedOnDisk() {
    if (!stateFile) return false;
    try { const info = await stat(stateFile); return info.mtimeMs + ':' + info.size !== stamp; }
    catch (error) { if (error.code === 'ENOENT') return stamp !== 'none'; throw error; }
  }
  async function lock() {
    if (!lockFile) return async () => {};
    await mkdir(dirname(lockFile), { recursive: true, mode: 0o700 });
    const started = Date.now();
    for (;;) {
      try {
        const handle = await open(lockFile, 'wx', 0o600);
        await handle.writeFile(String(process.pid) + ' ' + Date.now());
        await handle.close();
        return async () => { await unlink(lockFile).catch(() => {}); };
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        // 持锁进程崩溃留下的锁：超过 30 秒视为失效
        try { const info = await stat(lockFile); if (Date.now() - info.mtimeMs > 30000) { await unlink(lockFile).catch(() => {}); continue; } } catch { continue; }
        if (Date.now() - started > 15000) throw new Error('State lock timeout: ' + lockFile);
        await sleep(25 + Math.random() * 50);
      }
    }
  }
  async function writeState(state) {
    if (!stateFile) return;
    await atomicWrite(stateFile, JSON.stringify(state));
    const info = await stat(stateFile);
    stamp = info.mtimeMs + ':' + info.size;
  }
  function snapshotPath(id) {
    if (!SNAPSHOT_ID.test(id)) throw new Error('Invalid snapshot id');
    return join(dir, 'snapshots', id + '.json');
  }
  async function writeSnapshot(id, content) {
    const text = JSON.stringify(content);
    if (!stateFile) { memory.set(id, text); return; }
    await atomicWrite(snapshotPath(id), text);
  }
  async function readSnapshot(id) {
    if (!stateFile) { const t = memory.get(id); return t ? JSON.parse(t) : null; }
    try { return JSON.parse(await readFile(snapshotPath(id), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async function dropSnapshot(id) {
    if (!stateFile) { memory.delete(id); return; }
    await unlink(snapshotPath(id)).catch(() => {});
  }
  // 双人共享空间：spaces/<id>/v<版本>.json。只追加新版本；旧版本超过 SPACE_HISTORY 个才清理最老的
  function spacePath(id, version) {
    if (!SPACE_ID.test(id) || !Number.isInteger(version) || version < 1) throw new Error('Invalid space id/version');
    return join(dir, 'spaces', id, 'v' + version + '.json');
  }
  async function writeSpace(id, version, content) {
    const text = JSON.stringify(content);
    if (!stateFile) { memory.set(id + '@' + version, text); memory.delete(id + '@' + (version - SPACE_HISTORY)); return; }
    await atomicWrite(spacePath(id, version), text);
    if (version > SPACE_HISTORY) await unlink(spacePath(id, version - SPACE_HISTORY)).catch(() => {});
  }
  async function readSpace(id, version) {
    if (!stateFile) { const t = memory.get(id + '@' + version); return t ? JSON.parse(t) : null; }
    try { return JSON.parse(await readFile(spacePath(id, version), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  return { readDisk, changedOnDisk, lock, writeState, writeSnapshot, readSnapshot, dropSnapshot, writeSpace, readSpace };
}
