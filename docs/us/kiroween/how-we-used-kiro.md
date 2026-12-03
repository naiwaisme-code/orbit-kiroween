# How we used Kiro

ORBIT was conceived and built with Kiro from start to finish during the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT). The English edition was made on 15 November 2026, and later in the same window the growth round and two-app split (`apps/personal-shelf/` and `apps/gift-unwrap/`) were also carried out with Kiro.

## Kiro Crew orchestration and work ledgers

Our documented workflow used **Kiro Crew**, the dashboard app for Kiro agents:

- **Conductor and workers**: A `kirocrew-conductor` agent ran in Conductor mode using the `goal-conductor` skill and dispatched each task to its own `kirocrew-worker` chat. More than 30 tasks were tracked in a work ledger with a concrete definition of done (usually a specific file the worker wrote last).
- **Structured feedback loop**: Workers reported `progress`, `blocked`, `question`, or `done`. Patrols woke the conductor whenever a worker reported, and an acceptance check verified the definition-of-done bar before a task was accepted. Shell commands ran behind approval prompts.
- **MCP tools**: Agent coordination used `kirocrew-work`, `kirocrew-dashboard`, and `kirocrew-core`.
- **Two-app Skeleton Crew layout**: The split into two distinct apps—`apps/personal-shelf/` and `apps/gift-unwrap/` sharing the same core—was specified in `.kiro/specs/two-apps/` (Kiro Crew work products, not Kiro IDE specs) and implemented in Kiro Crew on the `r8-apps` branch.

## Parallel research, independent review, and git worktrees

- **Parallel market research**: Five workers ran in parallel across 1,110 products (668 with a quoted sales source, 256 studied in detail). A reviewer spot-checked 80 quotes and then 20 more; all 100 matched.
- **Separation of duties**: Independent reviewer chats checked each round's plan, and QA was performed by a separate chat that did not write the change. Those reviews caught issues including a leftover non-US currency amount in the offline publish dialog, an unstyled link, and awkward copy.
- **Isolated build lanes**: Each build lane worked in its own git worktree, and a single integrator merged completed lanes to `main` and ran `npm test` after each merge.

## Automated checks and video pipeline

- **Automated tests and QA**: `npm test` passes 107 automated tests on the `r8-apps` branch that adds the two-app static site. On the earlier frozen build that was filmed (commit `a332860`), 79 automated tests passed, and the `qa:us` browser QA script passed 31 of 31 checks before the final small fixes. The `i18n:us` check reports 0 of 1,006 US English strings missing.
- **Video pipeline**: Captures were scripted with Playwright, composited and encoded in Swift, and narrated with a MiniMax AI voice. An earlier v2 cut (https://youtu.be/HFc8uLTsaHk, about 2:50) was edited in Jianying (CapCut) and shows the single-app frozen build rather than both Skeleton Crew apps end to end; both apps are live in the public repository and on GitHub Pages.

## ORBIT Play (1–2 December 2026)

ORBIT Play, the third app, was run by one **Kiro Crew** lead agent from plan to merge:

- **Plan**: the lead play-tested the shelf as a new player on desktop and phone, built a list of 1,000 well-loved games with a source and a number on every row (`docs/play/research/`), and turned both into a ranked plan of fixes and new games.
- **Skeleton first**: the template only gained empty `PLAY` hooks (`src/index.html`) and a `play` block for app folders (`server/apps.mjs`, `server/assemble.mjs`). In the other two apps the hooks stay empty, so they behave exactly as before, and `npm test` still passes 107 of 107.
- **Round one**: seven Kiro Crew worker chats built seven features at the same time, each in its own git worktree, against a shared brief and API note (`docs/play/PLAY_API.md`). The lead merged them one by one.
- **Round two**: the lead wrote the shared core changes itself (settings, daily rounds, result cards, module buttons) and a written brief for each new feature, with most of the game copy written in advance. It handed the briefs to an OpenAI Codex agent that worked in up to four parallel branches. For every branch, the lead fetched it, merged it on a trial worktree, reran that feature's checks and the shared checks on desktop and phone sizes, read the screenshots, and only then merged it, or sent back a fix list first.
- **Checks**: `scripts/play-qa.mjs` drives headless Chrome through one step file per feature (`qa/`, 26 files), with real taps, drags and keys, and fails any run with a page error or a network request. A final pass ran every step file on desktop and phone on the same build, plus the offline single file opened straight from disk.

## Not claimed

We do not claim the following unless the owner later confirms them from their own use:

- Kiro IDE specs
- Steering files
- Agent hooks
- Kiro powers
- Property-based testing (PBT)
