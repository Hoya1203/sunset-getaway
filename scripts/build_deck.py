#!/usr/bin/env python3
"""Build submission/SUNSET_GETAWAY_presentation.pdf — 10 slides, 1920x1080, rendered with PIL + Pretendard."""
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "docs/shots"
FONTS = Path("/workspace/.local/share/fonts")
OUT = ROOT / "submission" / "SUNSET_GETAWAY_presentation.pdf"
SLIDES_DIR = ROOT / "submission" / "deck"
SLIDES_DIR.mkdir(exist_ok=True)
W, H = 1920, 1080

INK = (18, 11, 44)
INK2 = (32, 20, 72)
GOLD = (255, 209, 102)
PINK = (255, 93, 143)
CYAN = (76, 201, 240)
TEAL = (35, 213, 196)
WHITE = (248, 245, 255)
MUTED = (185, 174, 224)


def F(weight, size):
    return ImageFont.truetype(str(FONTS / f"Pretendard-{weight}.otf"), size)


def bg(w=W, h=H, top=(22, 12, 52), bot=(10, 6, 28)):
    img = Image.new("RGB", (w, h), top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=(int(top[0] + (bot[0] - top[0]) * t), int(top[1] + (bot[1] - top[1]) * t), int(top[2] + (bot[2] - top[2]) * t)))
    return img


def wrap(d, text, f, max_w):
    out = []
    for para in text.split("\n"):
        cur = ""
        for w in para.split(" "):
            t = (cur + " " + w).strip()
            if d.textlength(t, font=f) <= max_w:
                cur = t
            else:
                if cur: out.append(cur)
                cur = w
        out.append(cur)
    return out


def text_block(d, x, y, text, f, fill, max_w, line_h=None, bullet=None, bullet_color=None):
    lh = line_h or int(f.size * 1.42)
    lines = wrap(d, text, f, max_w - (44 if bullet else 0))
    yy = y
    for i, ln in enumerate(lines):
        if bullet and i == 0:
            d.ellipse((x, yy + lh * 0.32, x + 16, yy + lh * 0.32 + 16), fill=bullet_color or TEAL)
        d.text((x + (40 if bullet else 0), yy), ln, font=f, fill=fill)
        yy += lh
    return yy


def card(img, box, radius=28, fill=(28, 17, 66, 230), outline=(255, 255, 255, 28), width=2):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)
    img.alpha_composite(layer)


def paste_shot(img, path, x, y, w, border=CYAN, bw=8, radius=18):
    shot = Image.open(path).convert("RGB")
    h = int(shot.height * w / shot.width)
    shot = shot.resize((w, h), Image.LANCZOS)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((x - bw - 2, y - bw - 2, x + w + bw + 2, y + h + bw + 2), radius=radius + 6, fill=border + (255,))
    img.alpha_composite(layer)
    img.paste(shot, (x, y))
    return h


def header(d, num, title, kicker="SUNSET GETAWAY  ·  ULTIMATE AI GAME HACKATHON 2027"):
    d.text((96, 58), kicker, font=F("Bold", 24), fill=GOLD)
    d.text((96, 96), title, font=F("Black", 66), fill=WHITE)
    d.text((W - 96, 70), f"{num:02d}", font=F("Black", 54), fill=(255, 255, 255, 60), anchor="ra")
    d.rectangle((96, 190, 420, 196), fill=PINK)


def base():
    im = bg().convert("RGBA")
    return im


slides = []

