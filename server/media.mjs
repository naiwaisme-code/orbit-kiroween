// 发布页的图片 / 视频 / 音频外置：下单时把内容里的 data: URI 拆成按内容哈希命名的文件，
// 快照里只留 "media/<32 位哈希>.<扩展名>"。对外地址 = 媒体根地址（默认本站 /media/，可配 CDN / 对象存储域名）+ 文件名。
//
// 为什么按内容哈希命名：同一张图被多次发布只存一份；文件名就是指纹，可以放心设置一年缓存（immutable）；
// 地址 128 位随机、不可枚举，带访问密码的主页的媒体不会被猜到（但拿到地址的人可以直接打开，见隐私政策说明）。
//
// 离线网页不受影响：assemble 构建和“导出离线网页”都会把媒体重新内联成 data URI，单文件照样能双击打开。
//
// 存储适配：createDiskMedia 是默认实现（.runtime/media/）。换成腾讯云 COS / 阿里云 OSS / S3 时，实现同样的
// { put(name, bytes, type), get(name), remove(name), has(name) } 四个方法即可（见《商业化上架指南》第 8.2 节）。
import { readFile, writeFile, mkdir, rename, unlink, stat, readdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';

export const MEDIA_NAME = /^[a-f0-9]{32}\.(?:jpg|png|webp|avif|mp4|webm|mp3|m4a|ogg|aac|glb)$/;
export const MEDIA_REF = /^media\/([a-f0-9]{32}\.(?:jpg|png|webp|avif|mp4|webm|mp3|m4a|ogg|aac|glb))$/;
const DATA_URI = /^data:((?:image|video|audio)\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/;
const EXT_BY_TYPE = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/webm': 'webm',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg',
};
export const TYPE_BY_EXT = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', glb: 'model/gltf-binary' };
// 内联比外置更划算的小文件（比如 1KB 的占位图）不拆
const MIN_EXTERNAL_BYTES = 2048;

export function createMemoryMedia() {
  const files = new Map();
  return {
    kind: 'memory',
    async put(name, bytes) { if (!MEDIA_NAME.test(name)) throw new Error('bad media name'); files.set(name, Buffer.from(bytes)); },
    async get(name) { return MEDIA_NAME.test(name) && files.has(name) ? files.get(name) : null; },
    async has(name) { return files.has(name); },
    async remove(name) { files.delete(name); },
    async list() { return [...files.keys()]; },
  };
}

export function createDiskMedia(dir) {
  const pathOf = (name) => { if (!MEDIA_NAME.test(name)) throw new Error('bad media name'); return join(dir, name.slice(0, 2), name); };
  return {
    kind: 'disk', dir,
    async put(name, bytes) {
      const path = pathOf(name);
      try { await stat(path); return; } catch { /* 不存在才写 */ }
      await mkdir(join(dir, name.slice(0, 2)), { recursive: true, mode: 0o700 });
      const tmp = path + '.' + randomBytes(6).toString('hex') + '.tmp';
      await writeFile(tmp, bytes, { mode: 0o644, flag: 'wx' });
      await rename(tmp, path);
    },
    async get(name) {
      if (!MEDIA_NAME.test(name)) return null;
      try { return await readFile(pathOf(name)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    },
    async has(name) { try { await stat(pathOf(name)); return true; } catch { return false; } },
    async remove(name) { await unlink(pathOf(name)).catch(() => {}); },
    async list() {
      const out = [];
      let buckets = [];
      try { buckets = await readdir(dir); } catch { return out; }
      for (const b of buckets) { if (!/^[a-f0-9]{2}$/.test(b)) continue; for (const f of await readdir(join(dir, b))) if (MEDIA_NAME.test(f)) out.push(f); }
      return out;
    },
  };
}

// 深度遍历内容对象，对每个字符串调用 fn（返回新值）
async function walk(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) value[i] = await walk(value[i], fn); return value; }
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) value[k] = await walk(value[k], fn); return value; }
  return value;
}
function walkSync(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) value[i] = walkSync(value[i], fn); return value; }
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) value[k] = walkSync(value[k], fn); return value; }
  return value;
}

/** 把 content 里的 data:image|video|audio URI 存进 media，原地替换成 "media/<hash>.<ext>"。返回 { names, bytes } */
export async function externalizeMedia(content, media, readStatic) {
  const names = new Set(); let bytes = 0;
  await walk(content, async (s) => {
    let buf, ext;
    // 托管编辑器里的演示媒体（/media/demo/…）：读出原文件，同样按哈希存一份，发布页不依赖演示目录
    if (readStatic && s.startsWith('/media/demo/') && s.length < 120) {
      const hit = await readStatic(s);
      if (!hit) return s;
      buf = hit.bytes; ext = EXT_BY_TYPE[hit.type];
      if (!ext) return s;
    } else {
      if (s.length < 64 || !s.startsWith('data:')) return s;
      const m = DATA_URI.exec(s);
      if (!m) return s;
      ext = EXT_BY_TYPE[m[1].toLowerCase()];
      if (!ext) return s;
      buf = Buffer.from(m[2], 'base64');
    }
    if (buf.length < MIN_EXTERNAL_BYTES) return s;
    const name = createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + ext;
    await media.put(name, buf, TYPE_BY_EXT[ext]);
    names.add(name); bytes += buf.length;
    return 'media/' + name;
  });
  return { names, bytes };
}

/** 内容里引用到的媒体文件名 */
export function mediaRefs(content) {
  const names = new Set();
  walkSync(content, (s) => { const m = MEDIA_REF.exec(s); if (m) names.add(m[1]); return s; });
  return names;
}

/** 发布页：把 "media/<name>" 换成 base + name（base 以 / 结尾，如 "/media/" 或 "https://cdn.example.com/orbit/media/"） */
export function resolveMediaUrls(content, base) {
  return walkSync(content, (s) => { const m = MEDIA_REF.exec(s); return m ? base + m[1] : s; });
}

/** 导出离线网页：把引用重新内联成 data URI；读不到的文件留空字符串（前端会当作“没有图片”处理） */
export async function inlineMediaRefs(content, media) {
  return walk(content, async (s) => {
    const m = MEDIA_REF.exec(s);
    if (!m) return s;
    const buf = await media.get(m[1]);
    return buf ? 'data:' + TYPE_BY_EXT[m[1].split('.').pop()] + ';base64,' + buf.toString('base64') : '';
  });
}

/** 媒体根地址：ORBIT_MEDIA_BASE_URL 必须是 https 且以 / 结尾；不配就用本站 /media/ */
export function mediaBaseFromEnv(env = process.env) {
  const raw = String(env.ORBIT_MEDIA_BASE_URL || '').trim();
  if (!raw) return '/media/';
  let u;
  try { u = new URL(raw); } catch { throw new Error('ORBIT_MEDIA_BASE_URL 不是有效地址'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw new Error('ORBIT_MEDIA_BASE_URL 必须是不带账号、参数的 https 地址');
  return u.href.endsWith('/') ? u.href : u.href + '/';
}
