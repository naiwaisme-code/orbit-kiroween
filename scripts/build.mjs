import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { assemble, PROJECT_ROOT } from '../server/assemble.mjs';

// 本项目没有打包器和运行时依赖。构建 = 校验内联脚本 + 把演示内容与媒体内联进单文件。
//   node scripts/build.mjs               中国版（默认）
//   node scripts/build.mjs --market us   美国版：英文界面、美元价格、美国演示内容 → dist/us/ 和根目录的 ORBIT_US.html
//   node scripts/build.mjs --app <id> --out <dir> [--static] [--repo-url <url>] [--site-url <url>]
//                                        一个应用（apps/<id>/，美国市场）→ <dir>/index.html 和 <dir>/share.jpg；不写别的文件
const flag = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const appId = flag('--app');
const isStatic = process.argv.includes('--static');
if (isStatic && !appId) throw new Error('--static needs --app');
const outDir = flag('--out');
if (appId && !process.argv.includes('--check') && !outDir) throw new Error('--app needs --out <dir> (or --check)');
const marketId = appId ? 'us' : (flag('--market') || 'cn');
const { html, template, content, report, app } = await assemble({ market: marketId, ...(appId ? { app: appId, static: isStatic, repoUrl: flag('--repo-url'), siteUrl: flag('--site-url') } : {}) });

let contentCount = 0, scriptCount = 0;
for (const source of [template, html]) {
  contentCount = 0; scriptCount = 0;
  for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const [, attributes, body] = match;
    const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1]?.toLowerCase();
    if (/\bsrc\s*=/i.test(attributes)) throw new Error('External scripts are not allowed in the single-file build');
    if (type === 'application/json') {
      const data = JSON.parse(body);
      if (/\bid\s*=\s*["']orbit-content["']/i.test(attributes)) {
        contentCount++;
        if (!data || typeof data !== 'object' || !Array.isArray(data.sections)) throw new Error('orbit-content must contain a sections array');
      }
      continue;
    }
    if (type && !['text/javascript', 'application/javascript'].includes(type)) throw new Error('Unsupported inline script type: ' + type);
    scriptCount++;
    new Script(body, { filename: 'index.html:inline-' + scriptCount });
  }
  if (contentCount !== 1) throw new Error('Expected one orbit-content block; found ' + contentCount);
  if (!scriptCount) throw new Error('No executable inline JavaScript found');
}
const items = content.sections.reduce((n, s) => n + s.items.length, 0);
console.log(`Checked ${scriptCount} inline script(s); demo content: ${content.sections.length} sections, ${items} items, ${report.files} media files (${(report.bytes / 1048576).toFixed(2)} MB) inlined.`);

if (appId && !flag('--repo-url') && !process.env.ORBIT_REPO_URL) console.warn('warning: ORBIT_REPO_URL (or --repo-url) is not set, so the "Source code (MIT)" link points to the placeholder REPO_URL.');
if (appId && !process.argv.includes('--check')) {
  const dir = resolve(outDir);
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, 'index.html'), html);
  await copyFile(resolve(PROJECT_ROOT, app.shareImage), resolve(dir, 'share.jpg'));
  console.log(`Built app ${appId}${isStatic ? ' (static)' : ''} into ${dir}: index.html (${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB) and share.jpg.`);
} else if (!process.argv.includes('--check') && marketId !== 'cn') {
  const dist = resolve(PROJECT_ROOT, 'dist', marketId);
  await mkdir(dist, { recursive: true });
  const name = 'ORBIT_' + marketId.toUpperCase() + '.html';
  await writeFile(resolve(dist, 'index.html'), html);
  await writeFile(resolve(PROJECT_ROOT, name), html);
  console.log(`Built dist/${marketId}/index.html and ${name} (${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB).`);
} else if (!process.argv.includes('--check')) {
  const dist = resolve(PROJECT_ROOT, 'dist');
  await mkdir(dist, { recursive: true });
  await writeFile(resolve(dist, 'index.html'), html);
  await writeFile(resolve(dist, 'ORBIT星轨简历_商业版.html'), html);
  await writeFile(resolve(PROJECT_ROOT, 'ORBIT星轨简历_商业版.html'), html);
  console.log(`Built dist/index.html, dist/ORBIT星轨简历_商业版.html and ORBIT星轨简历_商业版.html (${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB).`);
}
