# 🌴 SUNSET GETAWAY — Palmaro Coast

**A golden-hour coastal crime-driver sandbox — built with AI for the [Ultimate AI Game Hackathon](https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon) (Starfield Labs, 2026–27).**

> Golden hour. Empty tank. One last job.

You're the wheelman of **Palmaro Coast**. An adaptive dispatcher called **the Fixer** calls you with jobs — hot cargo, nervous VIPs, fragile freight, checkpoint bets — and the hotter the cargo, the louder the sirens. Drive, drift, outrun the cops, upgrade your ride at Ray's Garage and become a **Sunset Legend**.

**▶ Play now (free, in your browser):** **https://sunset-getaway.pages.dev**
**🎬 Trailer (1:57):** https://youtu.be/J-dPpljrZJw
**🧪 Unit tests (in-browser):** https://sunset-getaway.pages.dev/tests.html
**📄 Presentation (PDF):** [`submission/SUNSET_GETAWAY_presentation.pdf`](submission/SUNSET_GETAWAY_presentation.pdf)

![SUNSET GETAWAY key art](assets/cover.png)

---

## What it is

SUNSET GETAWAY is a complete, original top-down open-world driving game that runs in a single browser tab with **zero dependencies, zero network calls and zero runtime cost**. The whole island city — 9×9 blocks, ~350 buildings, palms, marina, beach ring, 12 named landmarks — is **procedurally generated from a seed**, so every player gets the same hand-crafted-feeling Palmaro Coast.

