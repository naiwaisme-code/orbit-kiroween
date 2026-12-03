import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILD = join(ROOT, 'scripts/build.mjs');
const run = (args, extra = {}) => spawnSync(process.execPath, [BUILD, ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...extra } });
const tracked = () => execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT, encoding: 'utf8' });

test('build --app writes only its folder (index.html and share.jpg), and no tracked file changes', async () => {
  const out = await mkdtemp(join(tmpdir(), 'orbit-app-'));
  const before = tracked();
  const r = run(['--app', 'gift-unwrap', '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual((await readdir(out)).sort(), ['index.html', 'share.jpg']);
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /<title>ORBIT Gift Unwrap<\/title>/);
  assert.ok((await stat(join(out, 'share.jpg'))).size > 1000);
  assert.equal(tracked(), before, 'ORBIT_US.html, the CN root file and dist/ were not touched');
});

test('build --app: --static needs --app, --app needs --out, an unknown app fails', async () => {
  assert.notEqual(run(['--static']).status, 0);
  assert.match(run(['--static']).stderr, /--static needs --app/);
  assert.match(run(['--app', 'gift-unwrap']).stderr, /--app needs --out/);
  assert.match(run(['--app', 'nope', '--out', tmpdir()]).stderr, /Unknown app "nope"/);
});

test('build --app --check writes nothing and passes for both apps', () => {
  const before = tracked();
  for (const id of ['personal-shelf', 'gift-unwrap']) {
    const r = run(['--app', id, '--check']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Checked \d+ inline script/);
  }
  assert.equal(tracked(), before);
});

const SITE = join(ROOT, 'scripts/build-site.mjs');
async function tree(dir, prefix = '') {
  const out = [];
  for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('._')) continue;
    if (e.isDirectory()) out.push(...await tree(join(dir, e.name), prefix + e.name + '/'));
    else out.push(prefix + e.name);
  }
  return out;
}

test('build:site builds all three apps into one folder with relative links and absolute share images', async () => {
  const out = await mkdtemp(join(tmpdir(), 'orbit-site-'));
  const before = tracked();
  const r = spawnSync(process.execPath, [SITE, '--out', out], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ORBIT_REPO_URL: 'https://github.com/owner/orbit', ORBIT_SITE_URL: 'https://owner.github.io/orbit/' } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(await tree(out), ['gift-unwrap/index.html', 'gift-unwrap/share.jpg', 'index.html', 'orbit-play/index.html', 'orbit-play/share.jpg', 'personal-shelf/index.html', 'personal-shelf/share.jpg']);
  const index = await readFile(join(out, 'index.html'), 'utf8');
  assert.ok(index.includes('href="./personal-shelf/"') && index.includes('href="./gift-unwrap/"') && index.includes('href="./orbit-play/"'));
  assert.deepEqual([...index.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]), [], 'no absolute-path link');
  assert.ok(index.includes('href="https://github.com/owner/orbit"') && index.includes('Source code (MIT)'));
  assert.equal(/Apple Pay|Google Pay|Stripe|iMessage/.test(index), false);
  const shelf = await readFile(join(out, 'personal-shelf/index.html'), 'utf8');
  assert.ok(shelf.includes('<meta property="og:image" content="https://owner.github.io/orbit/personal-shelf/share.jpg">'));
  assert.ok(shelf.includes('const HOSTED = /^https?:$/.test(location.protocol) && !FEATURES.static;'));
  assert.ok(shelf.includes('href="https://github.com/owner/orbit"'));
  assert.equal(tracked(), before, 'no tracked file changed (ORBIT_US.html, the CN root file, dist/)');
});

test('build:site without addresses uses the placeholder and relative share images', async () => {
  const out = await mkdtemp(join(tmpdir(), 'orbit-site-'));
  const env = { ...process.env, ORBIT_REPO_URL: '', ORBIT_SITE_URL: '' };
  const r = spawnSync(process.execPath, [SITE, '--out', out], { cwd: ROOT, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  const g = await readFile(join(out, 'gift-unwrap/index.html'), 'utf8');
  assert.ok(g.includes('<meta property="og:image" content="share.jpg">'));
  assert.ok(g.includes('<a href="REPO_URL"'));
});

test('package.json has the site commands and .gitignore keeps site/ out', async () => {
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['build:site'], 'node scripts/build-site.mjs');
  assert.equal(pkg.scripts['check:static'], 'node scripts/check-static.mjs site');
  assert.match(await readFile(join(ROOT, '.gitignore'), 'utf8'), /^site\/$/m);
});

test('workflow: runs the same local command, sets the two addresses, needs no secret', async () => {
  const yml = await readFile(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  assert.ok(yml.includes('run: npm run build:site'));
  assert.ok(yml.includes('actions/upload-pages-artifact@v3') && yml.includes('path: site'));
  assert.ok(yml.includes('actions/deploy-pages@v4'));
  assert.ok(/node-version: 22\b/.test(yml));
  assert.ok(yml.includes('ORBIT_REPO_URL: ${{ github.server_url }}/${{ github.repository }}'));
  assert.ok(yml.includes('ORBIT_SITE_URL: https://${{ github.repository_owner }}.github.io/${{ github.event.repository.name }}/'));
  assert.match(yml, /permissions:\n  contents: read\n  pages: write\n  id-token: write/);
  assert.equal(/secrets\./.test(yml), false, 'no secret');
  assert.equal(/\t/.test(yml), false, 'no tab characters in the YAML');
});

test('check-static: the script parses and --list prints the checks for both apps without Chrome', () => {
  const script = join(ROOT, 'scripts/check-static.mjs');
  const syntax = spawnSync(process.execPath, ['--check', script], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);
  const r = spawnSync(process.execPath, [script, '--list'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, CHROME: '/nonexistent' } });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines.length, 14);
  for (const id of ['personal-shelf', 'gift-unwrap']) {
    assert.ok(lines.includes(id + ': the page title is the app title'));
    assert.ok(lines.includes(id + ': first screen shows the welcome card of this app'));
    assert.ok(lines.includes(id + ': no script or console error'));
    assert.ok(lines.includes(id + ': no request to /api'));
  }
});
