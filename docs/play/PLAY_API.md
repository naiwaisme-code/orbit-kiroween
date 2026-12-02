# ORBIT Play: how the play layer fits together

ORBIT Play is the third app built from the ORBIT template: the same pastel cabinet with a play layer on top. The cabinet look (renderer, dotted wallpaper,
glossy toy ornaments) stays exactly as it is. The play layer makes the things inside misbehave.

## Build and run

```bash
node scripts/build.mjs --app orbit-play --out site/orbit-play --static
node scripts/play-qa.mjs --site site/orbit-play --steps qa/<feature>.mjs --out shots [--pin 1] [--w 390 --h 844 --mobile]
```

- The build is a single offline HTML file (about 7 MB). It fails if any inline script has a syntax error.
- Never write a closing script tag (`<` + `/script>`) anywhere in a play file, not even in a comment.
- `play-qa.mjs` serves the folder on 127.0.0.1, opens headless Chrome (software WebGL), runs your step file and
  checks "no page errors" and "no remote requests" at the end. At most 3 Chrome runs happen at once (they are
  memory-hungry); the runner queues the rest by itself.
- `--pin <tier>` fixes the quality tier (0 best … 3 lowest) and exposes `window.__orbit`, `window.__orbitQA`,
  `window.__orbitStats` and `window.__lumen` (the LUMEN object). Frames in headless Chrome are slow, and the
  engine allows `dt` up to 0.3 s when pinned. Substep your physics (`LUMEN.stepDt`).
- Step file API: `p.goto(path, waitMs)`, `p.eval(expr)`, `p.click(sel)`, `p.tap(x, y)`, `p.drag(x0, y0, x1, y1, n)`,
  `p.key(key)`, `p.shot(name)`, `p.sleep(ms)`, `p.assert(ok, label, detail)`. See `qa/core.mjs`.

## Files

| File | What |
| --- | --- |
| `apps/orbit-play/app.json` | app config: brand, companions on, the list of play CSS/JS files, the 5 Hi3D props |
| `apps/orbit-play/play-core.js` | core: hook bus, props, characters, UI kit, stickers, result card, arcade shell |
| `apps/orbit-play/play-*.js` | one feature each: tempers, micro, galaxy, clean, visitors, photo, stickers, secret, gift, and the nine arcade games td, run, cat, match, jar, claw, spot, poker, duo |
| `apps/orbit-play/play.css` | core styles. Modules add their own CSS with `LUMEN.style(css)` |
| `src/index.html` | the engine and page template. Play code is pasted into its closure right before `boot()` |

Each feature module is wrapped by the build in `(() => { try { … } catch … })();`. Inside it you can use every
engine function and constant directly (`WORLD`, `STATE`, `SC`, `CAM`, `R`, `SH`, `gBox`, `project`, `goItem`,
`el`, `toast` …) plus `LUMEN`. Nothing you declare leaks to other modules. Reassigning an engine function
(`goItem = …`) changes it for everyone: do not do that.

## Coordinates

- Units are cabinet units. x to the right, y up, z toward the viewer. The cabinet front plane is `z = SH.D` (0.92).
- `SH`: cubby width `W` 1.50, height `H` 1.46, depth `D` 0.92, divider `TD` 0.09, board thickness `TB` 0.24,
  column pitch `PX` 1.59, row pitch `PY` 1.70.
- `WORLD.shelf` (= `LUMEN.S()`): `cols`, `rows`, `cells`, `GW`, `GH`, `left`, `right`, `top`, `bottom` (top of the
  round stage in front of the cabinet), `stageR`, `side` (wide layout).
- A cell: `kind` ('item' | 'head' | 'spare' | 'decor'), `c`/`r` (column/row, row 0 at the top), `cx` (centre x),
  `x0`, `w`, `yf` (the board top the ornament stands on), `it` (the item, for 'item' cells), `si` (section).
- An item (`WORLD.items[gi]`): `gi`, `data` (content: `id`, `title`, `summary`, `date`, `media` …), `sec`, `cell`,
  `form`, `M` (model matrix, origin at the base), `ctr` (centre), `scale`, `bounds` ([centre height, radius]),
  `take` (0 on the shelf … 1 in the hand), `hover`.
- Ornaments stand at `[c.cx, c.yf, 0.40]` (`LUMEN.cellBase(c)`), about 1 unit tall.
- The shelf is rebuilt (new item objects, new cells, other column count) when the window changes shape.
  Keep your own state by `item.data.id`, never by `gi` or cell. The 'built' hook tells you it happened.

## Hooks

`LUMEN.on(hook, fn, owner)`. `owner` is `'room'` (cabinet features: they pause while a game runs),
a game id (runs only while that game is active), or `'always'` (core only).

