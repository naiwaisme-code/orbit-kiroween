// Shared input helpers: let the GL viewport and the target move into place before dispatching a real press.
export function roomQA(p) {
  const q = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen, ...' + JSON.stringify(args) + ')');
  const frame = () => q(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const wait = async (read, timeout = 20000) => {
    const end = Date.now() + timeout;
    do {
      const v = await read();
      if (v) return v;
      await p.sleep(75);
    } while (Date.now() < end);
    return null;
  };
  const check = (ok, label, detail = '') => {
    if (!p.assert(!!ok, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return ok;
  };
  const boot = async () => {
    const prev = await p.eval('performance.timeOrigin');
    await p.goto('/', 0);
    if (!await wait(() => q((L, prev) => performance.timeOrigin !== prev && !!L?.qa.photo && !!L?.qa.visitors.state().drawn && L.itemCells().length > 0, prev), 35000)) throw Error('Room did not load its Night Door');
    const saved = await q(() => Object.fromEntries(Object.entries(localStorage)));
    await q(L => {
      document.querySelector('#onboardSkip')?.click();
      L.qa.tempers.auto(false);
      L.qa.tempers.clear();
      L.companions(false);
      const trace = window.roomInput = { n: 0, down: null, hold: 0, award: [], flash: 0 };
      window.addEventListener('pointerdown', () => { trace.down = performance.now(); }, true);
      window.addEventListener('pointerup', () => {
        if (trace.down !== null) {
          trace.hold = performance.now() - trace.down;
          trace.n++;
          trace.down = null;
        }
      }, true);
      L.on('sticker', (id, fresh) => trace.award.push([id, fresh]), 'always');
      new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1 && n.matches('.shelfie-flash')) trace.flash++; }).observe(L.layer(), { childList: true, subtree: true });
    });
    await wait(() => q(L => L.calm()));
    return saved;
  };
  const at = async (read, label) => {
    let old;
    const pt = await wait(async () => {
      await frame();
      const next = await read();
      const ok = next && old && Math.hypot(next.x - old.x, next.y - old.y) < 2;
      old = next;
      return ok && next;
    });
    if (!pt) throw Error('Unreachable input target: ' + label);
    return pt;
  };
  const button = async (selector, words) => {
    const pt = await at(() => q((L, selector, words) => {
      const b = [...document.querySelectorAll(selector)].find(e => !words || e.textContent.includes(words));
      if (!b || b.disabled || b.closest('[hidden]')) return null;
      if (b.closest('.lumen-panel')) b.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return b.contains(document.elementFromPoint(x, y)) && { x, y };
    }, selector, words || ''), selector);
    await p.tap(pt.x, pt.y);
  };
  const tap = async (read, accepted, label) => {
    for (let i = 0; i < 4; i++) {
      const pt = await at(read, label), n = await q(() => window.roomInput.n);
      await p.tap(pt.x, pt.y);
      if (await wait(accepted, 1800)) return true;
      const t = await q(() => ({ n: window.roomInput.n, hold: window.roomInput.hold }));
      if (t.n <= n || t.hold < 600) return false;
      p.log('Measured ' + Math.round(t.hold) + ' ms on ' + label + '; repeating the press.');
    }
    return false;
  };
  const restore = saved => q((L, saved) => {
    L.cam.release();
    for (const k of Object.keys(localStorage)) if (!(k in saved)) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  }, saved);
  return { q, wait, frame, check, boot, button, tap, restore };
}
export default async function shelfie(p) {
  const { q, wait, frame, check, boot, button, tap, restore } = roomQA(p);
  const saved = await boot();
  const phone = await q(L => L.phone()), reduced = await q(L => L.reduced());
  const state = () => q(L => L.qa.photo.state());
  const enter = async () => {
    if (phone) {
      await button('#btnMore');
      await button('.lumen-more-acts button', 'Shelfie');
    } else await button('#btnShelfie');
    check(await wait(state), phone ? 'a real More-menu tap enters Shelfie' : 'a real toolbar tap enters Shelfie');
  };
  const select = async name => {
    await q((L, name) => {
      const b = document.querySelector('.shelfie-frames');
      b.value = name;
      b.dispatchEvent(new Event('change', { bubbles: true }));
    }, name);
    await frame();
  };
  const depth = async n => {
    await q((L, n) => {
      const b = document.querySelector('.shelfie-depth');
      b.value = n;
      b.dispatchEvent(new Event('input', { bubbles: true }));
    }, n);
  };
  const capture = async name => {
    await select(name);
    await button('.shelfie-shutter');
    const result = await wait(() => q(L => {
      const img = document.querySelector('.shelfie-developed img');
      return img?.complete && img.naturalWidth && L.qa.photo.last();
    }), 28000);
    const expected = phone ? [1080, 1350] : [1600, 1200];
    check(result && result.frame === name && result.w === expected[0] && result.h === expected[1] && result.bytes > 16000, name + ' exports a full-resolution PNG', result);
    return result;
  };
  const back = async () => {
    await button('.shelfie-actions button[aria-label="Back to camera"]');
    await wait(() => q(L => !L.qa.photo.state().preview));
  };
  try {
    await enter();
    const hidden = () => q(L => L.locked('photo') && ['.mast', '.tools', '.index', '.showcase-rail', '.demo-badge', '.labels', '.hint', '.tip', '.fx', '#card'].every(s => {
      const el = document.querySelector(s); if (!el) return true;
      const css = getComputedStyle(el); return css.visibility === 'hidden' && css.opacity === '0';
    }));
    check(await wait(hidden), 'the photo lock hides the page chrome and nested shelf labels');
    await p.shot('photo-bar');
    const baseline = await state(), size = await q(() => ({ w: innerWidth, h: innerHeight }));
    await p.drag(size.w * .40, size.h * .44, size.w * .60, size.h * .51, 6);
    check(await wait(async () => Math.abs((await state()).camera.yaw - baseline.camera.yaw) > .12), 'a real drag orbits the camera');
    const d = (await state()).camera.dist;
    await p.key('+');
    const z = (await state()).camera.dist;
    await p.key('-');
    check(z < d && Math.abs((await state()).camera.dist - d) < .01, 'plus and minus zoom in and out');
    const wheel = await q(L => {
      const input = document.querySelector('.shelfie-input');
      input.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
      const zoomed = L.qa.photo.state().camera.dist;
      input.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
      return zoomed;
    });
    check(wheel < d && Math.abs((await state()).camera.dist - d) < .01, 'wheel input changes the zoom within its limits');
    const x = (await state()).camera.x;
    await p.key('ArrowRight');
    check((await state()).camera.x > x, 'arrow keys pan');
    await p.key('ArrowLeft');
    const id = await q(L => {
      const cells = L.itemCells().map(c => ({ c, r: L.cellRect(c) })).filter(v => v.r).sort((a, b) => Math.hypot(a.r.x + a.r.w / 2 - innerWidth / 2, a.r.y + a.r.h / 2 - innerHeight * .46) - Math.hypot(b.r.x + b.r.w / 2 - innerWidth / 2, b.r.y + b.r.h / 2 - innerHeight * .46));
      return cells[0].c.it.data.id;
    });
    const readTarget = () => q((L, id) => {
      const c = L.itemById(id).cell, r = L.cellRect(c);
      if (!r) return null;
      const x = r.x + r.w / 2, y = r.y + r.h * .45;
      return document.elementFromPoint(x, y)?.matches('.shelfie-input') && { x, y };
    }, id);
    check(await tap(readTarget, () => q((L, id) => L.qa.photo.state()?.focus === id, id), id), 'a real ornament tap sets the focus and moves the camera');
    const own = (await state()).caption;
    await button('.shelfie-roll');
    check((await state()).caption !== own, 'the dice rolls a new caption');
    const unique = await q(L => {
      const a = [L.qa.photo.state().caption];
      for (let i = 0; i < 28; i++) {
        document.querySelector('.shelfie-roll').click();
        a.push(L.qa.photo.state().caption);
      }
      return new Set(a).size;
    });
    check(unique === 29, 'the remaining caption deck has no repeated caption', unique);
    await q(L => {
      const snap = L.snap;
      L.snap = (...args) => {
        window.lastSharp = snap(...args);
        return window.lastSharp;
      };
      window.savedDownloads = [];
      document.addEventListener('click', e => {
        const a = e.target.closest('.shelfie-save');
        if (a) {
          e.preventDefault();
          window.savedDownloads.push(a.download);
        }
      }, true);
    });
    const compare = () => q(() => {
      const img = document.querySelector('.shelfie-developed img'), src = window.lastSharp, W = src.width, H = src.height;
      const pixels = node => {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d');
        g.drawImage(node, 0, 0, W, H);
        return g.getImageData(0, 0, W, H).data;
      };
      const a = pixels(src), b = pixels(img);
      let max = 0, sa = 0, sb = 0, c = 0, near = 0, nc = 0;
      const p = window.__lumen, st = p.qa.photo.state(), it = p.itemById(st.focus), t = p.toScreen(it.ctr[0], it.ctr[1], it.ctr[2]), scale = Math.min(innerWidth / src.width, innerHeight / src.height);
      const fx = (t.x - (innerWidth - src.width * scale) / 2) / (src.width * scale), fy = (t.y - (innerHeight - src.height * scale) / 2) / (src.height * scale);
      for (let y = 3; y < H - 3; y += 4)for (let x = 3; x < W - 3; x += 4) {
        const i = (y * W + x) * 4, gap = Math.hypot((x / W - fx) * W / H, y / H - fy);
        const diff = Math.abs(a[i + 1] - b[i + 1]);
        max = Math.max(max, diff);
        if (gap < .055) {
          near += diff;
          nc++;
        }
        if (gap > .39) {
          sa += Math.abs(a[i + 1] - a[i + 5]);
          sb += Math.abs(b[i + 1] - b[i + 5]);
          c++;
        }
      }
      return { max, ratio: sb / Math.max(1, sa), near: near / Math.max(1, nc), farSamples: c, nearSamples: nc };
    });
    const frames = ['Polaroid', 'Film strip', 'CCTV', 'Museum plaque', 'Magazine cover', 'Plain'];
    for (const mode of frames) {
      if (mode === 'Plain') {
        await depth(0);
        check((await state()).depth === 0, 'the Depth slider reaches zero');
      }
      await capture(mode);
      if (mode === 'Polaroid') {
        const info = await q(async () => {
          const a = document.querySelector('.shelfie-save'), blob = await (await fetch(a.href)).blob();
          return { mime: blob.type, sig: [...new Uint8Array(await blob.slice(0, 8).arrayBuffer())], share: !!navigator.canShare?.({ files: [new File([blob], a.download, { type: blob.type })] }), shown: [...document.querySelectorAll('.shelfie-actions button')].some(b => b.textContent === 'Share') };
        });
        check(info.mime === 'image/png' && info.sig.join(',') === '137,80,78,71,13,10,26,10' && info.share === info.shown, 'the export has the PNG signature and Share follows file capability', info);
        await button('.shelfie-save');
        check(await q(() => /^orbit-shelfie-\d{8}-\d{4}\.png$/.test(window.savedDownloads[0])), 'Save PNG provides the dated file name without writing a download');
      }
      if (['CCTV', 'Museum plaque', 'Magazine cover'].includes(mode)) await p.shot('export-' + mode.toLowerCase().replaceAll(' ', '-'));
      if (mode === 'Plain') {
        const noBlur = await compare();
        check(noBlur.max < 3, 'zero depth preserves source pixels', noBlur);
      }
      await back();
    }
    await depth(100);
    check((await state()).depth === 1, 'the Depth slider reaches its maximum');
    await capture('Plain');
    const softened = await compare();
    check(softened.ratio < .84 && softened.near < 5 && softened.nearSamples > 15 && softened.farSamples > 1000, 'full depth leaves the focused cubby sharp and measurably softens distant pixels', softened);
    await p.shot('focus-depth');
    await back();
    check(await q(() => window.roomInput.award.filter(([id]) => id === 'say-cheese').length === 1), 'only the first photo earns Say Cheese');
    check(await q((L, r) => r ? window.roomInput.flash === 0 : window.roomInput.flash >= 6, reduced), reduced ? 'reduced motion takes photos without a flash' : 'the shutter flashes at normal motion');
    await p.key('Escape');
    check(await wait(() => q(L => !L.locked('photo') && !L.qa.photo.state() && !L.cam.goal.on && getComputedStyle(document.querySelector('.tools')).visibility !== 'hidden')), 'Escape restores the room, camera and toolbar');
    await q(L => L.qa.tempers.swap('prop-mug', 'prop-key'));
    await enter();
    const loose = await capture('Polaroid');
    check(loose.caption === 'Something in this photo is in the wrong cubby.', 'a loose troublemaker supplies the photo caption');
    await p.key('Escape');
    await q(L => L.qa.tempers.clear());
    await q(() => window.__orbitStats.setScene('galaxy'));
    await enter();
    check(await q(() => window.__orbit.SCENE.name === 'shelf'), 'entering from the galaxy switches the camera to the shelf');
    await q(() => window.__orbitStats.setScene('galaxy'));
    check(await wait(() => q(L => !L.locked('photo') && !document.querySelector('.shelfie-root'))), 'a scene switch releases photo mode');
    await q(() => window.__orbitStats.setScene('shelf'));
    await button('#btnArcade');
    await button('.shelfie-arcade');
    check(await wait(state), 'the arcade Shelfie mode button opens the camera');
    await p.resize(phone ? 1024 : 390, phone ? 720 : 844, !phone);
    check(await wait(() => q(L => !L.locked('photo') && !L.qa.photo.state())), 'a real shelf rebuild releases photo mode');
  } finally {
    if (await state()) await p.key('Escape');
    await restore(saved);
  }
}
