#!/usr/bin/env python3
"""Stage-8 tests: PWA / offline operation and persistence (headless Chromium, software WebGL).
Everything is served from the repo over http://localhost (no CDN, no internet).  Usage: python3 tools/offline_test.py [shots_dir]"""
import asyncio, json, pathlib, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); OUT.mkdir(exist_ok=True)
async def loaded(pg, secs=120):
    for _ in range(secs):
        if await pg.evaluate("document.getElementById('loader').classList.contains('done')"): return True
        await pg.wait_for_timeout(1000)
    return False
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'stamp_sw.py'), '--check'], capture_output=True, text=True); chk('sw.js is stamped with the current file hashes', r.returncode == 0, r.stdout.strip())
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '--directory', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=ARGS); ctx = await b.new_context(accept_downloads=True, viewport={'width': 900, 'height': 560}, service_workers='allow')
            pg = await ctx.new_page(); errs = []; reqs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('request', lambda r: reqs.append(r.url))
            await pg.add_init_script("localStorage.setItem('vh-lang','en')")
            # ---------- online first visit ----------
            await pg.goto('http://localhost:8767/index.html'); chk('3D page loads with the vendored three.js', await loaded(pg))
            chk('no request goes to a CDN', not [u for u in reqs if 'localhost' not in u and not u.startswith(('data:', 'blob:'))], [u for u in reqs if 'localhost' not in u][:3])
            for _ in range(60):
                st = await pg.evaluate("PWA.status()")
                if st['ready'] and st['modelCached']: break
                await pg.wait_for_timeout(1000)
            chk('service worker active and model cached', st['ready'] and st['modelCached'] and any(k.startswith('varnholt-') for k in st['caches']), st)
            n = await pg.evaluate("caches.keys().then(async k=>{const c=await caches.open(k.find(x=>x.startsWith('varnholt-')));return (await c.keys()).length})")
            chk('shell pre-cached (26 shell files + the model)', n >= 27, n)
            # ---------- offline ----------
            await ctx.set_offline(True)
            await pg.reload(); chk('offline reload: 3D page and model load from the cache', await loaded(pg))
            for _ in range(30):
                if len(await pg.evaluate("VH3D.rev()")) >= 20: break
                await pg.wait_for_timeout(1000)
            chk('offline: model groups and tag map available', await pg.evaluate("VH3D.groups().length") > 100 and len(await pg.evaluate("VH3D.rev()")) >= 20)
            await pg.click('#tabPid'); await pg.wait_for_timeout(2500)
            fr = [f for f in pg.frames if 'pid.html' in f.url][0]
            chk('offline: P&ID loads and the simulation runs', await fr.evaluate("typeof E==='object'&&typeof step==='function'&&Object.keys(E).length==71"))
            await fr.evaluate("go('trd')"); await fr.evaluate("go('trn')"); chk('offline: trends and training views open', await fr.evaluate("cur=='trn'&&!!document.querySelector('.card')"))
            await pg.screenshot(path=str(OUT / 'offline.png'), timeout=120000)
            pg2 = await ctx.new_page(); await pg2.goto('http://localhost:8767/pid.html'); await pg2.wait_for_timeout(800)
            chk('offline: pid.html opened directly', await pg2.evaluate("typeof E==='object'")); await pg2.close()
            await ctx.set_offline(False)
            chk('no page errors (online + offline)', not errs, errs)
            await ctx.close()
            # ---------- persistence ----------
            ctx = await b.new_context(accept_downloads=True, viewport={'width': 1400, 'height': 800}); pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.add_init_script("localStorage.setItem('vh-lang','en')")
            await pg.goto('http://localhost:8767/pid.html'); await pg.wait_for_function("!STORE.busy")
            await pg.evaluate("SIMCTL.paused=true;plantReset()")
            await pg.evaluate("(()=>{FAULTS.inject('trip','P-1001');simAdvance(60);ALM.ackAll();HIST.snapshot('keep me');TRN.start('t1',plantReset);SIMCTL.paused=true;simAdvance(30);TRN.end(true);LOOP['FIC-1101'].kp=1.1;PREF.set('operator','Persist Tester');simAdvance(240)})()")
            before = await pg.evaluate("({j:ALM.J.length,h:HIST.count(),s:HIST.snaps.length,t:TRN.history.length,simT:ALM.simT})")
            chk('autosave/save works', await pg.evaluate("STORE.save(true)"), before)
            await pg.reload(); await pg.wait_for_function("!STORE.busy")
            after = await pg.evaluate("({j:ALM.J.length,h:HIST.count(),s:HIST.snaps.length,t:TRN.history.length,simT:ALM.simT,kp:LOOP['FIC-1101'].kp,restored:ALM.J.some(j=>j.type=='SESSION'&&/RESTORED/.test(j.msg)),sc:(TRN.history[0]||{}).sc&&TRN.history[0].sc.id,hsimT:HIST.simT})")
            chk('journal, history, snapshots and training attempts survive a reload', after['j'] >= before['j'] and after['h'] == before['h'] and after['s'] == 1 and after['t'] == 1 and after['restored'], after)
            chk('simulated time continues (monotonic) and tuning is restored', after['simT'] >= before['simT'] - 1 and abs(after['kp'] - 1.1) < 1e-6 and after['sc'] == 't1', (before['simT'], after['simT'], after['kp']))
            chk('restored history is plottable', len((await pg.evaluate("HIST.series('CRUDE.F',300)"))['v']) > 100)
            await pg.evaluate("go('rpt')"); await pg.wait_for_timeout(300)
            chk('operator name preference restored in the report form', await pg.input_value('#rpop') == 'Persist Tester')
            async with pg.expect_download() as d: await pg.click('#stexp')
            bk = json.load(open(await (await d.value).path(), encoding='utf-8')); chk('backup JSON export', bk['v'] == 1 and len(bk['alm']['J']) > 5 and len(bk['hist']['snaps']) == 1 and bk['trn'])
            await pg.click('#stclr'); await pg.wait_for_timeout(400); await pg.reload(); await pg.wait_for_function("!STORE.busy")
            cleared = await pg.evaluate("({s:HIST.snaps.length,t:TRN.history.length,h:HIST.count()})"); chk('clear saved data wipes the stored session', cleared['s'] == 0 and cleared['t'] == 0 and cleared['h'] < 5, cleared)
            await pg.evaluate("go('rpt')"); await pg.wait_for_timeout(200)
            await pg.set_input_files('#stimp', {'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(bk).encode()}); await pg.wait_for_timeout(600)
            chk('backup import restores snapshots and attempts', await pg.evaluate("HIST.snaps.length==1&&TRN.history.length==1"))
            await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            chk('no page errors (persistence)', not errs, errs)
            await b.close()
    finally:
        srv.terminate()
    sys.exit(0 if ok else 1)
asyncio.run(main())