| Hook | Called | Return |
| --- | --- | --- |
| `boot()` | once at page start | |
| `built()` | after the world is (re)built | |
| `shelf(dt, st)` | every frame in the shelf scene, before items are placed | |
| `frame(dt)` | every frame after rendering (good for DOM) | |
| `place(it, t)` | per item per frame | `[dx, dy, dz, roll, yaw]` or nothing; all hooks add up; fades out while the item is held |
| `drawItem(it, t)` | per item when drawn | `true` = I drew it (or hid it), skip the default |
| `emit(B, t)` | shelf scene, after the cabinet and items; draw extra 3D things here | |
| `emitGalaxy(B, t)` | galaxy scene, at the end | |
| `galaxyItem(it, dt)` | galaxy, per item after its orbit position `it.pos` is set; you may change `it.pos` | |
| `tapItem(gi)` | a tap on an item cubby in the shelf | `true` = handled, do not open it |
| `tap(x, y, scene)` | any tap on the 3D stage, before the page handles it | `true` = handled |
| `grab(x, y)` | galaxy pointer down | `{ drag(x, y), drop(x, y, moved) }` to own this drag |
| `cell(c, goal)` | per cell per frame | new brightness goal (1 normal, 0.5 dim) |
| `pointer(type, x, y, e)` | game only: 'down' / 'move' / 'up' / 'cancel' from the full-screen game input layer | |
| `key(type, key, e)` | game only: 'down' / 'up' | |
| `gameStart(id)`, `gameEnd(id)`, `sticker(id, fresh)`, `propsReady()`, `arcadeOpen(panel)` | events | |

A hook that throws is switched off and logged once (`[lumen] … failed`), and the QA run fails on that log.

## Drawing (engine primitives)

Inside an `emit` hook, or any time during emission, set `EP` to a parent matrix (or `null` for world space):

```js
const { box, cyl, sph, tor, star, cap, gem, charm, C, PAL, NONE, FELT, METAL, MATTE } = LUMEN.g;
EP = null;
sph(x, y, z, rx, ry, rz, C('#B9B6CC', 0.3), null, FELT);           // felt dust bunny body
box(x, y, z, hx, hy, hz, radius, C('#FFD27F', 1), NONE, METAL);     // brass box
cyl(x, y, z, r, halfH, bevel, taper, colour, null, NONE, rx, ry, rz);
star(x, y, z, size, colour, LUMEN.g.glow(1.2));                     // glowing star
charm('donut', x, y, z, size, colA, colB, rx, ry, holo);           // the shelf's toy charms
```

`C(hex, gloss)`; materials: `NONE`, `FELT` (fuzzy), `METAL`, `MATTE`; emission: `LUMEN.g.glow(k)`.
Things emitted in `emit` cast shadows. Keep counts sane (a few hundred primitives is fine).

Hi3D models: `LUMEN.propIds()` → `['prop-boat','prop-key','prop-mitten','prop-mug','prop-seedling']`,
`LUMEN.drawPropAt(id, x, y, z, yaw, scale, roll, pitch)` (origin at the model's base, already sized to
`LUMEN.propHeight(id)`), `LUMEN.drawProp(id, matrix)`. They do not cast shadows.

Felt characters (the original cat and girl): `const c = LUMEN.char.make('girl' | 'cat')`, then set `c.p` (feet),
`c.fwd` (unit facing vector), `c.s` (scale; 0.5 is cubby sized), `c.walk` (0…1), advance `c.ph` for the walk
cycle, `c.happy`, `c.reach`; draw with `LUMEN.char.draw(c)` inside `emit`. `LUMEN.companions(false)` hides the
two that wander on the stage (the shell turns them back on after a game).

## Helpers

- World: `LUMEN.items()`, `item(gi)`, `itemById(id)`, `itemCells()`, `cells(kind)`, `cellBase(c)`, `cellMid(c)`,
  `floorY()`, `toScreen(x, y, z)` → `{ ok, x, y, w }`, `pxPerUnit(w)`, `cellRect(c)` → screen rect,
  `onScreen(x, y, z, pad)`, `groundAt(sx, sy)` (screen → cabinet front plane).
- State: `inRoom()`, `calm()` (in the room, no lock, no panel), `lock(name)` / `unlock(name)` / `locked()`,
  `looking()` (`STATE.mode`), `open(gi)` (really open an item), `back()`.
- Camera (shelf): `LUMEN.cam.set(x, y, dist)`, `cam.snap()`, `cam.fitShelf()`, `cam.release()`.
- Night: `LUMEN.exposure(0.5)` (1 is normal; the shell resets it).
- UI: `say(target, text, { who, ms, tone: 'sass' })` (target = item, `[x,y,z]` or a function), `shout(text, { sub, small, ms })`,
  `ruleCard(text, rect, { sub })` (returns a node with `.close()`), `panel({ eyebrow, title, body, actions, wide })`,
  `choose({ title, options: [{ id, title, text, icon }] })` → Promise, `toast(text)`, `style(css)`, `layer()`
  (the overlay element above the stage).
