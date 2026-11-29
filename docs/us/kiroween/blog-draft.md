# Draft blog post — not published

This is a draft for the Bonus Blog Prize. It is not live. Publish it yourself on a third-party platform (for example Dev.to, Hashnode, or Medium) during the submission period, then paste the URL into Devpost.

Do **not** publish any older draft that describes a different repo layout (`@orbit/template`) or claims Kiro IDE steering, hooks, and specs that are not confirmed for this entry.

---

# How Kiro Crew Helped Us Turn ORBIT Into a Two-App Kiroween 2026 Entry

*Written as part of the Kiroween 2026 hackathon (Skeleton Crew category).*

Forgot a gift, and the birthday is tomorrow? A text message feels flat, a paper card can end up in a drawer, and a personal website takes hours. **ORBIT** turns shared memories into a 3D shelf that opens like a present.

This public entry is the English / US edition of ORBIT. The English edition was made on 15 November 2026, inside the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT). It was conceived and built with Kiro from start to finish. Later in the same window, still with **Kiro Crew**, we added a growth round and a Skeleton Crew two-app layout: one shared starter, plus two distinct apps.

## One starter, two apps

- **ORBIT Gift Unwrap** is the gift: the recipient picks wrapping paper, breaks a wax seal, blows out candles, and spins a memory capsule machine.
- **ORBIT Personal Shelf** is your own 3D cabinet of work and memories, with a toy galaxy, a timeline, and a star map.

Both apps share the same core and live in `apps/gift-unwrap/` and `apps/personal-shelf/`. A static build (`npm run build:site`) runs in the browser with no server. The demo does not take payment. When a hosted checkout is shown, it is test mode only: **Test payment. No money is taken.**

## What Kiro Crew changed about the work

The English edition, and later the growth round and two-app split, were built in **Kiro Crew**, the dashboard for Kiro agents. A conductor agent ran in Conductor mode and sent each task to its own worker chat. Every task lived in a work ledger with a file-based definition of done. Workers reported progress, and an acceptance check ran before a task was accepted. Patrols woke the conductor when a worker reported. We also used Kiro Crew MCP tools, the goal-conductor skill, and approval prompts for shell commands.

That structure mattered for two hard parts of a hackathon:

1. **Parallel work without collisions.** Build lanes used separate git worktrees. One integrator merged to main. Independent reviewer chats read the plans, and a separate QA chat tested a frozen build.
2. **Claims we could stand behind.** Research workers ran in parallel; a reviewer spot-checked quotes. We kept payment and demo copy honest (fictional demo person, test payments only).

The two-app split itself is specified in `.kiro/specs/two-apps/` and was implemented in Kiro Crew. We are not claiming Kiro IDE steering files, hooks, or powers for this entry.

## What we would tell another team

A work ledger with a concrete "done" file, plus a reviewer who did not write the change, caught problems a single chat would have shipped: leftover pricing copy, unclear test-payment labels, and layout questions about the two apps.

If you try ORBIT, start from the two static apps. They need no login. The shelf is the product; the gift ritual is what makes it feel like a present.

*Built for Kiroween 2026.*
