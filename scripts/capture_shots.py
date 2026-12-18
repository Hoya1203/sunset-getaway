#!/usr/bin/env python3
"""Capture curated 1920x1080 screenshots for docs/README/deck from a local server."""
import os, threading, http.server, socketserver, functools, sys
os.environ["LD_LIBRARY_PATH"] = os.path.expanduser("~/.cache/aptsys/lib")
from playwright.sync_api import sync_playwright

ROOT = "/workspace/work/ultimate-ai-game-2027"
SHOTS = ROOT + "/docs/shots"
PORT = 8950

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=httpd.serve_forever, daemon=True).start()

def st(pg): return pg.evaluate("SunsetGetaway.getState()")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.path.expanduser("~/.cache/chrome/chrome-linux64/chrome"),
                          args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    pg = ctx.new_page()
    logs = []
    pg.on("pageerror", lambda e: logs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1")
    pg.wait_for_timeout(1600)
    pg.screenshot(path=f"{SHOTS}/final_title.png")

    pg.click("#startBtn"); pg.wait_for_timeout(1000)

    # --- 1. delivery mission + driving with GPS route ---
    pg.evaluate("__SG_DEBUG__.forceOffer('delivery')")
    pg.evaluate("__SG_DEBUG__.accept()"); pg.wait_for_timeout(150)
    # put the player on a road node ~2 blocks from the pickup, facing it
    pg.evaluate("""() => { const t = __SG_DEBUG__.mission.pickup;
      const i = Math.max(0, Math.min(9, Math.round((t.x / 64 - 7) / 8)));
      const j = Math.max(0, Math.min(9, Math.round((t.y / 64 - 7) / 8)));
      const ni = Math.max(0, i - 2);
      __SG_DEBUG__.teleport((7 + 8 * ni) * 64, (7 + 8 * j) * 64);
    }""")
    pg.wait_for_timeout(300)
    pg.keyboard.down("KeyW"); pg.wait_for_timeout(1250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(120)
    pg.screenshot(path=f"{SHOTS}/final_drive.png")
    s = st(pg); print("drive:", s["mission"]["phase"], "speed", s["speed"])

    # --- 2. pickup moment ---
    pg.evaluate("__SG_DEBUG__.teleportToTarget()"); pg.wait_for_timeout(260)
    pg.screenshot(path=f"{SHOTS}/final_pickup.png")
    s = st(pg); print("pickup:", s["mission"] and s["mission"]["phase"])

    # --- 3. twist / change of plan (override drop + teleport in the same evaluate) ---
    pg.evaluate("""() => { const m=__SG_DEBUG__.mission; if(!m) return;
      m.drop={id:'yacht',name:'YACHT CLUB',x:4288,y:4064,short:'Y'};
      m.phase='dropoff'; m.twist=true; m.twistUsed=false; m.totalTime=2.2; m.age=1.35; m.timeLeft=0.9; m.payoutNow=560;
      __SG_DEBUG__.teleport(2496, 4032);
    }""")
    pg.wait_for_timeout(420)
    pg.screenshot(path=f"{SHOTS}/final_twist.png")
    s = st(pg); print("twist:", s["mission"] and (s["mission"]["phase"], s["mission"]["payout"]), "cash", s["cash"])

    # finish mission
    if st(pg)["mission"]:
        pg.evaluate("__SG_DEBUG__.teleportToTarget()"); pg.wait_for_timeout(300)
    pg.wait_for_timeout(400)

    # --- 4. drift shot ---
    pg.evaluate("__SG_DEBUG__.setHeat(0); __SG_DEBUG__.teleport(2496, 3008); __SG_DEBUG__.setVel(400, 0);")
    pg.keyboard.down("KeyW"); pg.keyboard.down("KeyD"); pg.keyboard.down("Space")
    pg.wait_for_timeout(470)
    pg.screenshot(path=f"{SHOTS}/final_drift.png")
    pg.keyboard.up("KeyW"); pg.keyboard.up("KeyD"); pg.keyboard.up("Space")
    s = st(pg); print("drift speed:", s["speed"], "state", s["state"])

    # --- 5. heatrun chase ---
    pg.wait_for_timeout(400)
    pg.evaluate("__SG_DEBUG__.setHp(100); __SG_DEBUG__.forceOffer('heatrun')"); pg.wait_for_timeout(100)
    pg.evaluate("__SG_DEBUG__.accept()"); pg.wait_for_timeout(150)
    pg.evaluate("__SG_DEBUG__.teleportToTarget()"); pg.wait_for_timeout(250)   # pickup -> heat 2.2
    pg.evaluate("""() => { __SG_DEBUG__.teleport(2496, 2496); __SG_DEBUG__.setHp(100);
      __SG_DEBUG__.spawnCop(); __SG_DEBUG__.spawnCop(); __SG_DEBUG__.spawnCop();
      const cs = __SG_DEBUG__.cops; const offs=[[-300,0],[-390,-60],[-360,110]];
      cs.forEach((c,i)=>{ if(offs[i]){ c.x=2496+offs[i][0]; c.y=2496+offs[i][1]; } c.repath=0; c.speed=250; }); }""")
    pg.wait_for_timeout(150)
    pg.screenshot(path=f"{SHOTS}/final_heatrun.png")
    pg.keyboard.down("KeyW"); pg.wait_for_timeout(1000)
    pg.screenshot(path=f"{SHOTS}/final_chase.png")
    pg.keyboard.up("KeyW")
    s = st(pg); print("chase:", s["heat"], "cops", s["cops"], "state", s["state"], "hp", s["hp"])

    # --- 6. garage ---
    if st(pg)["state"] == "playing":
        pg.evaluate("__SG_DEBUG__.setHeat(0); __SG_DEBUG__.teleportToPoi('garage')"); pg.wait_for_timeout(300)
        pg.keyboard.press("KeyE"); pg.wait_for_timeout(350)
        if st(pg)["state"] == "garage":
            pg.screenshot(path=f"{SHOTS}/final_garage.png")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(200)

    # --- 7. casino district landmark shot ---
    pg.evaluate("__SG_DEBUG__.teleport(3520, 1990)"); pg.wait_for_timeout(400)
    pg.screenshot(path=f"{SHOTS}/final_casino.png")

    # --- 8. tests page ---
    tctx = b.new_context(viewport={"width": 1280, "height": 940}, device_scale_factor=1)
    tp = tctx.new_page()
    tp.goto(f"http://127.0.0.1:{PORT}/tests.html"); tp.wait_for_timeout(2000)
    tp.screenshot(path=f"{SHOTS}/final_tests.png")
    res = tp.evaluate("window.__TEST_RESULTS__")
    print("tests:", res["passed"], "/", res["total"])
    tctx.close()

    # --- 9. mobile landscape ---
    mctx = b.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=2, has_touch=True, is_mobile=True)
    mp = mctx.new_page()
    mp.goto(f"http://127.0.0.1:{PORT}/index.html?debug=1"); mp.wait_for_timeout(900)
    mp.tap("#startBtn"); mp.wait_for_timeout(1200)
    mp.evaluate("__SG_DEBUG__.forceOffer('delivery')"); mp.wait_for_timeout(200)
    mp.tap("#touchE"); mp.wait_for_timeout(200)
    box = mp.query_selector("#tGas").bounding_box()
    mp.mouse.move(box["x"]+box["width"]/2, box["y"]+box["height"]/2); mp.mouse.down(); mp.wait_for_timeout(900)
    mp.screenshot(path=f"{SHOTS}/final_mobile.png"); mp.mouse.up()
    mctx.close()

    print("LOGS:", logs[:10])
    b.close()
