<!-- The public Kiroween entry README is ../README.md (English, MIT, two-app layout). -->

> This file is a technical note for the US market pack. For the contest entry, start with the [root README](README.md).
>
> Provenance: ORBIT was conceived and built with Kiro from start to finish during the Kiroween 2026 submission window (30 October – 4 December 2026, 2:00 PM PT). The English edition was made on 15 November 2026. Later in the same window, still with Kiro, we added a growth round and the two-app split.

# ORBIT · US edition

**Your life, on a shelf.** Build a 3D shelf (or galaxy) of your work and memories in the browser, then send it as a link that opens like a present: the recipient picks the wrapping paper, breaks a wax seal, blows out the candles and spins a memory capsule machine before stepping into the shelf.

The US edition is a **market pack** (`markets/us/`) applied at build time: English UI, US dollars, Stripe, US dates and time zones, a US star map, English legal pages, and US-only growth features.

> The person in the demo, "Mia Lin", is fictional. All works, schools, awards and memories in the demo are invented.

## Try it

| What | How |
| --- | --- |
| Open the offline demo, no install | Double-click `ORBIT_US.html` |
| Run the full product locally (no real charges) | `npm run dev:us` → http://127.0.0.1:8787 |
| Simulate a payment in local dev | `npm run dev:us:mark-paid -- ord_xxxxxxxx` |
| Run all tests | `npm test` |
| Real-browser checks + screenshots (needs Google Chrome) | `npm run qa:us` |
| Rebuild the offline file | `npm run build:us` |

Node.js 20 or newer. No npm dependencies.

## Pricing (set on the server, never trusted from the browser)

| | Price |
| --- | --- |
| Build, preview, save an offline copy | Free |
| Publish your page (own link, never expires) | **$3 once** |
| Password lock / Custom link `/u/your-name` / Remove the "Made with ORBIT" badge | **+$1 each** |
| Everything | **Never more than $5** |

No subscription, no renewals. Add-ons are charged in the same checkout (one fixed card fee). Prices live in `markets/us/market.json` (cents).

## Payments: Stripe Checkout

Cards, Apple Pay, Google Pay and Link come from your Stripe Dashboard payment-method settings (Checkout shows whatever you enable; Cash App Pay can be turned on there too).

```bash
export ORBIT_STRIPE_SECRET_KEY=sk_test_...      # or sk_live_... / restricted rk_...
export ORBIT_STRIPE_WEBHOOK_SECRET=whsec_...     # required for live keys
export ORBIT_STRIPE_TAX=1                        # optional: Stripe Tax on top of the price
npm run start:us -- --host 0.0.0.0 --port 8080 --origin https://your-domain.com
```

- Webhook endpoint: `https://your-domain.com/api/pay/notify/stripe`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`.
- The signature (`Stripe-Signature`, HMAC-SHA256, 5-minute tolerance) is verified on the raw body. The paid amount and currency must match the server's order exactly, and a transaction ID can be used once.
- After payment the page goes live on the server immediately, even if the buyer closes the tab. If the webhook is late (or you test locally with a test key and no webhook), the order poll asks Stripe directly.
- A full refund takes the page down. A dispute only flags the order (`npm run orders -- --market us`).
- There is no web endpoint that can mark an order paid. Local testing uses the CLI command above, and only on a `--dev` server bound to localhost.

## Accounts without passwords: manage links + email recovery

- After publishing, the owner gets a **private manage link** (`/manage#mk_…`). Opening it on any device lets that device export or delete the page.
- Stripe collects the buyer's email for the receipt. ORBIT stores only a keyed hash of it. "Bought on another device?" asks for the email and, if the hash matches, emails fresh manage links. The answer is the same whether or not the email exists.
- Email delivery (optional, off unless configured):

```bash
export ORBIT_EMAIL_PROVIDER=resend        # or postmark
export ORBIT_EMAIL_KEY=...
export ORBIT_EMAIL_FROM="ORBIT <hello@your-domain.com>"
```

## What the US edition changes

- **Language:** every UI string is in American English (977 strings, strict build: a missing translation fails the build). Server messages, the password page, the "page not found" page and legal pages are in English. Non-English code comments are stripped from the shipped file.
- **Dates and time zones:** "Nov 15, 2026" display, MM/DD/YYYY input. Time capsules open in the owner's time zone (stored as an IANA zone such as `America/Los_Angeles`).
- **Star map:** US cities, all 50 states and common world cities, with auto-framing (US only → map of the US; add Paris → it zooms out).
- **Sharing:** iMessage / Open Graph previews. A gift page shows "A gift for Sam from Mia" and a wrapped-box image, never a photo, to keep the surprise. Pages are unlisted (noindex) by default; the owner can choose Public.
- **Growth loop:** a small "Made with ORBIT · Make your own" badge on public pages (+$1 removes it).
- **iPhone photos:** iOS uploads convert HEIC to JPEG automatically; desktop browsers that cannot read HEIC show a clear fix.
- **This edition does not include:** WeChat/Alipay/Douyin payments and mini programs, the companion characters, and non-US AI model hosts. The optional AI helper uses an OpenAI-compatible US provider (`ORBIT_AI_PROVIDER=openai`).

## How the market pack works

```
markets/us/market.json    price (cents), currency, time zone, feature flags, legal links
markets/us/strings.json   Source string → US English (generated: npm run i18n:us)
markets/us/patches.json   exact source rewrites where English needs a different word order or plurals
markets/us/messages.json  server error codes → English
markets/us/geo.json       star-map places
markets/us/bgm.json       English titles for the built-in music
markets/us/legal/*.md     Terms, Privacy, Refunds, Content policy (drafts for counsel)
content/demo.en-US.json   US demo content
```

The source of truth stays `src/index.html`. When you add UI text there, run `npm run i18n:us` to list what is missing, add it to `markets/us/strings.extra.json`, then merge with `node scripts/i18n.mjs merge --market us <files…>`.

## Before launch (not done yet)

- [ ] Stripe account (US entity), live keys, webhook, statement descriptor "ORBIT PAGE", receipts on
- [ ] Domain + HTTPS, `--origin` set, media on a US-region bucket/CDN (`ORBIT_MEDIA_BASE_URL`)
- [ ] Email provider with a verified sending domain
- [ ] US attorney review of `markets/us/legal/*` (placeholders in [brackets]); CCPA notice; DMCA agent
- [ ] Trademark search for "ORBIT" (fallback "ORBIT Cabinet")
- [ ] Real-device pass: iPhone Safari, iMessage preview, Android Chrome; WCAG 2.2 AA pass on Reader view
- [ ] Optional: Sign in with Apple / Google on top of manage links