- **Arcade driving model** — throttle/brake/reverse, speed-sensitive steering, handbrake drift with tire smoke, nitro boost, surface grip (asphalt vs. sand/grass), collision damage.
- **Living city** — ~20 civilian cars cruising right-hand lanes at intersections, braking for each other and for you; 12 neon landmarks (Ray's Garage, Coral Casino, Palmaro Marina, Yacht Club, Neon Diner, Motel Azul, Old Harbor, Palm Heights, Pigeon Plaza, Starlight Arcade, Dock 9, Police HQ).
- **Police & wanted system (0–5★)** — cruisers route to you with A*, switch to direct pursuit with line-of-sight prediction, flash red/blue, and will box you in for a **BUSTED**. Break line of sight and the heat cools; respray at the garage to wash it away instantly.
- **4 mission archetypes, generated on the fly** — Package Run (fragile variants), VIP Ride (comfort meter), Hot Cargo heist (instant sirens), Checkpoint Sprint (3–6 checkpoint chain). Mid-mission **"Change of plan"** twists re-route your drop for +35% pay.
- **Progression** — cash, reputation, 5 ranks (Rookie Wheelman → Sunset Legend), and 4 upgrade lines × 4 levels at Ray's Garage (Engine, Tires, Nitro, Body Kit). Progress auto-saves in `localStorage`.
- **A radio that talks back** — NEON FM 88.8 with DJ Marisol, whose one-liners are generated from live game state (heat, mission, district, crashes, rank-ups) alongside a fully procedural synthwave soundtrack.
- **Inputs** — keyboard (WASD/arrows + Space drift + Shift nitro + E interact + R reset + P pause) and on-screen touch controls (steering, gas/brake, drift, nitro, interact) that appear automatically on phones in either orientation.

---

## How to play

| Action | Desktop | Touch |
|---|---|---|
| Accelerate / brake & reverse | `W` / `S` or `↑` / `↓` | ▲ / ▼ |
| Steer | `A` / `D` or `←` / `→` | ◀ / ▶ |
| Handbrake drift | `Space` | DRIFT |
| Nitro boost | `Shift` | NOS |
| Accept job / interact / close | `E` (or `Enter`) | E |
| Pause | `P` or `Esc` | ⏸ button |
| Mute | `M` | 🔊 button |
| Unstuck → nearest intersection | `R` | — |

**The loop:** wait for the Fixer's call (card, bottom-left) → press **E** to accept → follow the cyan GPS line → pick up at the gold beacon, deliver at the pink beacon before the clock runs out → get paid (+ time tip) → spend it at **Ray's Garage** (gold dot on the minimap) → harder, richer contracts follow because the Director adapts to your win/loss streak.

- Hitting traffic or cruisers raises **wanted stars**. Being close to a stopped cruiser fills the bust meter — the police cruiser's glow is your warning.
- Getting boxed in while stopped = **BUSTED** (lawyer fee). Chassis at 0 = **WRECKED** (tow fee).
- Fragile cargo / VIP comfort drop on impacts and cut your payout — smooth driving pays more.

---

## Screenshots

| | |
|---|---|
| ![Title](docs/shots/final_title.png) **Title screen** — key art (AI-generated) | ![Driving](docs/shots/final_drive.png) **Night Freight** — GPS route, offer card, HUD |
| ![Chase](docs/shots/final_chase.png) **Hot cargo** — 3★ and company | ![Garage](docs/shots/final_garage.png) **Ray's Garage** — upgrades & respray |
| ![Drift](docs/shots/final_drift.png) **Handbrake drift** — tire smoke & sparks | ![Twist](docs/shots/final_twist.png) **Change of plan** — the Director reroutes the drop |
| ![Mobile](docs/shots/final_mobile.png) **Touch controls** — landscape phone | ![Tests](docs/shots/final_tests.png) **27/27 in-browser unit tests** |

---

## How AI was used

The hackathon requires every project to say which tools and models were used, and what each one did. Here is the complete, honest account.

### A. In the game (the "AI" the player meets)

All in-game "AI" is **local, deterministic and free at runtime** — no API keys, no per-call billing, no network. That is a deliberate design choice: judges and players can play forever for free, and the game behaves identically offline.

| System | File | What it does |
|---|---|---|
| **The Fixer — Mission Director** | `src/director.js` | State-driven generative mission synthesis. Picks archetype via weighted sampling with recency penalties, composes contract terms (POIs, payout, timer, heat, fragility, twist chance) from reputation, location and an **adaptive skill value** that rises with win streaks and falls after fails. Writes each brief from a grammar of clients/items/places/flavours. Can issue a mid-mission reroute ("Change of plan") through `makeTwist()`. |
| **NEON FM 88.8 — DJ Marisol** | `src/radio.js` | A radio presenter whose lines are generated from a template grammar over live state (wanted level, district, client, destination, rank) with a no-repeat window, so the station comments on what you're actually doing. |
| **Driver AI — traffic & police** | `src/main.js`, `src/pathfind.js` | Civilian cars follow lane-offset paths on the road lattice, yield to cars ahead, and wreck realistically when hit. Police cruisers run **A\*** over the 10×10 intersection graph to your node, then switch to direct line-of-sight pursuit with velocity lead; they recycle from far away to flank you. |
| **GPS route AI** | `src/pathfind.js` | A\* pathfinding from your nearest intersection to the current objective, redrawn as the animated cyan route and on the minimap. |
| **Procedural city** | `src/city.js` | Seeded generator (mulberry32) — tile terrain, land/water/sand, block classification, recursive building-lot subdivision, POI placement, palm placement, collider spatial hash, LOS raycast. Same seed → identical city on every machine. |

### B. In the pipeline (how the build itself was made)

| Tool / model | Role |
|---|---|
| **AI coding agent (Claude via Pickle Pickle app)** | Co-writer of all ~4,000 lines of code in `src/` and `tests/`, architecture design, unit tests, Playwright end-to-end and mobile scripts, README, PDF deck and this video script. Acting on the direction, design brief and review of **Juho Lee**. Experience/UI decisions, feedback and final sign-off: Juho Lee. |
| **Generative image model (text-to-image)** | The key art / cover image `assets/cover.png` (the teal muscle car at golden hour in Palmaro Coast). Not from the game engine — clearly labeled here. No GTA art, logos, characters, map or audio was used. |
| **Text-to-speech (edge-tts, `en-US-AriaNeural`)** | Narration for the demo video. Script written by the AI agent and reviewed by the author. |
| **Procedural synthesis (Web Audio)** | Every sound in the game — engine, skid, siren, crashes, pickups, jingles and the 4-chord synthwave radio loop — is synthesized in code, not sampled. |
| **Pretendard (SIL OFL 1.1)** | UI typeface, subset to Latin woff2 (~21 KB per weight) and bundled under `assets/fonts/`. The only third-party asset in the game. |

**Originality:** every building, car, character name, street, mission text line, sound and pixel of gameplay is generated by this repository's own code or drawn for this project. No GTA (or any other game's) characters, art, maps, music or trademarks are used.

---

## Technical architecture

```
index.html            single page, HUD + overlays (DOM), loads src/main.js as ES modules
css/style.css         glass-panel HUD, title, garage, modals, responsive + touch layout
assets/               cover.png (AI key art), fonts/ (Pretendard woff2 subsets)
src/
  config.js           tuned constants, tile kinds, node math, surface multipliers
  rng.js              mulberry32 + seeded Rng helpers
  city.js             procedural Palmaro Coast: tiles, blocks, buildings, POIs, colliders, LOS
  pathfind.js         A* on the 10×10 intersection lattice, GPS route, random-walk checkpoints
  physics.js          pure arcade car step + circle-vs-AABB collision, car specs & upgrade costs
  director.js         the Fixer: generative mission director + adaptive difficulty + twist maker
  missions.js         pure mission lifecycle: tick, damage, twist, payout
  radio.js            NEON FM 88.8 DJ grammar + district naming
  audio.js            100% procedural Web Audio: engine, skid, siren, SFX, synthwave sequencer
  render.js           Canvas 2D: lazily cached 512px pre-rendered chunks, cars, particles, minimap
  hud.js              DOM HUD updates (diffed), speedometer canvas, minimap
  main.js             game loop (fixed 60 Hz sim + rAF render), traffic, cops, economy, input, save
tests.html + tests/tests.js   27 deterministic unit tests, run in any browser (no build step)
docs/shots/           screenshots used in README / deck
submission/           presentation PDF, source zip, video script
```

