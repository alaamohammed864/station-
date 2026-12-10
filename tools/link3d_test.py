#!/usr/bin/env python3
"""Stage-6 test: 3D <-> P&ID link in headless Chromium (software WebGL).
three.js is vendored (vendor/three-0.160.0): no internet needed.
Usage: python3 tools/link3d_test.py [screenshot_dir]   (exit 1 on failure)"""
import asyncio, os, pathlib, re, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); OUT.mkdir(exist_ok=True)
LOCAL = os.environ.get('THREE_LOCAL')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
async def settle(pg, secs=90):
    for _ in range(secs):                       # software WebGL is slow: wait until the fly-to animation has finished
        if not await pg.evaluate("VH3D.flying()"): return
        await pg.wait_for_timeout(1000)
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '--directory', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=ARGS); pg = await b.new_page(viewport={'width': 900, 'height': 560}); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            if LOCAL:
                async def h(route):
                    m = re.search(r'three@0\.160\.0/(.*)$', route.request.url); f = pathlib.Path(LOCAL) / m.group(1) if m else None
                    await (route.fulfill(body=f.read_bytes(), content_type='application/javascript', headers={'access-control-allow-origin': '*'}) if f and f.exists() else route.abort())
                await pg.route('**/cdn.jsdelivr.net/**', h)
            await pg.add_init_script("localStorage.setItem('vh-lang','en')")
            await pg.goto('http://localhost:8766/index.html')
            for _ in range(90):
                await pg.wait_for_timeout(1000)
                if await pg.evaluate("document.getElementById('loader').classList.contains('done')"): break
            await pg.wait_for_timeout(800)
            g = await pg.evaluate("VH3D.groups().length"); rev = await pg.evaluate("VH3D.rev()")
            chk('model loaded and tag map applied', g > 100 and len(rev) >= 20, f'{g} groups, {len(rev)} mapped')
            c0 = await pg.evaluate("VH3D.cam()")
            chk('focusTag(T-1001) succeeds', await pg.evaluate("VH3D.focusTag('T-1001')"))
            await settle(pg)
            c1 = await pg.evaluate("VH3D.cam()"); t1 = await pg.evaluate("VH3D.tgt()")
            chk('camera flew towards the column', sum(abs(a - b) for a, b in zip(c0, c1)) > 1, (c0, c1))
            chk('HUD shows the tag', 'T-1001' in await pg.inner_text('#hud'))
            await pg.screenshot(path=str(OUT / '3d_focus.png'), timeout=120000)
            xy = await pg.evaluate("VH3D.project('cdu_atmospheric_column')")
            await pg.evaluate("document.getElementById('hudx').click()")
            chk('HUD closes', not await pg.evaluate("document.getElementById('hud').classList.contains('on')"))
            await pg.evaluate("VH3D.focusTag('T-1001')"); await settle(pg); xy = await pg.evaluate("VH3D.project('cdu_atmospheric_column')")
            k = None
            for dx, dy in [(0, 0), (0, -20), (0, 20), (-8, 0), (8, 0), (0, -40), (0, 40)]:      # the box centre may fall between pipes: probe around it
                k = await pg.evaluate("([x,y])=>VH3D.pickAt(x,y)", [xy[0] + dx, xy[1] + dy])
                if k: break
            chk('picking a model part finds its group', k is not None, k)
            # open P&ID from HUD chip
            await pg.evaluate("VH3D.focusTag('F-1001')"); await pg.wait_for_timeout(300)
            await pg.click('#hud .tags button[data-tag="F-1001"]', timeout=120000); await pg.wait_for_timeout(4000)
            fr = pg.frame_locator('#pidFrame')
            chk('chip opens the P&ID tab', await pg.evaluate("document.getElementById('pidWrap').classList.contains('on')"))
            title = await fr.locator('#panel h3').inner_text(); chk('P&ID selects the equipment and opens its sheet', title == 'F-1001', title)
            await pg.screenshot(path=str(OUT / '3d_to_pid.png'), timeout=120000)
            # Show in 3D from the P&ID side
            await fr.locator('#b3').click(timeout=120000); await pg.wait_for_timeout(2500)
            chk('"Show in 3D" returns to 3D and focuses the same equipment', await pg.evaluate("!document.getElementById('pidWrap').classList.contains('on')") and 'F-1001' in await pg.inner_text('#hud'))
            # live state: trip a pump in the iframe -> beacon colour
            await pg.evaluate("VH3D.openPid('P-1001')"); await pg.wait_for_timeout(1200)
            frame = [f for f in pg.frames if 'pid.html' in f.url][0]
            await frame.evaluate("(()=>{E['P-1001'].on=false;for(let i=0;i<400;i++){ctlStep(.25);step(.25);ALM.step(.25)};postState()})()")
            await pg.evaluate("document.getElementById('tab3d').click()"); await pg.wait_for_timeout(800)
            col = await pg.evaluate("VH3D.beaconColor('cdu_equipment')"); chk('beacon of the CDU equipment group reflects the alarm/trip', col in ('#f85149', '#ff9b3d', '#e3b341', '#d29922', '#8b949e'), col)
            await frame.evaluate("document.getElementById('rs').click()"); await frame.wait_for_timeout(500); await frame.evaluate("postState()"); await pg.wait_for_timeout(600)
            col2 = await pg.evaluate("VH3D.beaconColor('cdu_equipment')"); chk('beacon returns to green after Reset', col2 == '#3fb950', col2)
            # language is pushed to the iframe
            await pg.evaluate("document.getElementById('btnLang').click()"); await pg.wait_for_timeout(600)
            chk('language switch reaches the P&ID frame', await frame.evaluate("lang") == 'ar')
            chk('no page errors', not errs, errs)
            await b.close()
    finally:
        srv.terminate()
    sys.exit(0 if ok else 1)
asyncio.run(main())
