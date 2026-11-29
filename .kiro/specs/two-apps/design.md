# Design: apps layer, static flag, site build

Design for `requirements.md` (R1 to R9). It reads the current code (`a332860`) and changes it as little as possible. Line numbers refer to `src/index.html` and `server/` at `a332860`.

## 1. How the build works today

- `server/assemble.mjs: assemble({ market })` loads the market (`server/market.mjs`), calls `localizeTemplate(src, market)` (market patches, then the 1,006-key translation, then the market slot `orbit-market`), fills the BGM and companion slots, loads `content/demo.en-US.json` (path from `market.demoPath`) with the media in `content/media/` inlined, and fills the `orbit-content` slot.
- `scripts/build.mjs` calls `assemble`, checks the inline scripts, and writes `dist/<market>/index.html` and `ORBIT_US.html` (US) or the CN root file.
- The page reads its market slot into `MARKET` (`src/index.html:1324-1329`): `FEATURES = MARKET.features`, merged with defaults, so any extra key in `features` reaches the page without a change to the template.
- `HOSTED` is `/^https?:$/.test(location.protocol)` (`:7562`). Every server call is behind it: `openPublish` (`:7636`), the payment code (`:7803`), my pages (`:7671`), `studioTogether` (`:9009`), the AI panel (`:9070`), the badge and `?ref=gift` link (`:7860`, `:8535`).
- The template list is `TEMPLATES` filtered by `.filter((x) => !x.flag || FEATURES[x.flag])` (`:8711`).
- The storage key hashes `location.pathname` (`:1318`, `STORE_PREFIX`).

## 2. The apps layer (R1, R2)

New files only, no change to market code:

```
apps/personal-shelf/app.json        id, name, purpose, title, description, templates[], shareImage
apps/personal-shelf/content.json    overlay for the demo content: settings, dropSections[]
apps/personal-shelf/patches.json    English-level find/replace list (same format as markets/us/patches.json)
apps/gift-unwrap/ ...               same three files
server/apps.mjs                     APP_IDS (separate list), loadApp(id), applyApp(html, app, opts), overlayContent(content, overlay)
```

- `APP_IDS = Object.freeze(['personal-shelf', 'gift-unwrap'])`. `loadApp` rejects unknown ids with the list of known ones (R1.2). `MARKET_IDS` and `loadMarket` are not touched (R1.4).
- Apps only exist on the US market (`app.json` has `"market": "us"`); `assemble` rejects `app` with any other market.
- `assemble(options)` gets one new optional step. When `options.app` is absent, the code path is skipped (R3.3). When present:
  1. `source = localizeTemplate(...)` as today (English text, market slot filled).
  2. `source = applyApp(source, app, { static, repoUrl })`: runs the app's patches and the shared patches below with the existing strict `applyPatches` (each `find` must match its expected count, so a source change fails the build loudly), then rewrites the market slot with `fillMarketSlot(source, { ...clientMarket(market), features: { ...features, static: true }, app: { id, name } })` (only `features.static` and `app` are new keys).
  3. The demo content is loaded as today, then `overlayContent` merges `content.json`: `settings` deep-merged, sections named in `dropSections` removed. No media is added.
- Patches work on the **built English text**, not on the Chinese source, so they are independent of `markets/us/patches.json` and need no new translation keys. They are applied after translation, so the i18n report (`npm run i18n:us`) is unaffected.

### Per-app patch content

| What | personal-shelf | gift-unwrap | How |
|---|---|---|---|
| `<title>`, description meta, share image meta | own | own | find `<title>ORBIT</title>` and the description meta; add `og:title`, `og:description`, `og:image` (relative `share.jpg`) |
| Welcome card eyebrow, headline, three steps, hook line | "your own 3D memory shelf" copy | keeps "Forgot a gift? Make one in 3 minutes and send it by text." | find the exact `<div class="onboard-card">` block text (lines 1225 to 1233 of the built page) |
| Template list | `resume`, `memorial` | `birthday`, `anniversary`, `confession`, `longdistance`, `holidays`, `graduation`, `mothersday` | one shared patch: `].filter((x) => !x.flag \|\| FEATURES[x.flag]);` becomes `].filter((x) => (!x.flag \|\| FEATURES[x.flag]) && (!FEATURES.templates \|\| FEATURES.templates.includes(x.id)));`; the list comes from `app.json` into the slot as `features.templates`. Without the key the filter is unchanged |
| Demo content | `world: shelf`, `gift.on: false`, drop the `gifts` section | `gift.on: true` | `content.json` overlay |