# ---------------------------------------------------------------- 1. cover
cov = Image.open(ROOT / "assets/cover.png").convert("RGB")
cw, ch = cov.size
tw = W; th = int(ch * tw / cw)
cov = cov.resize((tw, th), Image.LANCZOS).crop((0, 0, W, H)) if th >= H else cov.resize((W, int(ch * tw / cw)), Image.LANCZOS)
if cov.height < H:
    c2 = Image.new("RGB", (W, H)); c2.paste(cov, (0, (H - cov.height) // 2)); cov = c2
else:
    cov = cov.crop((0, (cov.height - H) // 2, W, (cov.height + H) // 2))
s = cov.convert("RGBA")
shade = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ds = ImageDraw.Draw(shade)
for x in range(W):
    a = int(245 * max(0, 1 - x / (W * 0.62)))
    ds.line([(x, 0), (x, H)], fill=(14, 7, 38, a))
for y in range(H):
    a = int(150 * max(0, (y / H - 0.55)) / 0.45)
    ds.line([(0, y), (W, y)], fill=(14, 7, 38, a))
s = Image.alpha_composite(s, shade)
d = ImageDraw.Draw(s)
d.text((110, 150), "ULTIMATE AI GAME HACKATHON  ·  STARFIELD LABS  ·  SOLO ENTRY", font=F("Bold", 28), fill=GOLD)
d.text((100, 230), "SUNSET", font=F("Black", 190), fill=WHITE)
d.text((100, 400), "GETAWAY", font=F("Black", 190), fill=PINK)
d.text((112, 640), "Golden hour. Empty tank. One last job.", font=F("Bold", 50), fill=(255, 232, 196))
d.text((112, 716), "A golden-hour coastal crime-driver sandbox — built with AI.", font=F("Medium", 34), fill=(226, 214, 250))
d.rounded_rectangle((110, 800, 900, 858), radius=29, fill=GOLD)
d.text((134, 812), "PLAY FREE  →  sunset-getaway.pages.dev", font=F("Black", 30), fill=(28, 16, 52))
d.text((112, 890), "github.com/Hoya1203/sunset-getaway   ·   youtu.be/J-dPpljrZJw   ·   /tests.html", font=F("SemiBold", 26), fill=(220, 208, 248))
d.text((112, 970), "Juho Lee (@Hoya1203)  ·  Busan, South Korea  ·  December 2026", font=F("Medium", 26), fill=(180, 168, 214))
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 2. the pitch
s = base(); d = ImageDraw.Draw(s)
header(d, 2, "THE PITCH")
d.text((96, 236), "GTA-inspired open-world energy — 100% original, 100% in the browser.", font=F("SemiBold", 31), fill=(255, 232, 196))
boxes = [
    ("OPEN-WORLD CITY", "Procedural Palmaro Coast — 9×9 blocks, ~350 buildings, 12 neon landmarks, beach, marina, traffic.", GOLD),
    ("THE FIXER (AI)", "An adaptive mission director generates contracts, writes the briefs and reroutes drops mid-job.", PINK),
    ("HEAT & CARS", "0–5★ wanted system, A* police pursuit with line of sight, handbrake drifts, nitro, damage.", CYAN),
    ("ALWAYS FREE", "Zero dependencies. Zero API keys. Zero cost to play — judges and players forever.", TEAL),
]
bx, by = 96, 320
for i, (title, body, col) in enumerate(boxes):
    x = bx + (i % 2) * 420; y = by + (i // 2) * 300
    card(s, (x, y, x + 392, y + 272), radius=24)
    d.rounded_rectangle((x + 26, y + 26, x + 26 + 8, y + 74), radius=4, fill=col)
    d.text((x + 50, y + 26), title, font=F("Black", 27), fill=col)
    text_block(d, x + 28, y + 84, body, F("Regular", 24), WHITE, 336, line_h=34)
paste_shot(s, SHOTS / "final_drive.png", 960, 236, 864, border=CYAN)
paste_shot(s, SHOTS / "final_twist.png", 960, 690, 416, border=PINK, bw=5)
paste_shot(s, SHOTS / "final_chase.png", 1408, 690, 416, border=GOLD, bw=5)
d.text((96, 980), "Everything on screen — code, city, sound, text — was made for this entry.", font=F("Medium", 26), fill=MUTED)
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 3. gameplay
s = base(); d = ImageDraw.Draw(s)
header(d, 3, "HOW IT PLAYS")
paste_shot(s, SHOTS / "final_drive.png", 96, 240, 820, border=CYAN)
steps = [
    ("1", "The Fixer calls", "An offer card appears: job title, a generated brief, payout and timer. Press E to accept."),
    ("2", "Follow the GPS line", "A* routing paints the cyan route on the road and minimap to the pickup — then to the drop."),
    ("3", "Beat the clock", "Fragile cargo and VIP comfort lose value on impacts. Deliver clean for full pay + a time tip."),
    ("4", "Get paid, get louder", "Cash and reputation unlock richer jobs, 5 ranks and upgrades at Ray's Garage."),
]
yy = 236
for n, t, b in steps:
    card(s, (960, yy, 1824, yy + 162), radius=22)
    d.ellipse((984, yy + 26, 1040, yy + 82), fill=GOLD)
    d.text((1012, yy + 35), n, font=F("Black", 31), fill=(28, 16, 52), anchor="ma")
    d.text((1064, yy + 22), t, font=F("Black", 30), fill=WHITE)
    text_block(d, 1064, yy + 66, b, F("Regular", 22), (216, 206, 244), 740, line_h=29)
    yy += 172
# controls strip
card(s, (96, 918, 1824, 1034), radius=22)
d.text((130, 948), "CONTROLS", font=F("Black", 24), fill=GOLD)
d.text((300, 944), "W A S D / arrows drive   ·   Space handbrake drift   ·   Shift nitro   ·   E interact   ·   R reset   ·   P pause   ·   M mute", font=F("SemiBold", 25), fill=WHITE)
d.text((300, 986), "Touch controls (steer · gas/brake · drift · NOS · E) appear automatically on phones, portrait or landscape.", font=F("Regular", 21), fill=MUTED)
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 4. world & systems
s = base(); d = ImageDraw.Draw(s)
header(d, 4, "THE CITY & ITS RULES")
facts = [
    ("5,504² px", "seeded island world"),
    ("9 × 9", "city blocks on a road lattice"),
    ("12", "named neon landmarks"),
    ("~350", "procedural buildings"),
    ("0", "external assets or APIs"),
]
x = 96
for i, (big, sub) in enumerate(facts):
    card(s, (x, 236, x + 330, 396), radius=22)
    d.text((x + 26, 252), big, font=F("Black", 50), fill=GOLD if i % 2 == 0 else PINK)
    d.text((x + 26, 330), sub, font=F("Medium", 23), fill=MUTED)
    x += 352
paste_shot(s, SHOTS / "final_casino.png", 96, 436, 850, border=PINK)
bullet = [
    "One seed (mulberry32) generates the whole city — identical on every machine. Buildings subdivide into lots; parks, plazas, parking lots, palms and 12 landmark POIs are placed deterministically.",
    "Surfaces matter: sand and grass slow you down; plazas and parking lots are shortcuts through the grid.",
    "~20 civilian cars lane-follow the grid, yield to traffic ahead and wreck when hit — causing them raises heat.",
    "Collision uses a circle-vs-AABB solver against a 256 px spatial hash; line-of-sight is a sampled raycast across buildings — the same check powers police pursuit and the bust meter.",
]
yy = 440
for b in bullet:
    yy = text_block(d, 1000, yy, b, F("Regular", 25), (228, 220, 250), 820, line_h=36, bullet=True, bullet_color=TEAL) + 22
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 5. AI in the game
s = base(); d = ImageDraw.Draw(s)
header(d, 5, "AI IN THE GAME")
d.text((96, 222), "Local, deterministic and free at runtime — no API keys, no network, identical offline.", font=F("SemiBold", 32), fill=(255, 232, 196))
items = [
    ("THE FIXER — MISSION DIRECTOR", PINK,
     "src/director.js",
     ["Weighted sampling over 4 archetypes with recency penalties (delivery · VIP · hot cargo · sprint).",
      "Terms composed from reputation, distance, player location and an adaptive skill value that rises +0.06 on wins and falls −0.09 on fails.",
      "Grammar-written briefs from clients, items, places and flavours — and a mid-job 'Change of plan' twist (+35% pay, +12 s)."]),
    ("NEON FM 88.8 — DJ MARISOL", CYAN,
     "src/radio.js",
     ["13 line kinds generated from live state: wanted stars, district, client, destination, rank, crashes.",
      "A no-repeat window across 80+ templates; lines mention the actual place you're standing in."]),
    ("DRIVER AI & GPS — A*", GOLD,
     "src/pathfind.js · main.js",
     ["A* over the 10×10 intersection lattice for GPS routes and police pursuit.",
      "Cruisers switch to direct pursuit with velocity lead inside 440 px line of sight.",
      "Traffic follows lane-offset waypoints and brakes for cars ahead."]),
]
x = 96
for title, col, file, bl in items:
    w = 560
    card(s, (x, 300, x + w, 950), radius=24)
    d.rounded_rectangle((x + 26, 326, x + 34, 396), radius=4, fill=col)
    d.text((x + 52, 322), title, font=F("Black", 27), fill=col)
    d.text((x + 52, 360), file, font=F("SemiBold", 22), fill=MUTED)
    yy = 420
    for b in bl:
        yy = text_block(d, x + 30, yy, b, F("Regular", 23), WHITE, w - 60, line_h=33, bullet=True, bullet_color=col) + 20
    x += 588
d.text((96, 990), "Design choice: judges can play forever for free and results are reproducible — realism traded for zero cost.", font=F("Medium", 25), fill=MUTED)
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 6. heat & garage
s = base(); d = ImageDraw.Draw(s)
header(d, 6, "HEAT, COPS & PROGRESSION")
paste_shot(s, SHOTS / "final_chase.png", 96, 236, 790, border=GOLD)
paste_shot(s, SHOTS / "final_garage.png", 946, 236, 790, border=TEAL, bw=6)
blocks_left = [
    ("WANTED 0–5★", "Ramming traffic (+0.32), hitting cruisers (+0.25) and hot cargo (+2.2) raise heat. Spawn count scales with stars."),
    ("LOSING THEM", "No line of sight for 3 s → heat cools at 0.45★/s. Stand still next to a cruiser for 1.4 s → BUSTED (−25% cash). Or pay for a respray at Ray's Garage."),
    ("WRECKED", "Impacts above 110 px/s damage the chassis; at zero you're towed for $100."),
]
blocks_right = [
    ("UPGRADES", "Engine · Tires · Nitro · Body Kit — 4 levels each, priced 240–1,600, applied live to physics."),
    ("RANKS", "Rookie Wheelman → Coast Courier → Harbor Runner → Neon Runner → Sunset Legend (rep 0 → 6,000)."),
    ("SAVED", "Cash, rep and upgrades persist in localStorage; corrupt saves fall back to defaults."),
]
for xcol, blocks in ((96, blocks_left), (1000, blocks_right)):
    yy = 700
    for t, b in blocks:
        d.text((xcol, yy), t, font=F("Black", 26), fill=GOLD)
        yy = text_block(d, xcol, yy + 38, b, F("Regular", 23), WHITE, 820, line_h=32) + 18
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 7. pipeline AI
s = base(); d = ImageDraw.Draw(s)
header(d, 7, "HOW AI WAS USED (PIPELINE)")
rows = [
    ("AI coding agent", "Claude via Pickle", "Co-wrote all ~4,000 lines: architecture, game systems, 27 unit tests, Playwright E2E + mobile scripts, README, deck, this video's script. Directed and reviewed by Juho Lee."),
    ("Text-to-image model", "AI image generation", "assets/cover.png — the key art on the title screen and YouTube thumbnail. Disclosed as AI-generated."),
    ("Text-to-speech", "edge-tts · en-US-AriaNeural", "Narration for the 1:57 demo video (script AI-drafted, reviewed by the author)."),
    ("Procedural audio", "Web Audio synthesis", "Every in-game sound — engine, skid, siren, crashes, jingles, 4-chord synthwave radio loop — generated in code, no samples."),
    ("Typeface", "Pretendard (SIL OFL 1.1)", "The only third-party asset: Latin-subset woff2, ~21 KB per weight."),
]
yy = 240
for name, tool, what in rows:
    card(s, (96, yy, 1824, yy + 140), radius=20)
    d.text((126, yy + 30), name, font=F("Black", 27), fill=GOLD)
    d.text((126, yy + 76), tool, font=F("SemiBold", 22), fill=CYAN)
    text_block(d, 600, yy + 26, what, F("Regular", 24), WHITE, 1190, line_h=33)
    yy += 156
d.text((96, 1020), "Originality: no GTA characters, art, map, music or trademarks. Every building, car, name and line comes from this repo.", font=F("Medium", 24), fill=MUTED)
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 8. architecture
s = base(); d = ImageDraw.Draw(s)
header(d, 8, "TECHNICAL ARCHITECTURE")
tree = [
    ("index.html + css/", "DOM HUD, overlays, responsive & touch layout — loads ES modules, no bundler."),
    ("src/config.js · rng.js", "tuned constants, tile kinds, math helpers; mulberry32 seeded RNG."),
    ("src/city.js", "procedural city: tiles, blocks, buildings, POIs, colliders, spatial hash, LOS."),
    ("src/pathfind.js", "A* lattice pathfinding · GPS route · sprint checkpoints."),
    ("src/physics.js", "pure arcade car step + circle-vs-AABB collisions + upgrade specs."),
    ("src/director.js · missions.js", "the Fixer AI + pure mission lifecycle (tick, damage, twist, payout)."),
    ("src/radio.js · audio.js", "DJ grammar; procedural Web Audio graph + 16th-note sequencer."),
    ("src/render.js · hud.js · main.js", "chunk-cached Canvas 2D renderer; diffed DOM HUD; fixed 60 Hz loop."),
    ("tests.html + tests/", "27 deterministic unit tests — open in any browser, no build step."),
]
card(s, (96, 240, 1030, 1010), radius=24)
yy = 268
for name, desc in tree:
    d.text((128, yy), name, font=F("Bold", 24), fill=CYAN)
    yy += 30
    yy = text_block(d, 148, yy, desc, F("Regular", 21), (220, 212, 244), 840, line_h=28) + 12
props = [
    ("Deterministic simulation", "Fixed 1/60 s step with accumulator; pure modules with no DOM — testable and reproducible."),
    ("Chunked rendering", "The city is pre-painted into 512 px chunk canvases, created lazily and cached — 60 fps at 1920×1080 with no GPU."),
    ("Procedural sound", "One AudioContext graph: engine saw+triangle → lowpass, noise skid, square siren, look-ahead 16th-note synthwave sequencer."),
    ("Zero dependencies · zero build", "Plain ES modules, no frameworks, no trackers, no network after load."),
    ("Persistence & QA", "localStorage save; SunsetGetaway.getState() snapshot; ?debug=1 hooks for automated tests."),
]
yy = 240
for t, b in props:
    card(s, (1070, yy, 1824, yy + 142), radius=20)
    d.text((1096, yy + 18), t, font=F("Black", 25), fill=GOLD)
    text_block(d, 1096, yy + 56, b, F("Regular", 21), WHITE, 700, line_h=29)
    yy += 158
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 9. testing
s = base(); d = ImageDraw.Draw(s)
header(d, 9, "TESTING & VERIFICATION")
paste_shot(s, SHOTS / "final_tests.png", 96, 240, 760, border=TEAL, bw=6)
res = [
    ("27 / 27 unit tests pass", "RNG · city invariants · A* optimality · physics determinism, drift, collisions, bounds · Director contracts & adaptivity · mission lifecycle · radio."),
    ("End-to-end (Playwright, Chromium)", "title → drive → offer → accept → pickup → deliver → payout/rank-up; garage purchase; 2.2★ chase → BUSTED → continue; WRECKED → respawn; pause; twist (420 → 565); save across reload."),
    ("Systems measured", "Traffic 20/20 cars moving after 6 s · cop A* approach 260 → 75 px in 0.7 s · evade 1.2★ → 0 in ~6 s out of sight."),
    ("Mobile", "844×390 landscape & 390×844 portrait — touch steer/gas/drift/NOS work; gas button → 430 px/s."),
    ("Live deployment check", "sunset-getaway.pages.dev served from this repo; /tests.html reports ALL PASS — 27 / 27."),
]
yy = 236
for t, b in res:
    d.rounded_rectangle((900, yy + 4, 908, yy + 34), radius=4, fill=GOLD if "unit" in t or "Live" in t else CYAN)
    d.text((924, yy), t, font=F("Black", 27), fill=WHITE)
    yy = text_block(d, 926, yy + 40, b, F("Regular", 22), (222, 214, 246), 860, line_h=30) + 20
slides.append(s.convert("RGB"))

# ---------------------------------------------------------------- 10. links
s = base(); d = ImageDraw.Draw(s)
paste_shot(s, ROOT / "assets/cover.png", 96, 240, 900, border=GOLD, bw=6)
d.text((1060, 236), "PLAY IT NOW", font=F("Black", 64), fill=GOLD)
links = [
    ("Play free", "https://sunset-getaway.pages.dev", CYAN),
    ("Source (MIT)", "https://github.com/Hoya1203/sunset-getaway", WHITE),
    ("Trailer · 1:57", "https://youtu.be/J-dPpljrZJw", WHITE),
    ("Unit tests live", "https://sunset-getaway.pages.dev/tests.html", WHITE),
    ("Local run", "python3 -m http.server 8000 --directory .", MUTED),
]
yy = 340
for label, url, col in links:
    d.text((1060, yy), label, font=F("SemiBold", 24), fill=MUTED)
    d.text((1060, yy + 32), url, font=F("Bold", 32), fill=col)
    yy += 106
d.text((1060, 890), "Built with AI by Juho Lee (@Hoya1203)", font=F("Black", 34), fill=WHITE)
d.text((1060, 940), "Solo entry · Ultimate AI Game Hackathon 2027 · Starfield Labs", font=F("Medium", 26), fill=(216, 206, 244))
d.text((1060, 982), "No GTA assets. Original world, code, text & sound.", font=F("Medium", 24), fill=MUTED)
slides.append(s.convert("RGB"))

# save slides + pdf
paths = []
for i, im in enumerate(slides):
    p = SLIDES_DIR / f"slide_{i+1:02d}.png"
    im.save(p)
    paths.append(p)
first = Image.open(paths[0]).convert("RGB")
rest = [Image.open(p).convert("RGB") for p in paths[1:]]
first.save(OUT, save_all=True, append_images=rest, resolution=144.0)
print("PDF:", OUT, os.path.getsize(OUT), "bytes,", len(slides), "slides")
