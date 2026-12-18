#!/usr/bin/env python3
"""Record real gameplay clips (1920x1080) for the SUNSET GETAWAY demo video."""
import os, shutil, threading, http.server, socketserver, functools, time
os.environ["LD_LIBRARY_PATH"] = os.path.expanduser("~/.cache/aptsys/lib")
from playwright.sync_api import sync_playwright

ROOT = "/workspace/work/ultimate-ai-game-2027"
VID = ROOT + "/submission/clips"
os.makedirs(VID, exist_ok=True)
PORT = 8960

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=httpd.serve_forever, daemon=True).start()

CHROME = os.path.expanduser("~/.cache/chrome/chrome-linux64/chrome")
ARGS = ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--hide-scrollbars", "--force-color-profile=srgb"]


def new_rec(b, name):
    d = f"/workspace/work/_sg_rec_{name}"
    shutil.rmtree(d, ignore_errors=True); os.makedirs(d, exist_ok=True)
    ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1,
                        record_video_dir=d, record_video_size={"width": 1920, "height": 1080})
    pg = ctx.new_page()
    logs = []
    pg.on("pageerror", lambda e: logs.append(str(e)))
    return ctx, pg, logs, d


def finish(ctx, pg, d, out_name):
    vid = pg.video
    ctx.close()
    src = vid.path() if vid else None
    dst = f"{VID}/{out_name}"
    if src and os.path.exists(src):
        shutil.copyfile(src, dst)
    print("  saved", out_name, os.path.getsize(dst) if os.path.exists(dst) else "MISSING")


def st(pg): return pg.evaluate("SunsetGetaway.getState()")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=ARGS)

    # ---------- clip 1: title → start → Fixer calls → accept ----------
    ctx, pg, logs, d = new_rec(b, "ui")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); pg.wait_for_timeout(2600)
    pg.click("#startBtn"); pg.wait_for_timeout(700)
    # wait for the offer card to appear
    for _ in range(30):
        s = st(pg)
        if s["offer"]: break
        pg.wait_for_timeout(150)
    pg.wait_for_timeout(1400)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1800)
    finish(ctx, pg, d, "clip1_ui.webm")
    print("clip1 logs", logs[:3])

    # ---------- clip 2: delivery run with autopilot + change-of-plan twist ----------
    ctx, pg, logs, d = new_rec(b, "delivery")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); pg.wait_for_timeout(600)
    pg.click("#startBtn"); pg.wait_for_timeout(600)
    pg.evaluate("""() => { const c = __SG_DEBUG__.forceOffer('delivery'); c.twist = true; __SG_DEBUG__.accept();
        const m = __SG_DEBUG__.mission; m.totalTime = 17; m.timeLeft = 17; __SG_DEBUG__.autopilot(true); }""")
    t0 = time.time(); twist_done = False
    while time.time() - t0 < 30:
        pg.wait_for_timeout(200)
        s = st(pg)
        if not s["mission"]:
            break
    pg.wait_for_timeout(1700)
    finish(ctx, pg, d, "clip2_delivery.webm")
    print("clip2 logs", logs[:3], "final cash", s["cash"], "completed", s["completed"])

    # ---------- clip 3: hot cargo heatrun — pickup, sirens, police chase ----------
    ctx, pg, logs, d = new_rec(b, "heatrun")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); pg.wait_for_timeout(600)
    pg.click("#startBtn"); pg.wait_for_timeout(600)
    pg.evaluate("__SG_DEBUG__.forceOffer('heatrun'); __SG_DEBUG__.accept(); __SG_DEBUG__.autopilot(true);")
    t0 = time.time(); picked = None
    while time.time() - t0 < 40:
        pg.wait_for_timeout(180)
        s = st(pg)
        if s["mission"] and s["mission"]["phase"] == "dropoff" and picked is None:
            picked = time.time()
            pg.evaluate("__SG_DEBUG__.spawnCop(); __SG_DEBUG__.spawnCop();")
        if picked and time.time() - picked > 12.5:
            break
        if s["state"] != "playing" or not s["mission"]:
            break
        if picked:
            pg.evaluate("__SG_DEBUG__.setHp(100)")
    finish(ctx, pg, d, "clip3_heatrun.webm")
    print("clip3 logs", logs[:3], "picked", bool(picked), "state", st(pg)["state"], "heat", st(pg)["heat"])

    # ---------- clip 4: drift + nitro ----------
    ctx, pg, logs, d = new_rec(b, "drift")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); pg.wait_for_timeout(600)
    pg.click("#startBtn"); pg.wait_for_timeout(500)
    pg.evaluate("__SG_DEBUG__.teleport(1152, 2496); __SG_DEBUG__.face(0); __SG_DEBUG__.setVel(390, 0);")
    pg.keyboard.down("KeyW"); pg.keyboard.down("KeyD"); pg.keyboard.down("Space")
    pg.wait_for_timeout(700)
    pg.keyboard.up("KeyD"); pg.keyboard.up("Space")
    pg.wait_for_timeout(250)
    pg.evaluate("__SG_DEBUG__.teleport(1152, 2496); __SG_DEBUG__.face(0); __SG_DEBUG__.setVel(430, 0); __SG_DEBUG__.setNitro(100);")
    pg.keyboard.down("ShiftLeft")
    pg.wait_for_timeout(2000)
    pg.keyboard.up("ShiftLeft"); pg.keyboard.up("KeyW")
    pg.wait_for_timeout(500)
    finish(ctx, pg, d, "clip4_drift.webm")
    print("clip4 logs", logs[:3])

    # ---------- clip 5: garage — upgrades ----------
    ctx, pg, logs, d = new_rec(b, "garage")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); pg.wait_for_timeout(600)
    pg.click("#startBtn"); pg.wait_for_timeout(500)
    pg.evaluate("__SG_DEBUG__.addCash(900); __SG_DEBUG__.teleportToPoi('garage');")
    pg.wait_for_timeout(900)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1100)
    pg.click(".upg-card[data-upg='engine']"); pg.wait_for_timeout(800)
    pg.click(".upg-card[data-upg='tires']"); pg.wait_for_timeout(800)
    pg.click(".upg-card[data-upg='nitro']"); pg.wait_for_timeout(900)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(700)
    finish(ctx, pg, d, "clip5_garage.webm")
    print("clip5 logs", logs[:3])

    b.close()
print("done")
