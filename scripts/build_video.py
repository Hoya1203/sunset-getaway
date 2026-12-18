#!/usr/bin/env python3
"""Build the SUNSET GETAWAY demo video (1920x1080, <=5 min):
   real gameplay clips + AI narration (edge-tts) + captions + synthwave music bed.

   python3 scripts/build_video.py
"""
import json, os, subprocess, sys, textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SUB = ROOT / "submission"
CLIPS = SUB / "clips"
WORK = SUB / "video_build"
WORK.mkdir(parents=True, exist_ok=True)
FONT_DIR = Path("/workspace/.local/share/fonts")
W, H = 1920, 1080

SCENES = [
    {"id": "01_title", "kind": "image", "src": "docs/shots/final_title.png", "num": "01", "head": "SUNSET GETAWAY", "min": 9.0,
     "say": "This is Sunset Getaway: a golden-hour coastal crime-driver sandbox, built with AI for the Ultimate AI Game Hackathon. Golden hour, empty tank — one last job."},
    {"id": "02_start", "kind": "clip", "segs": [("clip1_ui.webm", 0.7, 7.6)], "num": "02", "head": "START SHIFT",
     "say": "Hit Start, and you're the wheelman of Palmaro Coast. Your dispatcher — the Fixer — calls with a job. Accept, and the clock starts."},
    {"id": "03_job", "kind": "clip", "segs": [("clip2_delivery.webm", 1.5, 11.9)], "num": "03", "head": "THE JOB",
     "say": "Every contract is generated on the fly — package runs, VIP rides, hot cargo, checkpoint sprints. Follow the cyan GPS line, grab the cargo, and beat the timer."},
    {"id": "04_twist", "kind": "clip", "segs": [("clip2_delivery.webm", 15.2, 6.2)], "num": "04", "head": "CHANGE OF PLAN",
     "say": "And the Fixer is watching. Its AI director can reroute your drop mid-job — new destination, bigger payout, a thirty-five percent bonus."},
    {"id": "05_paid", "kind": "clip", "segs": [("clip2_delivery.webm", 27.0, 6.0)], "num": "05", "head": "PAID",
     "say": "Deliver clean and the payout lands — plus a time tip, reputation, and the next offer already ringing."},
    {"id": "06_drift", "kind": "clip", "segs": [("clip4a_drift.webm", 1.55, 1.8), ("clip4b_nitro.webm", 0.95, 1.5)], "slow": 0.78,
     "num": "06", "head": "DRIFT & NITRO",
     "say": "The handling is pure arcade: handbrake drifts, tire smoke, and a nitro tank for when the sirens get loud."},
    {"id": "07_chase", "kind": "clip", "segs": [("clip3_heatrun.webm", 24.0, 3.4), ("clip3_heatrun.webm", 32.2, 7.2)], "num": "07", "head": "HOT CARGO & HEAT",
     "say": "Hot cargo turns the city against you. Wanted stars bring police cruisers that route through the streets with A-star pathfinding. Break line of sight and the heat cools — or respray it away at the garage."},
    {"id": "08_garage", "kind": "clip", "segs": [("clip5_garage.webm", 1.35, 5.65)], "num": "08", "head": "RAY'S GARAGE",
     "say": "Cash goes into Ray's Garage: engine, tires, nitro, body kit — and a respray to wash the heat away."},
    {"id": "09_underhood", "kind": "slide", "slide": "underhood", "min": 14.5, "num": "09", "head": "UNDER THE HOOD",
     "say": "Under the hood: the Fixer mission director, a radio DJ that writes lines from live state, A-star driver AI, and a seeded procedural city. Vanilla JavaScript, Canvas and Web Audio. Zero dependencies, zero API keys — and twenty-seven of twenty-seven unit tests pass in your browser."},
    {"id": "10_outro", "kind": "slide", "slide": "outro", "min": 10.0, "num": "10", "head": "",
     "say": "Sunset Getaway is free to play right now, at sunset-getaway dot pages dot dev. Built with AI by Juho Lee. See you on the coast."},
]

VOICE = "en-US-AriaNeural"


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        print("CMD FAILED:", " ".join(map(str, cmd))[:300]); print(r.stderr[-1200:]); sys.exit(1)
    return r.stdout


def font(name, size):
    return ImageFont.truetype(str(FONT_DIR / name), size)


def probe_dur(path):
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).strip())


