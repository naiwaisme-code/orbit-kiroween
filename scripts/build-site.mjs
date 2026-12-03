// 把三个应用都做成静态站点，放进一个文件夹（默认 site/），可以直接放到 GitHub Pages：
//   site/index.html                 三个应用的入口页（只有相对链接）
//   site/personal-shelf/index.html  + share.jpg
//   site/gift-unwrap/index.html     + share.jpg
//   site/orbit-play/index.html      + share.jpg (the third app, with the play layer)
// 用法：node scripts/build-site.mjs [--out <dir>]
// 环境变量：ORBIT_REPO_URL（源码链接）、ORBIT_SITE_URL（站点地址，分享图写成绝对地址）。没有给就用占位符和相对地址。
// 每个应用都经过 scripts/build.mjs（内联脚本语法检查在那里）。不写 ORBIT_US.html、中国版根文件和 dist/。
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_IDS, SPINOFF_IDS, loadApp } from '../server/apps.mjs';
import { sourceUrl } from '../server/app-patches.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const oi = process.argv.indexOf('--out');
const out = resolve(oi >= 0 ? process.argv[oi + 1] : resolve(ROOT, 'site'));
const repoUrl = process.env.ORBIT_REPO_URL || '';
const siteUrl = process.env.ORBIT_SITE_URL || '';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

await mkdir(out, { recursive: true });
const apps = [];
const SITE_IDS = [...APP_IDS, ...SPINOFF_IDS];
for (const id of SITE_IDS) {
  const args = [resolve(ROOT, 'scripts/build.mjs'), '--app', id, '--static', '--out', resolve(out, id)];
  if (repoUrl) args.push('--repo-url', repoUrl);
  if (siteUrl) args.push('--site-url', siteUrl);
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  apps.push(await loadApp(id));
}

const source = sourceUrl(repoUrl);
const cards = apps.map((a) => `    <li><a href="./${esc(a.id)}/">${esc(a.name)}</a><p>${esc(a.purpose)}</p></li>`).join('\n');
const index = `<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ORBIT: one template, three apps</title>
<meta name="description" content="ORBIT is a starter template for 3D memory shelves. These are the three apps built from it. All three run in your browser with no server; publishing and payment are not part of this demo.">
<style>
  body { margin: 0; font: 16px/1.6 system-ui, sans-serif; color: #1d1d2b; background: linear-gradient(145deg, #fffdfb, #f5efff); min-height: 100vh; display: grid; place-items: center; }
  main { width: min(560px, 92vw); padding: 32px 0; }
  h1 { font-size: 28px; line-height: 1.2; margin: 0 0 8px; }
  ul { list-style: none; padding: 0; display: grid; gap: 14px; }
  li { background: #fff; border-radius: 18px; padding: 16px 18px; box-shadow: 0 8px 30px #32204c22; }
  li a { font-size: 20px; font-weight: 800; color: #5a3d85; }
  li p { margin: 6px 0 0; font-size: 14px; color: #44445a; }
  small { color: #5a3d85; }
</style>
</head>
<body>
<main>
  <h1>ORBIT: one template, three apps</h1>
  <p>One starter template, three apps built from it: a personal shelf, a gift that opens like a present, and a shelf that plays back. All three run in your browser. In this demo no payment is taken and nothing is sent to a server.</p>
  <ul>
${cards}
  </ul>
  <p><small><a href="${esc(source)}" target="_blank" rel="noopener">Source code (MIT)</a></small></p>
</main>
</body>
</html>
`;
await writeFile(resolve(out, 'index.html'), index);
console.log('Built site into ' + out + ': index.html, ' + SITE_IDS.map((id) => id + '/').join(', '));
