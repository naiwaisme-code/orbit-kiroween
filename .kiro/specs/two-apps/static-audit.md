# Static-mode audit: every `api(` and `fetch(` call site

Made for task T6 from the built static page (`node scripts/build.mjs --app gift-unwrap --static`, 21 call sites, the same for `personal-shelf`). With `HOSTED` false (`!FEATURES.static`), none of them can reach `/api`. `tests/static.test.mjs` reads this file and fails when the number of call sites or their functions change, so a new call site must be reviewed here first. The Chrome script `scripts/check-static.mjs` proves the same thing at run time by recording requests.

Call sites: 21

| Function | What it calls | Why it is not reached in a static build |
|---|---|---|
| glbImage | `fetch(data: URI)` | A data URI, no network |
| loadCompanionModels | `fetch(src)` of a 3D model file | Only for companion models; the US market has `companions: false`, so the source list is empty |
| api | `fetch(path)`, the one wrapper for `/api` | Every caller below is behind `HOSTED` or a function only a hosted path calls |
| finishPublication | `/api/pages` | Called from the publish and order code after `openPublish`; `openPublish` returns before it when `!HOSTED` |
| pollOrder | `/api/orders/<id>` | Same: only after a hosted order |
| openPublish | `/api/product` | After the `if (!HOSTED) { ... return; }` block (replaced by the mock price screen) |
| renderMyPages | `/api/pages/mine`, `/delete`, `/manage-link` | `if (!HOSTED \|\| !box) return;` at the top |
| recoveryForm | `/api/recover` | Built only inside the hosted publish path |
| beginPublicationCheckout | `/api/orders`, `/api/orders/<id>/checkout` | `if (!HOSTED \|\| PUBLISH.busy) return;` |
| claimManageLink | `/api/claim` | `HOSTED && location.pathname === '/manage'` |
| mediaToData | `fetch(url)` of same-site media | Only for media with a `/media/` path (server-hosted pages); demo media are inline data URIs |
| portableInputs | `fetch(glb)` | Only when `glbUrls.length` is not zero; none in the US market |
| initLikes | `/api/pages/<slug>/likes`, `/like` | `if (!PAGE_SLUG \|\| !HOSTED)` hides the button and returns; `PAGE_SLUG` needs a `/u/<slug>` path |
| spaceRequest | `/api/spaces/...` | `initSpace` returns when `!HOSTED`; the buttons that create a space are replaced by "Not available in this demo." |
| aiCheck | `/api/ai` | Only called from the AI panel after its `if (!HOSTED)` early return (replaced text) |
| aiWrite | `/api/ai/write` | Same panel |
| fetchJsonCapped | `fetch(src)` of a link the user typed into the import box | User action, and not `/api` |

## Brand words that stay in the script text of a static build

These strings exist in code that a static page never runs (hosted-only). The test allows exactly these and no other occurrence, and none in the markup:

| Word | Place (function) | Count |
|---|---|---|
| Send in Messages | `showPublished` (shown only after a hosted publish) | 1 |
| Stripe | `openPublish`, hosted branch ("Secure checkout with Stripe...") | 1 |