Known limit, stated honestly: the editor still has the gift controls for both apps (they are part of the shared template). `personal-shelf` does not show gift demo content or gift templates; it does not remove the gift switch.

## 3. The static flag (R4)

- A new CLI flag `--static` (and option `static: true`) puts `features.static = true` in the slot. It is off by default and only valid together with `--app`.
- Shared patch 1, `const HOSTED = /^https?:$/.test(location.protocol);` becomes `const HOSTED = /^https?:$/.test(location.protocol) && !FEATURES.static;`. With HOSTED false every guarded call site stays silent. This is the only change to logic; it lives in the app patch list, so `src/index.html` is not edited and the US and CN hashes cannot move (R3).
- Shared patch 2 (mock price screen), the `if (!HOSTED) { publishStatus(...); setPayButton(...); return; }` block in `openPublish` (`:7636-7640`) is replaced by static copy: status "Demo · no payment is taken. The full product publishes your page with its own link for $3, once, on a server." and the button label "Demo only: no payment". `#publishAmount` already starts at $3 (from the R6 patch). The benefits list line that names Apple Pay and Google Pay (built line 1271) is replaced by "Pay once. Your link never expires. Less than a greeting card." with a card or mobile wallet wording that has no brand (R4.5). The test label `#publishTest` stays hidden.
- Shared patch 3 (neutral messages), the shared-editing note (`:9009`) and the AI panel note (`:9070`) say "Not available in this demo." in static builds.
- "Send in Messages", "Share", recover, manage and "Make one for someone" only exist inside `showPublished`, `recoveryForm`, `renderMyPages` and the gift last stage, all behind `HOSTED`; with HOSTED false they never render. A test checks that no brand word is in the visible text of a static build (CSS font names like `-apple-system` are not visible text and are excluded).
- Open check (done in task T6): make a list of every call site of `api(` and `fetch(` in the built page and show each one is behind `HOSTED` or a function only a hosted path calls. The Chrome check script (R8.3) proves it at run time by recording requests.

## 4. Links and storage (R5)

- With HOSTED false, the hosted-only absolute links do not render. The legal links are in the publish dialog markup (`:1288`, `href="/legal/terms"`): the dialog is shown, so the static patch removes that paragraph (`#publishLegal`, hidden by default but present in markup) so that no absolute `href` stays in markup (test R5.1).
- Shared patch 4 (storage key), `hashStr(STORE_NAMESPACE + '|' + location.pathname)` becomes `hashStr(STORE_NAMESPACE + '|' + location.pathname.replace(/index\.html$/, ''))`. Two apps on one origin have different folders, so different keys (R5.3).
- The site index page and the two apps use relative links only (`./personal-shelf/`, `./gift-unwrap/`).

## 5. Source link (R6)

- `app.json` has no URL. `ORBIT_REPO_URL` (env or `--repo-url`) sets it; the default is the literal `REPO_URL` and the build prints a warning.
- Shared patch 5 adds `<p class="onboard-source"><a href="…" target="_blank" rel="noopener">Source code (MIT)</a></p>` after the `onboard-hook` / `onboard-promise` line of the welcome card, with two lines of CSS (small, muted, 12 px) added through the same patch to the `.onboard-promise` rule that the U7 patch already extends in `markets/us/patches.json`. A second copy goes next to the "Save as web page (free)" heading in the export tab (JS `el(...)` in `:9158`); if that JS anchor turns out too fragile, the fallback is the publish dialog and the welcome card, and the report says so.

## 6. Site build and workflow (R7)

