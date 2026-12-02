# ORBIT Play

**Your life, on a shelf. It does not sit still.**

ORBIT Play is the third app built from the ORBIT template (`apps/orbit-play/`). It keeps the pastel 3D memory cabinet exactly as it looks (renderer, dotted wallpaper, glossy toy
ornaments, the felt cat and girl) and makes the things inside misbehave. The five small 3D models generated with Hi3D (the key to nothing,
the enamel mug, the lone mitten, the paper boat, the seedling) sit in the top-left row and star in every game.
The demo shelf belongs to Mia Lin, the same fictional person as in the other two apps.

## In the room

| Feature | What happens |
| --- | --- |
| Troublemakers | When you look away, ornaments swap cubbies or shove an award off the shelf. A ring points at the culprit; tap it to send it home and it talks back. "What happened?" plays grey CCTV footage of the crime, with a timestamp and an alibi. |
| Cubby games | About one cubby in three hides a 5-second game. Eight of them offer Choose-your-fail instead: three buttons, one works, two fail in 3D (24 fails to collect, FAIL n/24). Win or lose, the memory opens. |
| Spring Cleaning | Memories the dust bunnies bit in Dust Night stay dusty. Rub a dusty cubby clean, or leave it dusty. |
| Night Door | Leave something in the bowl of the first spare cubby. About six hours later a felt visitor has been: prints on the stage and a note (8 visitors, 30 notes). |
| Stickers on the shelf | Earned stickers can be stuck on any cubby or label. They stay, mostly. |
| The Secret cubby | At 12 stickers the key to nothing finally opens something, and the lone mitten finds its twin. |
| Shelfie | Photo mode: orbit, zoom, tap to focus, six frames (Polaroid, film, CCTV, museum plaque, SHELF MONTHLY cover, plain), 30 captions, a PNG to save or share. |
| Galaxy bumps | Drag a bubble onto another: same kind merge into a bigger planet with a new name, different kinds bounce with an absurd combo name. A whole orbit merged is a Big Bang; three orbits merged form a band. Keyboard: arrows to pick, M to carry. |

## In the Arcade

| Game | How it plays |
| --- | --- |
| Dust Night | Tower defence on the shelf. Short night (90 s, the Lint Prince) or long night (the Lint King). Tap ornaments to wake them; tap again for what they do; 2× speed. |
| Shelf Run | The girl or the cat runs the shelf boards. Tap to jump, again to double jump. Assist mode adds a heart. |
| Be the Cat | You are the felt cat. Six chores from a list of twenty ("Lick the mug. Do not explain."). The girl patrols. |
| Put It Back | Tap pieces into a 7-slot tray; three of a kind fly home. |
| Merge Jar | Drop ornaments in a jar; two the same make the next one: key, mug, mitten, paper boat, seedling, donut, trophy, cake, a planet (allegedly). |
| Butterfingers | A wobbly claw shelves memories; crooked stays crooked. The Crooked Hall of Fame ranks them and gives a tour. |
| What Changed? | Look for 4 s, blink, find the 3–5 real changes in 30 s. Three rounds. |
| Memory Poker | Memories are cards: same year, same mood, five years in a row. The Hi3D models are jokers. Three blinds, then the Lint King. |
| Two People, One Phone | One reads a clue without saying the title, the other finds the cubby. |

Most games have a **Daily #N** round (the same round for everyone that day) with a Wordle-style emoji result.
Every round ends with an English result card (PNG made in the browser), "Again (R)", "Copy post text" and, on
phones, Share. Beating your best adds a NEW BEST ribbon.

Kept from the original: the 4-step gift unwrap (now with a "Play for it" step: the recipient wins the memories back
and can send a card to the sender), the year-in-review poster, the polaroid maker, Save offline (one HTML file).
The ⋯ menu holds music, sound, cubby games and troublemakers switches, and the MIT license. "Just let me look" on
the welcome card switches the games and troublemakers off. Music and sound start on the first tap.

## Build and play

Node.js 20+ and no npm dependencies.

```bash
npm run build:site                      # all three apps into site/, ORBIT Play in site/orbit-play/
python3 -m http.server 4173 --directory site
```

The ORBIT Play page is one offline HTML file (about 7.7 MB, everything inlined, no network requests). Pass
`--site-url <public URL>` when you host it, so result cards get a QR code to the room.

## Where the code is

- `apps/orbit-play/app.json`: name, the play files in tap order, the 5 Hi3D models (`hi3d-*-play.glb`).
- `apps/orbit-play/content.json`, `patches.json`: the Pocket Things row and the welcome copy.
- `apps/orbit-play/play-core.js`: hook bus, props, characters, UI kit, stickers, result card, arcade shell, daily
  rounds, settings, module buttons (`LUMEN.tools.add`).
- `apps/orbit-play/play-*.js`: one feature each (tempers, secret, clean, stickers, visitors, micro, galaxy, td, run,
  cat, match, jar, claw, spot, poker, photo, gift, duo).
- `src/index.html`: the cabinet engine; it only gained empty `PLAY` hooks (they do nothing for the other apps).
- `docs/play/PLAY_API.md`: how a feature plugs in. `docs/play/research/`: the 1,000-game list that shaped the games.

## Checks

```bash
npm test                                                   # the original 107 tests
node scripts/play-qa.mjs --site site/orbit-play --steps qa/<name>.mjs --pin 1 [--w 390 --h 844 --mobile] [--reduced]
LUMEN_FILE=$PWD/site/orbit-play/index.html node scripts/play-qa.mjs --site site/orbit-play --steps qa/offline.mjs --pin 1
```

One step file per feature (`core`, `core2`, `tempers`, `micro`, `galaxy`, `clean`, `visitors`, `stickers`,
`secret`, `photo`, `td`, `run`, `cat`, `match`, `jar`, `claw`, `spot`, `poker`, `gift`, `duo`), plus `mix` (real
window resizes while every game runs) and `offline` (the single file opened from disk). `play-qa.mjs` uses the
local Google Chrome headless and fails on any page error or remote request.

## Known limits

- On a heavily loaded machine the desktop galaxy suite's double-tap step can need its retries (headless input is
  acknowledged late); run that suite alone.

Saved files carry the decorations: earned stickers, stickers stuck on the shelf and the opened secret drawer go
into the exported HTML and are imported once when that file is opened (`qa/carry.mjs`).

The demo person and memories are fictional. Code under the MIT license (see `LICENSE`).
