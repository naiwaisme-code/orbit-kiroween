# Requirements: one template, two apps, static demo mode

Approved by the conductor on 2026-11-24 19:07 CST, with rulings 1-4 and changes A-B.
- Rulings: (1) templates: personal-shelf gets `resume` and `memorial`; gift-unwrap gets the seven gift templates. (2) titles "ORBIT Personal Shelf" and "ORBIT Gift Unwrap". (3) the share image is absolute when `ORBIT_SITE_URL` is set (the workflow sets it to `https://<owner>.github.io/<repo>/`) and relative otherwise, with a test for both. (4) Node 22 in the workflow.
- Change A: in `personal-shelf`, also hide the editor's gift controls with a strict patch and a test, if they have a stable selector; if not, keep the limit in design section 2 and say so in `R8A_done.md`.
- Change B: this spec is the first commit on `r8-apps`.

Spec for branch `r8-apps` (from `a332860`). Written before any code, by the worker, for the owner's review. Source of the asks: the owner's `HANDOFF.md` (app names), `docs/us/growth/R8_review.md` (findings 4, 6, 10, 11, 12, 23, 25, 27, 29), and the task seed. Terms: **starter** = `scripts/build.mjs` + `server/assemble.mjs` + `server/market.mjs` + `server/i18n.mjs` + `src/index.html`. **app** = a folder under `apps/`. **static build** = a build with the static flag on, made to run on a host with no server.

Baseline measured on `a332860` before any change (reading `assemble()` output, no files written):
- US (`assemble({ market: 'us' })`): sha256 `5bc339fe0efe2862670eeaf6e8937f6f1a3863f9264c5e312a182e53567050e6`, 4,285,801 bytes. Equals `docs/us/growth/freeze.md`.
- CN (`assemble({})`): sha256 `9ce815cb32c67bb1c6ecd4d914acb703151ea1ccfbbb329e8df0a3407014266a`, 4,352,529 bytes.

## R1. Two apps from one starter

**User story.** As a judge reading the repo, I want to see one starter and two apps in their own folders, so that the Skeleton Crew category is met.

Acceptance criteria:
1. WHEN `apps/personal-shelf/` and `apps/gift-unwrap/` exist, THE SYSTEM SHALL build each from the same starter with `node scripts/build.mjs --app <id>`.
2. WHEN `--app` names an id that is not in the app list, THE SYSTEM SHALL stop with an error that lists the known ids and SHALL NOT fall back to another app.
3. WHEN an app folder holds only configuration, content overlay, patches and a share image, THE SYSTEM SHALL build it without any change to `src/index.html`.
4. THE SYSTEM SHALL keep `markets/` and `MARKET_IDS` (`['cn','us']`) unchanged and SHALL keep the app list in a separate list and loader.

## R2. What makes each app distinct

**User story.** As a visitor, I want each app to have its own name, purpose and first screen, so that I can tell them apart.

Acceptance criteria:
1. WHEN `personal-shelf` is built, THE SYSTEM SHALL show the page title "ORBIT Personal Shelf" and a welcome card whose eyebrow, headline and steps describe your own 3D memory shelf for yourself, and whose template list shows only `resume` ("This is my work") and `memorial` ("In memory").
2. WHEN `gift-unwrap` is built, THE SYSTEM SHALL show the page title "ORBIT Gift Unwrap", the "Forgot a gift?" line, and a template list of `birthday`, `anniversary`, `confession`, `longdistance`, `holidays`, `graduation`, `mothersday` only.
3. WHEN `personal-shelf` is built, THE SYSTEM SHALL start with the shelf world, the demo person's memory cabinet and the galaxy, SHALL leave out the demo `gifts` section, and SHALL NOT show the gift wizard templates.
4. WHEN `gift-unwrap` is built, THE SYSTEM SHALL turn the gift mode on in the demo (the opening ritual is one tap away).
5. WHEN either app is built, THE SYSTEM SHALL reuse the existing demo content and media in `content/` and SHALL NOT add any new image, video or sound file.
6. WHEN either app is built, THE SYSTEM SHALL set the page `<title>`, the `description` meta tag and a share image tag from the app's own configuration.
7. WHEN `ORBIT_SITE_URL` is set, THE SYSTEM SHALL write the share image as an absolute URL (`<ORBIT_SITE_URL>/<app>/share.jpg`); otherwise it SHALL use the relative path `share.jpg` and SHALL say so in the report, because some link previews ignore relative image paths.

## R3. Same-hash guard

**User story.** As the owner, I want the video's build to stay the same, so that nothing filmed is out of date.

Acceptance criteria:
1. WHEN `npm run build:us` runs without `--app`, THE SYSTEM SHALL produce `ORBIT_US.html` with sha256 `5bc339fe…50e6` and 4,285,801 bytes.
2. WHEN `assemble({})` runs without `app`, THE SYSTEM SHALL produce CN output with sha256 `9ce815cb…266a` (byte-identical to the baseline above).
3. WHEN `assemble({ market: 'us' })` runs without `app`, THE SYSTEM SHALL NOT call the app loader and SHALL NOT add a `static` or `app` key to the market slot.
4. IF any change would alter either hash, THEN THE WORKER SHALL stop and report a question instead of continuing.