- `scripts/build.mjs` gets `--app <id>`, `--static`, `--out <dir>`, `--repo-url <url>`. With `--app` it writes `<out>/index.html` and the share image copy `<out>/share.jpg` (from `assets/og/default.jpg` or `gift.jpg`), and does not write `ORBIT_US.html`, the CN root file or `dist/`. Without `--app` the code path is the same as today.
- `scripts/build-site.mjs` (new, about 40 lines) builds both apps into `site/<id>/` with `static` on, then writes `site/index.html`. `package.json` gets `"build:site": "node scripts/build-site.mjs"` and `"check:static": "node scripts/check-static.mjs site"`.
- `.github/workflows/pages.yml`: trigger on push to main and manual; steps `actions/checkout`, `actions/setup-node` (Node 22), `npm run build:site` with `ORBIT_REPO_URL=${{ github.server_url }}/${{ github.repository }}`, `actions/configure-pages`, `actions/upload-pages-artifact` (path `site`), `actions/deploy-pages`. Permissions `contents: read`, `pages: write`, `id-token: write`. No secret. It cannot run before the owner pushes and turns Pages on; the local command is what the tests run.
- `.gitignore` gets `site/`.

## 7. Tests (R8)

New files, no edits to existing assertions except the key-building change in R8.4:
- `tests/apps.test.mjs`: app list and loader errors; app build; inert without `--app` (identical output twice, no `static` or `app` key in the slot); overlay and templates filter; `--static` only with `--app`.
- `tests/static.test.mjs`: the five shared patches applied once; `HOSTED` line; no `/api` string reachable outside `HOSTED`-guarded code per the T6 list; no absolute `href`/`src` in markup; brand words absent in visible text; the mock price screen strings; the storage key function on `index.html`; the source link and its placeholder warning.
- `tests/site.test.mjs`: `build:site` into a temp folder (under `TMPDIR`); the tree; relative links in `site/index.html`.
- `scripts/check-static.mjs`: Chrome driven by the existing CDP helper style of `scripts/qa-us.mjs`; for each app, title, first screen text, console errors, request log containing no `/api`; used later by QA.
- Existing tests: `tests/us.test.mjs:33` and `tests/growth-server.test.mjs:19,23` build their fake keys as `'sk_' + 'test_' + ...` (same values, so the assertions stay).

## 8. Risks and how the design answers them

| Risk (from `R8_review.md`) | Answer |
|---|---|
| 4: A changes the filmed build | No edit to `src/index.html`. All logic sits in app patches, applied only when `app` is set. Hash checks in T1 (before), T2, every later task, and at landing. If a hash moves, stop and ask |
| 23: `assemble` is shared by the server | One optional parameter; the server never passes it; a test proves the output without `app` is unchanged |
| 23: `MARKET_IDS` widened by accident | Separate `APP_IDS`; a test that `MARKET_IDS` is still `['cn','us']` |
| 23: four tests read `src/index.html` text | `src/index.html` is not touched |
| 23: CN root file rewritten by `npm run build` | The app build never writes it; `npm run check` is run, not `npm run build`; `git status` is checked after each task |
| 11, 10: static mode calls `/api` | HOSTED flag, T6 call-site list, Chrome check script |
| 12: sub-path links, storage key | Patches 2 and 4, relative index page, relative share image |
| 25: MIT source offer | Source link in both apps, static or not |
| 27: brand names | Static copy patches and a brand-word test |
| 29: fake keys | Built at run time |
| A patch no longer matches after a template change | `applyPatches` fails the build (strict count); tests build both apps |
| Share image relative path | Some link previews ignore it; reported, not hidden |
| `qa:us` and Chrome | Run once at the end, only when `_tmp/chrome.lock` is free; if it is held, the task waits, and the report says if it could not run |
| Disk is 3.7 GB free | `df -h ~` before each build; site output is small (about 9 MB for both apps) |

## 9. Open decisions for the owner (answer when approving)

1. Template split for `personal-shelf` (`resume`, `memorial` only) and for `gift-unwrap` (the seven gift templates): OK, or change?
2. Page titles "ORBIT Personal Shelf" and "ORBIT Gift Unwrap": OK?
3. Relative share image (`share.jpg`): accept that some previews ignore it until the real address is known?
4. Node 22 in the workflow (the repo needs 20 or later): OK?
