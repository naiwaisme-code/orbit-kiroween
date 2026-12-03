# ORBIT

**Your life, on a shelf.**

ORBIT turns shared memories into a 3D shelf that opens like a present. You can make a shelf for yourself, or send a gift: the recipient picks the wrapping paper, breaks a wax seal, blows out the candles, and spins a memory capsule machine before stepping into the shelf.

This public repository is the **English / US edition** of ORBIT. It is a [Kiroween 2026](https://kiroween.devpost.com/) entry in the **Skeleton Crew** category: one shared starter, plus two distinct apps in separate folders. A third app, **ORBIT Play**, shows how far the same starter stretches: it adds a whole play layer through a small set of empty hooks, and the other two apps do not change.

> The person in the demo, "Mia Lin", is fictional. All works, schools, awards and memories in the demo are invented.
>
> **Test payment. No money is taken.** Publishing and payments are not part of the static demo below. The optional hosted build can show a checkout, but it runs in test mode only.

## Provenance (please read)

This public repository is the **English / US edition** of ORBIT ("Your life, on a shelf.").

ORBIT was conceived and built with Kiro from start to finish during the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT). The English edition was made on 15 November 2026. There is no pre-contest code from before 30 October 2026, and no repository history before 15 November 2026.

Later in the same window, still with [Kiro Crew](https://kiroween.devpost.com/), we added a growth round and the static two-app split for Skeleton Crew. The two apps live in `apps/personal-shelf/` and `apps/gift-unwrap/` and share the same core. Details of how Kiro was used are in [`docs/us/kiroween/how-we-used-kiro.md`](docs/us/kiroween/how-we-used-kiro.md).

On 1–2 December 2026, inside the same window, we added **ORBIT Play** (`apps/orbit-play/`). A Kiro Crew lead agent planned it, wrote every feature brief and most of the game copy, built the shared play core, and reviewed, re-tested and merged every feature. The first round of features was written by Kiro Crew worker chats in parallel git worktrees. For the second round, Kiro Crew handed each written brief to an OpenAI Codex agent running in parallel branches, then reran that branch's tests itself before merging. The five small 3D models on its top shelf (a key, an enamel mug, a mitten, a paper boat and a seedling) were generated with Hi3D.

## What's in this repo

| Path | What it is |
| --- | --- |
| `apps/personal-shelf/` | **ORBIT Personal Shelf** — your own 3D memory shelf: work and memories to pick up, a toy galaxy, and a memory cabinet. |
| `apps/gift-unwrap/` | **ORBIT Gift Unwrap** — a 3D gift that opens like a present: wrapping paper, a wax-sealed letter, candles, and a memory capsule machine. |
| `apps/orbit-play/` | **ORBIT Play** — the same shelf, but nothing sits still: troublemakers, 5-second cubby games, a galaxy where planets merge, and an arcade of nine tiny games starring your own memories. See [`docs/play/README.md`](docs/play/README.md). |
| `qa/`, `scripts/play-qa.mjs` | Browser checks for ORBIT Play: one step file per feature, run in headless Chrome on desktop and phone sizes. |
| Shared core | The 3D shelf renderer, item model, templates, export, and (in the hosted build) the US market pack. |
| `.kiro/` | Specs for the two-app split (`specs/two-apps/`). Kept in the repo root and not gitignored. |
| `ORBIT_US.html` | Offline single-file US demo of the combined product (no install). |
| `docs/us/kiroween/` | English Devpost text and the "How we used Kiro" write-up. |

A longer technical note on the US market pack is in [`README_US.md`](README_US.md).

## Run the apps locally (static demo)

Node.js 20 or newer. This repo has no npm dependencies.

```bash
npm run build:site
python3 -m http.server 4173 --directory site
```

Then open:

- Landing page (all three apps): http://127.0.0.1:4173/
- Personal Shelf: http://127.0.0.1:4173/personal-shelf/
- Gift Unwrap: http://127.0.0.1:4173/gift-unwrap/
- ORBIT Play: http://127.0.0.1:4173/orbit-play/

In this static demo all three apps run in the browser with no server. Publishing and payment are not included, and no money is taken.

```bash
npm test              # automated tests (107 on this branch)
npm run check:static  # Chrome check of the two Skeleton Crew apps (needs Google Chrome)
node scripts/play-qa.mjs --site site/orbit-play --steps qa/core.mjs --pin 1   # one ORBIT Play check (needs Google Chrome)
```

## Optional: hosted US edition (local, test payments only)

```bash
npm run dev:us
```

Open http://127.0.0.1:8787 — still local, still test mode. There is no web endpoint that can mark an order paid. To simulate a payment on a local dev server: `npm run dev:us:mark-paid -- <order-id>`.

To rebuild the offline US file: `npm run build:us`.

## GitHub Pages

A workflow at `.github/workflows/pages.yml` runs `npm run build:site` and deploys the `site/` folder. It uses no secrets. Pages is served from **Settings → Pages → Source: GitHub Actions**. Live URLs:

- `https://naiwaisme-code.github.io/orbit-kiroween/`
- `https://naiwaisme-code.github.io/orbit-kiroween/personal-shelf/`
- `https://naiwaisme-code.github.io/orbit-kiroween/gift-unwrap/`
- `https://naiwaisme-code.github.io/orbit-kiroween/orbit-play/`

The workflow runs on `main`, on `r8-apps`, and on manual `workflow_dispatch`.

## License

[MIT](LICENSE) © 2026 diexiewang-del