- **Deterministic simulation** — the sim runs at a fixed 1/60 s step with an accumulator (max 5 catch-up steps); physics, pathfinding and the mission director are pure modules with zero DOM references, which is why they're directly unit-testable and identically reproducible.
- **Rendering** — the static city is painted once per 512 px chunk and cached (lazy, only what the camera sees); per frame we draw chunks, the animated GPS route, cars, particles, floating texts, then screen-space nitro speed-lines, vignette and hit flashes. 1280×720 to 1920×1080 at 60 fps on the development Chromium with no GPU.
- **Audio** — a single AudioContext graph (engine saw+triangle → lowpass, noise skid bandpass, square siren, master/music buses) and a look-ahead 16th-note sequencer (Am–F–C–G, bass/pad/arp/hats) at 112 BPM. ~100 lines.
- **Zero dependencies, zero build** — plain ES modules; works from any static host. No trackers, no analytics, no external requests after load.
- **Persistence** — one `localStorage` key (`sunset-getaway.save.v1`) holds cash, rep, upgrades, totals and sound prefs; corrupt data falls back to defaults.
- **QA hooks** — `window.SunsetGetaway.getState()` is always available (read-only snapshot); `?debug=1` adds `__SG_DEBUG__` helpers (teleport, force offer, set heat, hurt, …) used only by the test scripts.

---

## Testing & verification

- **27 unit tests — `tests.html`** (run them live: https://sunset-getaway.pages.dev/tests.html): RNG determinism & ranges; city invariants (dimensions, POI-on-road entrances, no building on a road, collider hash ↔ point-in-building ↔ LOS); A\* optimality & adjacency; physics (acceleration/top-speed clamp/reverse/coast-to-stop, determinism bit-for-bit, steering only when moving, handbrake slip → drift state, collision push-out + impact, world-bounds clamping); Director (60 generated contracts across all types well-formed, no `undefined`/`NaN` in text, adaptive skill up/down, twist rules); rank thresholds; mission lifecycle (pickup → dropoff → complete, timeout fail, fragile/VIP payout reduction with floors, sprint checkpoint ordering, twist apply-once); radio (13 kinds × 25 lines clean & context-filled, no back-to-back repeats). **All 27 pass** on the deployed site and locally.
- **End-to-end (Playwright, Chromium):** title → start → drive → offer → accept → pickup → deliver → payout/rep/rank-up; garage open, buy upgrade (cash −320, engine Lv 1), close; heat 2.2 → 2 cops spawn → chase → BUSTED modal → continue (heat 0, hp restored); WRECKED modal → respawn; pause/resume; change-of-plan twist (drop moved, timer +12 s, payout 420 → 565); traffic flow (20/20 cars moving after 6 s, 0 stuck); cop A\* approach (260 → 75 px in 0.7 s); evade decay (1.2★ → 0 over ~6 s out of sight); save persistence across reload; mobile landscape 844×390 & portrait 390×844 touch input (gas button → 430 px/s).
- **Live deployment check:** https://sunset-getaway.pages.dev (Cloudflare Pages) served from this repo; `/tests.html` reports **✅ ALL PASS — 27 / 27**.

---

## Run locally

```bash
# any static server works — ES modules need http(s), not file://
python3 -m http.server 8000 --directory .
# open http://localhost:8000/          → play
# open http://localhost:8000/tests.html → unit tests
```

No install, no build, no environment variables, no API keys.

---

## Credits & license

- **Design, direction, testing & submission:** Juho Lee (@Hoya1203) — solo entry, Ultimate AI Game Hackathon 2027.
- **Code, systems, writing & QA scripts:** built with an AI coding agent (see *How AI was used*).
- **Key art:** generated with an AI text-to-image model.
- **UI font:** Pretendard (SIL Open Font License 1.1), Latin subset.
- **Code & game content:** MIT License — see [LICENSE](LICENSE).

SUNSET GETAWAY is an original work. It is not affiliated with, endorsed by, or containing any assets from Rockstar Games or the Grand Theft Auto series.