def tts(scene):
    out = WORK / f"{scene['id']}.mp3"
    if not out.exists() or out.stat().st_size < 1000:
        txt = scene["say"].replace('"', "'")
        run([sys.executable, "-m", "edge_tts", "--voice", VOICE, "--rate=+4%", "--text", txt, "--write-media", str(out)])
    return out, probe_dur(out)


def wrap(draw, text, fnt, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=fnt) <= max_w:
            cur = trial
        else:
            lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines


def make_overlay(scene, path):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    is_clip = scene["kind"] == "clip"
    # top-left chapter badge (non-clip scenes)
    if not is_clip and scene.get("num"):
        f_head = font("Pretendard-Bold.otf", 26)
        label = f"{scene['num']}  ·  {scene['head']}"
        tw = d.textlength(label, font=f_head) + 44
        d.rounded_rectangle((44, 34, 44 + tw + 70, 92), radius=16, fill=(16, 9, 42, 200), outline=(255, 209, 102, 190), width=2)
        d.text((64, 50), "SUNSET GETAWAY", font=font("Pretendard-Bold.otf", 20), fill=(255, 209, 102, 255))
        d.text((64 + d.textlength("SUNSET GETAWAY", font=font("Pretendard-Bold.otf", 20)) + 22, 47), label, font=f_head, fill=(255, 255, 255, 250))
    # bottom caption
    cap = scene["say"]
    if is_clip:
        # clip scenes: the game frame sits in the top 1920x900; a solid subtitle band fills the bottom 180px
        band_y = 900
        d.rectangle((0, band_y, W, H), fill=(14, 8, 38, 252))
        d.rectangle((0, band_y, W, band_y + 3), fill=(76, 201, 240, 220))
        cap_x0 = 70
        if scene.get("num"):
            label = f"{scene['num']}  ·  {scene['head']}"
            f_head = font("Pretendard-Black.otf", 26)
            tw = d.textlength(label, font=f_head)
            d.rounded_rectangle((44, band_y + 34, 44 + tw + 48, band_y + 84), radius=13, fill=(255, 209, 102, 255))
            d.text((68, band_y + 42), label, font=f_head, fill=(28, 16, 52, 255))
            d.text((46, band_y + 98), "sunset-getaway.pages.dev", font=font("Pretendard-Medium.otf", 16), fill=(168, 158, 208, 255))
            cap_x0 = 44 + tw + 48 + 44
        f_cap = font("Pretendard-SemiBold.otf", 31)
        max_w = W - cap_x0 - 56
        lines = wrap(d, cap, f_cap, max_w)[:3]
        line_h = 42
        total_h = len(lines) * line_h
        ty = band_y + (H - band_y - total_h) // 2 - 2
        for i, line in enumerate(lines):
            d.text((cap_x0, ty + i * line_h), line, font=f_cap, fill=(250, 246, 255, 255))
    else:
        f_cap = font("Pretendard-SemiBold.otf", 36)
        lines = wrap(d, cap, f_cap, 1680)[:3]
        line_h = 50
        bar_h = 36 + len(lines) * line_h
        y0 = H - 40 - bar_h
        d.rounded_rectangle((60, y0, W - 60, H - 40), radius=22, fill=(14, 8, 38, 215), outline=(76, 201, 240, 150), width=2)
        for i, line in enumerate(lines):
            d.text((W // 2, y0 + 18 + i * line_h), line, font=f_cap, fill=(250, 246, 255, 255), anchor="ma")
    img.save(path)
    return path


def build_slide(name, path):
    if name == "underhood":
        base = Image.new("RGB", (W, H), (18, 11, 44))
        d = ImageDraw.Draw(base)
        # gradient
        for y in range(H):
            t = y / H
            d.line([(0, y), (W, y)], fill=(int(20 + 26 * t), int(11 + 10 * t), int(46 + 30 * t)))
        d.text((80, 108), "UNDER THE HOOD", font=font("Pretendard-Black.otf", 76), fill=(255, 209, 102))
        d.text((84, 206), "Original systems, zero dependencies, zero API keys", font=font("Pretendard-Medium.otf", 30), fill=(220, 208, 248))
        bullets = [
            ("The Fixer — AI mission director", "state-driven contracts, adaptive difficulty, mid-job twists"),
            ("NEON FM 88.8 — generative radio DJ", "lines composed from live heat, district and mission state"),
            ("Driver AI & GPS — A* pathfinding", "police pursuit with line-of-sight, lane-following traffic"),
            ("Procedural Palmaro Coast", "one seed → 9×9 blocks, ~350 buildings, 12 landmarks"),
            ("Vanilla JS · Canvas 2D · Web Audio", "no frameworks, no build step, plays free forever"),
        ]
        y = 282
        for title, sub in bullets:
            d.ellipse((86, y + 10, 106, y + 30), fill=(35, 213, 196))
            d.text((128, y), title, font=font("Pretendard-Bold.otf", 33), fill=(255, 255, 255))
            d.text((128, y + 42), sub, font=font("Pretendard-Regular.otf", 23), fill=(196, 184, 228))
            y += 94
        d.rounded_rectangle((82, y + 6, 470, y + 66), radius=16, fill=(35, 213, 196, 255))
        d.text((104, y + 15), "27 / 27 unit tests PASS", font=font("Pretendard-Black.otf", 30), fill=(8, 32, 30))
        # right: tests screenshot
        shot = Image.open(ROOT / "docs/shots/final_tests.png").convert("RGB")
        tw = 860
        th = int(shot.height * tw / shot.width)
        shot2 = shot.resize((tw, th), Image.LANCZOS)
        x0 = W - tw - 72; y0 = 108
        card = Image.new("RGB", (tw + 16, th + 16), (76, 201, 240))
        card.paste(shot2, (8, 8))
        base.paste(card, (x0 - 8, y0 - 8))
        d.text((x0, y0 + th + 22), "Live test page: sunset-getaway.pages.dev/tests.html", font=font("Pretendard-Regular.otf", 22), fill=(180, 170, 215))
        # small strip of cover bottom right? skip
        base.save(path)
    elif name == "outro":
        cov = Image.open(ROOT / "assets/cover.png").convert("RGB")
        # crop to 16:9
        cw, ch = cov.size
        target = W / H
        if cw / ch > target:
            nw = int(ch * target); cov = cov.crop(((cw - nw) // 2, 0, (cw + nw) // 2, ch))
        else:
            nh = int(cw / target); cov = cov.crop((0, (ch - nh) // 2, cw, (ch + nh) // 2))
        cov = cov.resize((W, H), Image.LANCZOS)
        shade = Image.new("RGBA", (W, H), (12, 6, 36, 0))
        ds = ImageDraw.Draw(shade)
        for y in range(H):
            a = int(60 + 175 * max(0, (y / H - 0.25)) / 0.75)
            ds.line([(0, y), (W, y)], fill=(12, 6, 36, min(240, a)))
        base = Image.alpha_composite(cov.convert("RGBA"), shade).convert("RGB")
        d = ImageDraw.Draw(base)
        d.text((W // 2, 250), "SUNSET", font=font("Pretendard-Black.otf", 170), fill=(255, 255, 255), anchor="ma")
        d.text((W // 2, 400), "GETAWAY", font=font("Pretendard-Black.otf", 170), fill=(255, 93, 143), anchor="ma")
        d.rounded_rectangle((W // 2 - 560, 660, W // 2 + 560, 760), radius=28, fill=(255, 209, 102, 255))
        d.text((W // 2, 684), "PLAY FREE  →  sunset-getaway.pages.dev", font=font("Pretendard-Black.otf", 44), fill=(28, 16, 52), anchor="ma")
        d.text((W // 2, 820), "github.com/Hoya1203/sunset-getaway", font=font("Pretendard-SemiBold.otf", 32), fill=(232, 222, 252), anchor="ma")
        d.text((W // 2, 880), "Built with AI by Juho Lee  ·  Ultimate AI Game Hackathon 2027", font=font("Pretendard-Regular.otf", 28), fill=(200, 188, 232), anchor="ma")
        base.save(path)
    return path


def make_bg(scene, scene_dur):
    """Returns a silent video track (1920x1080, 30fps, length scene_dur) for the scene."""
    bg = WORK / f"{scene['id']}_bg.mp4"
    if scene["kind"] == "image":
        src = ROOT / scene["src"]
        run(["ffmpeg", "-y", "-loop", "1", "-framerate", "30", "-t", f"{scene_dur:.2f}", "-i", str(src),
             "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps=30,format=yuv420p",
             "-c:v", "libx264", "-preset", "fast", "-crf", "20", str(bg)])
    elif scene["kind"] == "slide":
        img = WORK / f"{scene['id']}_slide.png"
        build_slide(scene["slide"], img)
        run(["ffmpeg", "-y", "-loop", "1", "-framerate", "30", "-t", f"{scene_dur:.2f}", "-i", str(img),
             "-vf", f"setsar=1,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "fast", "-crf", "20", str(bg)])
    else:
        # clip scene: concat trimmed segments (with optional slowdown), pad with last frame to scene_dur
        inputs, fparts, labels = [], [], []
        slow = scene.get("slow", 1.0)
        for i, (name, ss, dur) in enumerate(scene["segs"]):
            inputs += ["-ss", f"{ss}", "-t", f"{dur}", "-i", str(CLIPS / name)]
            pts = f"setpts={1/slow:.4f}*(PTS-STARTPTS)" if slow != 1.0 else "setpts=PTS-STARTPTS"
            fparts.append(f"[{i}:v]{pts},fps=30,scale=1920:900:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:0:color=0x0e0826,setsar=1[v{i}]")
            labels.append(f"[v{i}]")
        if len(labels) == 1:
            fc = fparts[0].rsplit('[v0]', 1)[0] + f",tpad=stop_mode=clone:stop_duration={scene_dur:.2f},format=yuv420p[out]"
            run(["ffmpeg", "-y", *inputs, "-filter_complex", fc, "-map", "[out]", "-t", f"{scene_dur:.2f}",
                 "-r", "30", "-c:v", "libx264", "-preset", "fast", "-crf", "20", str(bg)])
        else:
            fc = ";".join(fparts) + f";{''.join(labels)}concat=n={len(labels)}:v=1:a=0,tpad=stop_mode=clone:stop_duration={scene_dur:.2f},format=yuv420p[out]"
            run(["ffmpeg", "-y", *inputs, "-filter_complex", fc, "-map", "[out]", "-t", f"{scene_dur:.2f}",
                 "-r", "30", "-c:v", "libx264", "-preset", "fast", "-crf", "20", str(bg)])
    return bg


def main():
    total = 0.0
    scene_files = []
    for sc in SCENES:
        narr, nd = tts(sc)
        # clip natural length
        nat = 0.0
        if sc["kind"] == "clip":
            slow = sc.get("slow", 1.0)
            nat = sum(d for _, _, d in sc["segs"]) / slow
        dur = max(nat, nd + 0.9, sc.get("min", 0))
        dur = round(dur + 0.05, 2)
        print(f"{sc['id']}: narr {nd:.1f}s, natural {nat:.1f}s -> scene {dur:.1f}s")
        ov = make_overlay(sc, WORK / f"{sc['id']}_overlay.png")
        bg = make_bg(sc, dur)
        out = WORK / f"{sc['id']}.mp4"
        fc = f"[1:v]format=rgba[ov];[0:v][ov]overlay=0:0:format=auto,fps=30,format=yuv420p[v];[2:a]adelay=350|350,apad[a]"
        run(["ffmpeg", "-y", "-i", str(bg), "-loop", "1", "-framerate", "30", "-i", str(ov), "-i", str(narr),
             "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", f"{dur:.2f}", "-r", "30",
             "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", str(out)])
        scene_files.append(out)
        total += dur
    # concat
    lst = WORK / "concat.txt"
    lst.write_text("\n".join(f"file '{p}'" for p in scene_files) + "\n")
    joined = WORK / "joined.mp4"
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(joined)])
    total_dur = probe_dur(joined)
    print("joined duration:", total_dur)
    # mix music bed under narration
    music = SUB / "music_bed.mp3"
    final = SUB / "demo.mp4"
    if music.exists():
        fc = f"[0:a]volume=1.0[n];[1:a]volume=0.14,afade=t=in:st=0:d=1.5,afade=t=out:st={max(0,total_dur-3):.2f}:d=3[m];[n][m]amix=inputs=2:normalize=0:duration=first[a]"
        run(["ffmpeg", "-y", "-i", str(joined), "-stream_loop", "-1", "-i", str(music), "-filter_complex", fc,
             "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
             "-t", f"{total_dur:.2f}", str(final)])
    else:
        run(["ffmpeg", "-y", "-i", str(joined), "-c", "copy", str(final)])
    print("FINAL:", final, os.path.getsize(final), "bytes,", probe_dur(final), "s")


if __name__ == "__main__":
    main()
