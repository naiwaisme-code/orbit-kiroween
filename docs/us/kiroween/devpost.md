# ORBIT — Devpost text (Kiroween 2026, Skeleton Crew)

Ready to paste into the Devpost form after the public GitHub repo, live Pages URLs, and YouTube link exist. Do not submit until those are filled in.

All public materials are in English. This is the US edition of ORBIT ("Your life, on a shelf.").

## Provenance (required disclosure)

ORBIT was conceived and built with Kiro from start to finish entirely during the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT), with no pre-contest code from before 30 October 2026 and no repository history before 15 November 2026. The English edition was made on 15 November 2026. Later in the same window, still with Kiro, we added a growth round and the Skeleton Crew two-app split (`apps/personal-shelf/` and `apps/gift-unwrap/`). On 1–2 December we added a third app from the same template, ORBIT Play (`apps/orbit-play/`); the note on provenance below says exactly which tools wrote which parts of it. The public snapshot is https://github.com/naiwaisme-code/orbit-kiroween, with a live demo at https://naiwaisme-code.github.io/orbit-kiroween/.

The public demo video (https://youtu.be/HFc8uLTsaHk, about 2:50) is an earlier v2 cut. It shows the single-app frozen build, not both Skeleton Crew apps end-to-end. Both apps are live in the public repository and on GitHub Pages.

## Category and bonus prizes to select

- Category: **Skeleton Crew**
- Also enter, if the matching materials are ready: **Best Student Project: Skeleton Crew**, **Best Kiro Crew App**, **Best Demo**, **Bonus Blog Prize**
- Do not enter Social Blitz.
- Student details must be filled in by the owner. Do not invent school, email, year, or degree.
- Best Kiro Crew App needs a second public GitHub repo URL (the orbit-crew-app companion). Leave the field blank until that repo is public.

## Elevator pitch (175 characters)

ORBIT turns memories into a 3D shelf that opens like a present. Make one in 3 minutes and send it by text. Free to make, $3 to share (test payments only today), never expires.

## Inspiration

Americans buy about 6.5 billion greeting cards a year (2019, Greeting Card Association), and Blackhawk Network says 22% of gift card sales are last-minute gifts. Meanwhile, about 58% of US smartphones are iPhones (TechRT), so for most recipients, a link arrives in a text message.

Last-minute senders do not have great options. A text message feels flat. A paper card can end up in a drawer. A link-in-bio page looks like a menu of buttons, and a personal website takes hours to build. On top of that, people are tired of subscriptions. We wanted ORBIT—"Your life, on a shelf."—to feel handmade, take about 3 minutes to put together, open directly on a phone with no app to install, and cost one simple flat payment.

## What it does

ORBIT turns shared memories into a 3D shelf with a gift-opening ritual. It is built from one shared starter and ships as two distinct Skeleton Crew apps, **Personal Shelf** and **Gift Unwrap**, plus a third app from the same starter, **ORBIT Play**.

- **Gift Unwrap** (`apps/gift-unwrap/`): The sender gets straight to the point: *"Forgot a gift? Make one in 3 minutes and send it by text."* Start from a blank shelf or pick one of nine templates (Birthday gift, Anniversary, Valentine, Long distance, This is my work, In memory, Happy Holidays, Graduation, Mother's Day), add a name, a line, and a few pieces, and ORBIT builds the shelf. When a friend taps the link, there is no app install or signup. They pick wrapping paper, break a wax seal to read a letter, blow out candles on a birthday cake, and spin a memory capsule machine where each capsule reveals a shared moment.
- **Personal Shelf** (`apps/personal-shelf/`): A 3D shelf holding photos, videos, stories, letters, and time capsules. Tapping a piece floats it to the front so you can turn it around and read the story behind it. Zooming out turns the shelf into a tiny galaxy, and a memory timeline alongside a star map organizes memories by time and place.
- **ORBIT Play** (`apps/orbit-play/`, added 1–2 December): the same starter, now a toy box, through a handful of empty hooks in the template. When you look away, ornaments swap cubbies or shove an award off the shelf; tap the culprit to send it home and it talks back, or watch the grey CCTV replay of the crime. One cubby in three hides a 5-second game, and some offer three buttons where two fail in funny, collectible ways. In the galaxy, same-kind bubbles merge into bigger planets with new names (three merged orbits form a band). An arcade of nine tiny games stars the shelf's own pieces: tower defense against dust bunnies, a run along the shelf boards, playing the cat with a list of chores, a triple-match tidy-up, a merge jar, a wobbly claw, spot-the-difference, memory poker, and a two-player clue game. Most games have a daily round with a spoiler-free emoji result to share. A gift can make the recipient "play for it" first.
- **Phone-first sharing**: In the hosted build on touch devices, a "Send in Messages" button drops the link straight into a text message, alongside system Share, copy link, and open page options. Link previews hide photos so the surprise stays intact. Public pages can carry a small "Made with ORBIT" badge, and the end of the gift-opening ritual includes a "Make one for someone" link.
- **Simple pricing (test payments only today)**: Making and previewing a shelf are free. Sharing costs $3 once, with optional $1 add-ons for password protection, a custom link, and badge removal, so the total never passes $5. There are no subscriptions, and the link never expires. The static GitHub Pages demo does not take payment; when the hosted build is used, it clearly displays *"Test payment. No money is taken."* and no real money is charged.
- **Privacy by design**: Memories marked private are stripped twice—once in the browser and once on the server—so they never appear on the public page. Time-capsule text stays off the page until its unlock date. There are no ads or tracking cookies. Anonymous daily visit and order counters record only the link source (`badge`, `gift`, other, or none), with no names, emails, or IP addresses. The server keeps only a digest of the buyer's email for private management-link recovery.

Try it live:
- Live demo: https://naiwaisme-code.github.io/orbit-kiroween/
- Personal Shelf: https://naiwaisme-code.github.io/orbit-kiroween/personal-shelf/
- Gift Unwrap: https://naiwaisme-code.github.io/orbit-kiroween/gift-unwrap/
- ORBIT Play: https://naiwaisme-code.github.io/orbit-kiroween/orbit-play/
- Public repository: https://github.com/naiwaisme-code/orbit-kiroween

## How we built it

The English edition of ORBIT was made on 15 November 2026. It was conceived and built with Kiro from start to finish.

ORBIT runs on a zero-dependency 3D frontend engineered as an English / US product with 1,006 US English strings (0 missing in `i18n:us`), US pricing, payment wiring, maps, and draft legal pages. Running `npm run build:site` compiles `apps/personal-shelf/` and `apps/gift-unwrap/` (which share the same core and are specified in `.kiro/specs/two-apps/`), plus `apps/orbit-play/`, into a single static folder for GitHub Pages (with no server and no payment). The project also runs as a hosted web app and as an offline single-file HTML demo (`ORBIT_US.html`). On the backend, payment code verifies Stripe signatures, amount, currency, and single-use transaction IDs, tested against a simulated Stripe environment (with a local `dev:mark-paid` command for test orders and no web endpoint that can mark an order paid).

We built the product with **Kiro** and **Kiro Crew**, the dashboard app for Kiro agents. A `kirocrew-conductor` agent ran in Conductor mode and dispatched more than 30 tasks to individual `kirocrew-worker` chats using `kirocrew-work`, `kirocrew-dashboard`, `kirocrew-core`, and the `goal-conductor` skill. Each task was tracked in a work ledger with a file-based definition of done, patrol wake-ups, and an acceptance check before completion. Five parallel workers researched 1,110 products (668 with a quoted sales source and 256 studied in detail), independent reviewer chats checked each round's plan, separate QA chats verified changes they did not write, and each build lane worked in its own git worktree before one integrator merged to `main`.

For the demo video pipeline, we combined Playwright-scripted captures with compositing and encoding in Swift and narration via a MiniMax AI voice (with an earlier v2 cut edited in Jianying / CapCut).

## Challenges we ran into

- **Parallel agent edits on shared files**: Having multiple agent lanes touch the same core files risked merge collisions. We solved this by isolating each build lane in its own git worktree, routing all merges through one integrator, and running `npm test` after every merge.
- **Making test mode and fictional content unmistakable**: We wanted zero ambiguity between a live commercial checkout and a contest demo. We added *"Test payment. No money is taken."* in the hosted payment flow and clear *"Demo version, fictional content"* and *"Test payment, no charge"* pills in the video over the fictional Mia demo shelf.
- **Desktop vs. mobile `sms:` links**: Because `sms:` links do nothing on desktop browsers, we gated the "Send in Messages" button to touch devices in the hosted build and kept system Share, copy link, and open page as fallbacks everywhere.
- **Counting referrals without tracking people**: We needed to know whether visitors came from a shelf badge or a gift link without collecting personal data, so our visit counters store only the link source (`badge`, `gift`, other, or none) with no IP address, browser details, name, or email.
- **Splitting into two apps without breaking the filmed build**: We had to place Personal Shelf and Gift Unwrap in separate folders sharing the same core without silently altering the frozen hosted and offline bytes captured in our earlier demo video.
- **Adding a toy box without forking the template**: ORBIT Play needed to move ornaments, run games on the shelf and change the galaxy. Instead of a fork, the template gained a handful of empty hooks. All play code lives in `apps/orbit-play/` and is pasted in at build time for that app only, so Personal Shelf and Gift Unwrap run the hooks as no-ops.

## Accomplishments that we're proud of

- Shipping a complete gifting experience as two distinct apps built from one shared starter, plus a third app, ORBIT Play, from the same starter, all live on GitHub Pages.
- Strong verification across builds: **107 automated tests** (`npm test`) passing with all three apps in the build (the same 107 passed on the `r8-apps` branch that added the two-app static site), **79 automated tests** on the earlier frozen build that was filmed, **31 of 31 checks** passing in our `qa:us` browser QA script on that frozen build before the final small fixes, and **0 missing strings** out of 1,006 in our `i18n:us` check. For ORBIT Play, 26 browser QA suites (`qa/`, run by `scripts/play-qa.mjs`) ran 2,283 checks across desktop and phone sizes, all passing, plus the offline single file opened from disk.
- Coordinating more than 30 ledger-tracked tasks with Conductor mode, isolated worktrees, independent plan reviews, and separate QA chats—plus parallel research across 1,110 products where a reviewer spot-checked 80 quotes and then 20 more, with all 100 matching.
- Catching real polish issues through independent reviews, including a leftover non-US currency amount in the offline publish dialog, an unstyled link, and awkward copy.

## What we learned

- **File-based definitions of done scale multi-agent work**: Anchoring every work-ledger task to a specific file the worker wrote last made more than 30 parallel tasks cleanly verifiable.
- **The ritual makes the gift**: Turning the 3D shelf into a sequence of wrapping paper, a wax seal, birthday candles, and a capsule machine is what makes sharing a link feel like handing someone a present.
- **Simple one-time pricing keeps the flow short**: At Stripe's published US card fee (2.9% + 30¢, `stripe.com/pricing`), a $3 order keeps about 87 cents of every dollar. Keeping pricing to a $3 one-time share with optional $1 add-ons—and no subscription—removed friction from the checkout design.

## What's next for ORBIT

Before taking real payments, ORBIT needs live Stripe keys and webhook configuration, Stripe Tax, a public domain over HTTPS, an email sender for recovery links, a US lawyer's review of the draft legal pages, and server backups. Once live, we want to test real gift links in the wild and watch the anonymous `?ref=badge` and `?ref=gift` counters. Further down the road, we are interested in gift cards, custom domains, and printed keepsake albums.

## A note on provenance

ORBIT was conceived and built with Kiro from start to finish during the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT). The English edition was made on 15 November 2026, with no pre-contest code from before 30 October 2026 and no repository history before 15 November 2026. Later in the same window, still with Kiro, we added a growth round and the Skeleton Crew two-app split (`apps/personal-shelf/` and `apps/gift-unwrap/`). Everything is available in the public repository (https://github.com/naiwaisme-code/orbit-kiroween) and live demo (https://naiwaisme-code.github.io/orbit-kiroween/).

ORBIT Play (`apps/orbit-play/`) was added on 1–2 December 2026. A Kiro Crew lead agent planned it, wrote the feature briefs and most of the game copy, built the shared play core, and reviewed, re-tested and merged every feature. Round-one features were written by Kiro Crew worker chats; for round two, Kiro Crew handed its written briefs to an OpenAI Codex agent working in parallel branches and reran each branch's checks before merging. The five small 3D models on its top shelf were generated with Hi3D.

## A note on the demo video

Our demo video (https://youtu.be/HFc8uLTsaHk, about 2:50) is an earlier v2 cut that shows the single-app frozen build rather than both Skeleton Crew apps end to end. Both apps are live in the public repository and on GitHub Pages at https://naiwaisme-code.github.io/orbit-kiroween/personal-shelf/ and https://naiwaisme-code.github.io/orbit-kiroween/gift-unwrap/.

## Form fields still waiting on the owner

Paste these only after they exist. Do not invent URLs.

- Best Student Project: LinkedIn, student email, year and degree, school name, and proof of enrollment if asked — owner only
- Blog prize: URL of a public third-party blog post published during the submission period, mentioning Kiroween 2026
- Social Blitz: URL of a public post that **starts with** `#KiroweenHackathon26`, published during the submission period, about a favorite thing about Kiro and how it changed development

The public GitHub repository, GitHub Pages demos, and the v2 YouTube demo (https://youtu.be/HFc8uLTsaHk) are already filled. The v2 video shows the earlier single-app frozen build, not both Skeleton Crew apps end to end. Do not say a v3 video is finished until that file exists and both apps appear in it.