## R4. Static mode

**User story.** As a judge opening the site on GitHub Pages, I want the apps to run without a server, so that I can try them.

Acceptance criteria:
1. WHEN a build is made with the static flag (`--static`, off by default), THE SYSTEM SHALL write `static: true` into the market slot features and SHALL make the page treat any host as not hosted.
2. WHILE a page runs from a static build, THE SYSTEM SHALL NOT send any request to a path starting with `/api` (checked on load and while using the shelf, the wizard, the gift preview and the export).
3. WHILE a page runs from a static build, THE SYSTEM SHALL hide the pay, send ("Send in Messages", "Share"), recover and manage controls and the "Make one for someone" link.
4. WHEN a user opens Publish in a static build, THE SYSTEM SHALL show a mock price screen labeled "Demo · no payment is taken", the $3 one-time model and the sentence that the full product publishes and takes payment on a server, and SHALL leave the pay button disabled.
5. THE SYSTEM SHALL use generic words in static copy and SHALL NOT show the names Apple Pay, Google Pay, Stripe, iMessage or "Send in Messages" anywhere in a static build.
6. WHEN a static page shows a message that today says "offline file" (shared editing, the AI helper), THE SYSTEM SHALL show a neutral "Not available in this demo" message instead.
7. WHEN the static flag is off, THE SYSTEM SHALL behave exactly as today.

## R5. Links under any sub-path

**User story.** As the owner, I want the site to work at `user.github.io/<repo>/<app>/`, so that I can host it without a domain.

Acceptance criteria:
1. WHEN a static build is made, THE SYSTEM SHALL contain no absolute-path link (`href="/..."`, `src="/..."`) in its markup, and no `/legal`, `/u/`, `/manage` or `/?ref=` link that a visitor can reach.
2. WHEN the page address ends in `index.html`, THE SYSTEM SHALL use the same draft storage key as the address without it.
3. WHEN the two apps share one site origin, THE SYSTEM SHALL keep their drafts apart (different path, different key).

## R6. MIT source link

**User story.** As the owner publishing under MIT, I want every user of the site offered the source.

Acceptance criteria:
1. WHEN either app is built (static or not), THE SYSTEM SHALL include a link with the text "Source code (MIT)" in the welcome card and in the studio panel.
2. WHEN `ORBIT_REPO_URL` is set, THE SYSTEM SHALL use it as the link target; otherwise it SHALL use the placeholder `REPO_URL` and the build SHALL print a warning.
3. THE SYSTEM SHALL NOT add this link to a build made without `--app` (R3).

## R7. One site, one workflow

**User story.** As the owner, I want one command and one workflow that publish both apps.

Acceptance criteria:
1. WHEN `npm run build:site` runs, THE SYSTEM SHALL build both apps with the static flag into `site/personal-shelf/index.html` and `site/gift-unwrap/index.html` and SHALL write `site/index.html`, a small page that links to both with relative links.
2. WHEN `.github/workflows/pages.yml` runs, THE SYSTEM SHALL run the same `npm run build:site` command with Node 20 or later, set `ORBIT_REPO_URL` from the workflow context, upload `site/` as the Pages artifact, and SHALL use no secret.
3. THE SYSTEM SHALL NOT write `ORBIT_US.html`, the CN root file or `dist/` when it builds an app or the site.
4. THE SYSTEM SHALL keep `site/` out of git (`.gitignore`).

## R8. Tests and checks

**User story.** As the owner, I want proof the change is safe.

Acceptance criteria:
1. THE SYSTEM SHALL pass `npm test` (the existing 79 plus the new ones), `npm run check`, and `npm run i18n:us` (0 missing).
2. WHEN the new tests run, THE SYSTEM SHALL cover the app list, the app build, the static flag, relative links, brand-word absence, the storage key, the footer link, the site build, and the inert behaviour without `--app`.
3. WHEN a QA worker runs `node scripts/check-static.mjs <site-folder>` (one script, both apps) in Chrome, THE SYSTEM SHALL check for each app the title, the first screen, no console error and no request to `/api`, and print a pass or fail line per check. This script is written here and run by a later QA task, not by this worker.
4. THE SYSTEM SHALL build the fake Stripe test keys in the test files at run time (`'sk_' + 'test_' + ...`) so that no literal key-shaped string is in the repo.
5. WHERE `qa:us` needs Chrome, THE WORKER SHALL run it only after the video chat has released `orbit-us/_tmp/chrome.lock` and SHALL take no Chrome while another job holds it.

## R9. Landing

Acceptance criteria:
1. WHEN every task passes, THE WORKER SHALL first commit the two modified tracked docs in the main folder alone, unedited, with the message "docs: kit and notes (R7)".
2. WHEN that commit exists, THE WORKER SHALL merge `r8-apps` into main with `--no-ff`, rebuild, and check that `ORBIT_US.html` has the sha256 in `freeze.md`.
3. THE WORKER SHALL NOT edit `freeze.md`, push, add a remote, or touch `orbit-us-wt-cap` or port 8803.

## Out of scope

New images or media; a hosted server; changes to `markets/`; moving or rewriting template code; the README, LICENSE, the clean public repo (a later task); the video.
