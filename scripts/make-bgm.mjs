// 生成内置背景音乐（原创旋律，纯代码合成，无任何采样或第三方版权素材）。
// 用法：node scripts/make-bgm.mjs  （需要本机有 ffmpeg，把 WAV 压成 mp3）
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../content/bgm');
const SR = 32000;
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI 音高 → 频率

function render(seconds, voices) {
  const buf = new Float32Array(Math.round(seconds * SR));
  for (const v of voices) {
    const start = Math.round(v.t * SR), len = Math.round(v.d * SR), f = hz(v.n), amp = v.a || 0.2;
    for (let i = 0; i < len && start + i < buf.length; i++) {
      const t = i / SR;
      let env;
      if (v.kind === 'bell') env = Math.exp(-t * (v.decay || 3)) * Math.min(1, t * 400);
      else env = Math.min(1, t / (v.att || 0.4)) * Math.min(1, (v.d - t) / (v.rel || 0.8));
      let s;
      if (v.kind === 'bell') s = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t * 6) + 0.18 * Math.sin(2 * Math.PI * f * 5.4 * t) * Math.exp(-t * 10);
      else if (v.kind === 'thump') s = Math.sin(2 * Math.PI * (f * (1 + 2 * Math.exp(-t * 30))) * t);
      else s = Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t) + 0.08 * Math.sin(2 * Math.PI * f * 3 * t);
      buf[start + i] += s * env * amp;
    }
  }
  let peak = 0; for (const x of buf) peak = Math.max(peak, Math.abs(x));
  const k = 0.85 / (peak || 1), fade = SR * 2.5;
  for (let i = 0; i < buf.length; i++) { buf[i] *= k * Math.min(1, i / (SR * 1.5), (buf.length - i) / fade); }
  return buf;
}
function wav(buf) {
  const data = Buffer.alloc(buf.length * 2);
  buf.forEach((x, i) => data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
// 和弦进行 + 旋律（原创）
const C = [60, 64, 67], Am = [57, 60, 64], F = [53, 57, 60], G = [55, 59, 62], Em = [52, 55, 59];
const tracks = {
  'music-box': { title: '生日八音盒', seconds: 40, build() {
    const v = [], mel = [72, 76, 79, 76, 77, 76, 74, 72, 74, 76, 72, 67, 69, 72, 74, 72, 76, 79, 81, 79, 77, 76, 74, 76];
    for (let r = 0; r < 3; r++) mel.forEach((n, i) => v.push({ kind: 'bell', n, t: r * 12.5 + i * 0.5, d: 2.2, a: 0.22, decay: 2.6 }));
    [C, Am, F, G].forEach((ch, i) => { for (let r = 0; r < 3; r++) ch.forEach((n) => v.push({ kind: 'bell', n: n - 12, t: r * 12.5 + i * 3, d: 3, a: 0.08, decay: 1.4 })); });
    return v;
  } },
  'evening-breeze': { title: '晚风钢琴', seconds: 44, build() {
    const v = [], prog = [F, C, Am, G, F, C, Em, Am];
    prog.forEach((ch, i) => { ch.forEach((n, j) => { v.push({ kind: 'bell', n: n, t: i * 5 + j * 0.42, d: 4.5, a: 0.13, decay: 1.1 }); v.push({ kind: 'bell', n: n + 12, t: i * 5 + 2.5 + j * 0.42, d: 3, a: 0.07, decay: 1.6 }); }); v.push({ kind: 'pad', n: ch[0] - 12, t: i * 5, d: 5.2, a: 0.07, att: 1, rel: 1.2 }); });
    return v;
  } },
  'heartbeat-stars': { title: '心跳与星光', seconds: 40, build() {
    const v = [];
    for (let t = 0.5; t < 39; t += 1.2) { v.push({ kind: 'thump', n: 38, t, d: 0.25, a: 0.5 }); v.push({ kind: 'thump', n: 38, t: t + 0.28, d: 0.22, a: 0.32 }); }
    const sparkle = [84, 88, 91, 86, 89, 93, 84, 91];
    for (let i = 0; i < 26; i++) v.push({ kind: 'bell', n: sparkle[i % sparkle.length], t: 1.3 + i * 1.45, d: 2, a: 0.06, decay: 2.2 });
    [Am, F, C, G].forEach((ch, i) => { for (let r = 0; r < 2; r++) ch.forEach((n) => v.push({ kind: 'pad', n, t: r * 20 + i * 5, d: 5.4, a: 0.05, att: 1.5, rel: 1.5 })); });
    return v;
  } },
};
mkdirSync(OUT, { recursive: true });
for (const [id, tr] of Object.entries(tracks)) {
  const tmp = resolve(OUT, id + '.wav');
  writeFileSync(tmp, wav(render(tr.seconds, tr.build())));
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-af', 'aecho=0.8:0.7:300:0.25', '-ac', '1', '-b:a', '40k', resolve(OUT, id + '.mp3')]);
  rmSync(tmp);
  console.log('built', id);
}