- Stickers: `LUMEN.stickers.award(id, { name, emoji, color, from })` → true if new; `has(id)`, `count()`, `all()`.
- Sound (silent unless the visitor turned sound on): `LUMEN.sfx('pop'|'tick'|'place'|'jump'|'coin'|'bonk'|'splat'|'squeak'|'boing'|'zap'|'win'|'lose')`.
- Random: `LUMEN.rng(seed)`, `pick(arr, r)`, `shuffle(arr, r)`, `hash(str)`. Easing: `LUMEN.ease.out/inOut/back/elastic`.
- Storage (this device): `LUMEN.store.get(key, fallback)`, `store.set(key, value)` (keys are prefixed `lumen.`).

## Arcade games

```js
LUMEN.arcade.register({
  id: 'run', name: 'Shelf Run', line: 'One sentence, absurd.', icon: '🏃', color: '#FF6FA8', unit: 'm', better: 'high',
  start(api) { /* set up; register nothing here, use hooks with owner 'run' declared at module load */ },
  stop() { /* clean up everything you changed in the world */ },
});
```

- `api.hud({ score: 120, lives: '♥♥♡' })`, `api.shout(text)`, `api.say(...)`, `api.paused()`, `api.bestScore`,
  `api.end({ score, unit, won, title, verdict, stats: [[label, value]] (max 3), stickers: [ids], post })`, `api.quit()`.
- `end()` saves the best score, waits ~0.9 s, shows the result card (`LUMEN.card`) and tears the game down.
- While a game runs: the page chrome is hidden, a transparent input layer covers the stage (use the `pointer`
  and `key` hooks), the page's own shortcuts are blocked, Esc pauses (`PLAY.busy` freezes the world).
- Register hooks once at module load with your game id as owner; they only run while your game is active.
- Put QA helpers on `LUMEN.qa.<id>` (for example `bot` autoplay, `state()`, `win()`, `lose()`).

## Round 2 additions (2026-12-02)

- **Public module APIs**: `LUMEN.api.<module> = { … }`. Core calls `LUMEN.api.tempers.stage()` once on a first
  visit (the opening "incident": the key hops out, the camera leans in on the Hi3D row). Check before calling:
  `LUMEN.api.x && LUMEN.api.x.y && LUMEN.api.x.y()`.
- **Settings**: `LUMEN.settings.get(k)` / `.set(k, v)` with `music`, `sound`, `cubbyGames`, `troublemakers`
  (all default on; `cubbyGames` is stored as `micro.off`). The `settings` hook fires on change. The ⋯ menu in the
  toolbar shows them; "Just let me look" on the welcome card turns cubby games and troublemakers off.
- **Music and sound** start on the visitor's first tap, click or key (browsers forbid sound before that) unless
  switched off; the choice is remembered. `LUMEN.qa.audio.state()` for tests.
- **Daily rounds**: register a game with `daily: true` and the arcade tile gets a "Daily #N" button. In a daily
  round `api.daily = { n, seed, date }` (use `seed` for your RNG so everyone gets the same round today); otherwise
  `api.daily` is null. Pass `grid` (a row of emoji, no spoilers) in `api.end({...})`; the card then shows
  "DAILY #N" and the post text becomes the Wordle-style share. `LUMEN.daily.number()`, `.seed(id)`,
  `.result(id)`, `.streak(id)`, `.record(id, res)`, `.share(game, res)`.
- **Result card**: titles wrap to two lines and shrink before they are cut; "Again (R)" is the main button and
  the R key replays while the card is open; phones get a native Share button.
- **Hooks**: `drawCell(c, t)` for non-item cells (return true when you drew it; core turns the first spare
  cubby into a tiny arcade machine that opens the arcade); `giftSteps(steps, g)` may return a new list of gift
  step names, and `giftStage(name, g, i)` builds the element for a step the page does not know (see
  `giftGo` in `src/index.html`; call `giftGo(i + 1)` to move on).
- **QA runner**: `--init "<js>"` runs before the page (for example `window.__lumenStage = true` to let the
  first-visit staging run in a test; it is skipped in QA otherwise), `p.resize(w, h, mobile)`, `--reduced`.
  `p.drag(x0, y0, x1, y1, n, whileHeld)`: the optional async `whileHeld()` runs after the last move while the
  button is still down (take a mid-gesture shot or check there); the release always follows, even if it throws.
- **Module buttons**: `LUMEN.tools.add({ id, icon, label, aria, run })` puts a pill in the toolbar just before ⋯
  on desktop; on phones the pill stays out of the bar and the ⋯ menu lists it. Call it once at module load.
- The arcade panel title counts the registered games ("Six tiny games starring your stuff.").

## Result cards

`LUMEN.card({ game, title, score, unit, verdict, stats, stickers, replay })` opens the page's own poster dialog
with a 1080×1350 PNG (a snapshot of the room, the score, the absurd verdict), a "Copy post text" button and
"Play again". Use it for non-arcade wins too if it is fun.

## Copy rules

Public text is short English, deadpan and absurd, and must be funny with the sound off. Demo people and memories are
fictional. Payments do not exist in this app.
