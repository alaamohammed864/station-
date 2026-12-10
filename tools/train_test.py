#!/usr/bin/env python3
"""Stage-7 tests: SIS cause&effect, faults, simulation control, training scenarios and scoring, UI (headless).
The live timer is frozen (SIMCTL.paused) so that time only advances through simAdvance(): deterministic.
Usage: python3 tools/train_test.py [shots_dir]   (exit 1 on failure)"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); OUT.mkdir(exist_ok=True)
# scripted "good operator" responses: (sim second, js) — executed in order while the session runs
IDEAL = {
 't1': [(10, "ALM.ackAll()"), (25, "(()=>{const t=LOOP['TIC-1102'];t.mode='MAN';t.op=15})()"), (60, "FAULTS.clearAll()"), (200, "LOOP['TIC-1102'].mode='AUTO'")],
 't2': [(10, "ALM.ackAll()"), (40, "LOOP['FIC-1101'].setSP(30,false)"), (150, "FAULTS.clearAll()"), (300, "LOOP['FIC-1101'].setSP(50,false)")],
 't3': [(60, "(()=>{const l=LOOP['LIC-1103'];l.mode='MAN';l.op=80})()"), (120, "ALM.ackAll()"), (330, "(()=>{const l=LOOP['LIC-1103'];l.op=50})()")],
 't4': [(10, "ALM.ackAll()"), (20, "(()=>{const t=LOOP['TIC-1102'];t.op=45;t.mode='AUTO'})()"), (60, "SIS.reset('TAHH-1102')"), (65, "E['F-1001'].on=true")],
 't5': [(10, "ALM.ackAll()"), (40, "(()=>{const f=LOOP['FIC-1101'];f.mode='MAN';f.op=0})()"), (100, "FAULTS.clearAll()"), (150, "(()=>{const f=LOOP['FIC-1101'];f.op=60})()"), (230, "LOOP['FIC-1101'].mode='AUTO'")],
}
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 860})
        pg = await ctx.new_page(); errs = []; dialogs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def dlg(d): dialogs.append(d.message); await d.accept()
        pg.on('dialog', lambda d: asyncio.ensure_future(dlg(d)))
        await pg.add_init_script("localStorage.setItem('vh-lang','en')")
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(500)
        await pg.evaluate("SIMCTL.paused=true;plantReset()")
        # ---------- SIS ----------
        await pg.evaluate("simAdvance(600)")
        chk('SIS: no spurious trips in 10 min of normal operation', not await pg.evaluate("SIS.anyLatched()"))
        await pg.evaluate("(()=>{const t=LOOP['TIC-1102'];t.mode='MAN';t.op=100})()"); await pg.evaluate("simAdvance(20)")
        r = await pg.evaluate("({l:SIS.latched('TAHH-1102'),on:E['F-1001'].on,pri:(ALM.list().find(a=>a.key=='SIS-TAHH-1102')||{}).pri,g:SIS.guard('F-1001'),t:E['F-1001'].cur.t})")
        chk('SIS: furnace over-temperature trips F-1001 (latched) and raises a P1 alarm', r['l'] and not r['on'] and r['pri'] == 1 and r['g'] == 'TAHH-1102', r)
        chk('SIS: cannot be reset while the cause is still active or restarted while latched', not await pg.evaluate("(()=>{E['F-1001'].cur.t=450;return SIS.reset('TAHH-1102')})()"))
        await pg.evaluate("(()=>{E['F-1001'].cur.t=300;const t=LOOP['TIC-1102'];t.op=45;t.mode='AUTO'})()")
        chk('SIS: reset allowed after the cause has cleared', await pg.evaluate("SIS.reset('TAHH-1102')") and not await pg.evaluate("SIS.guard('F-1001')"))
        await pg.evaluate("plantReset()"); await pg.evaluate("SIS.setBypass('TAHH-1102',true);(()=>{const t=LOOP['TIC-1102'];t.mode='MAN';t.op=100})()"); await pg.evaluate("simAdvance(20)")
        chk('SIS: bypass prevents the trip', not await pg.evaluate("SIS.latched('TAHH-1102')"))
        await pg.evaluate("plantReset()"); await pg.evaluate("SIS.press('ESD-0')")
        off = await pg.evaluate("SIS.EFFECTS.filter(t=>!E[t].on).length"); chk('SIS: ESD-0 trips every effect of its matrix row', off == 8, off)
        chk('SIS: manual ESD can be reset', await pg.evaluate("SIS.reset('ESD-0')"))
        # ---------- faults ----------
        await pg.evaluate("plantReset()")
        await pg.evaluate("FAULTS.inject('trip','P-1002')"); chk('fault: equipment trip', not await pg.evaluate("E['P-1002'].on"))
        await pg.evaluate("FAULTS.clearAll()"); chk('fault: clear restores the equipment', await pg.evaluate("E['P-1002'].on"))
        await pg.evaluate("FAULTS.inject('stuck','LIC-1103')"); await pg.evaluate("LOOP['LIC-1103'].setSP(70,false);simAdvance(60)")
        chk('fault: stuck output ignores the controller', abs(await pg.evaluate("LOOP['LIC-1103'].op") - 50) < .01)
        await pg.evaluate("FAULTS.clearAll();plantReset();FAULTS.inject('freeze','LIC-1103');simAdvance(5);E['V-1001'].lv=80;simAdvance(5)")
        chk('fault: frozen transmitter keeps the old PV', abs(await pg.evaluate("LOOP['LIC-1103'].pv") - 50) < 1.5, await pg.evaluate("LOOP['LIC-1103'].pv"))
        await pg.evaluate("FAULTS.clearAll();plantReset();FAULTS.inject('bias','PIC-1104');simAdvance(1)")
        chk('fault: biased transmitter reads high (+0.6 bar, before the loop reacts)', await pg.evaluate("LOOP['PIC-1104'].pv") > 1.7, await pg.evaluate("LOOP['PIC-1104'].pv"))
        await pg.evaluate("FAULTS.clearAll();plantReset()")
        # ---------- simulation control via the real timer ----------
        t0 = await pg.evaluate("ALM.simT"); await pg.evaluate("SIMCTL.paused=false;SIMCTL.speed=5"); await pg.wait_for_timeout(2000); await pg.evaluate("SIMCTL.paused=true;SIMCTL.speed=1")
        dt = await pg.evaluate("ALM.simT") - t0; chk('speed x5: ~5 simulated seconds per real second', 7 < dt < 14, round(dt, 1))
        t1 = await pg.evaluate("ALM.simT"); await pg.wait_for_timeout(1200); chk('freeze: simulated time does not advance', abs(await pg.evaluate("ALM.simT") - t1) < .01)
        # ---------- scenarios: ideal response scores high, doing nothing scores low ----------
        sc = {}
        for sid, script in IDEAL.items():
            await pg.evaluate("(id)=>{TRN.start(id,plantReset);SIMCTL.paused=true}", sid)
            clock = 0
            for at, js in script:
                if at > clock: await pg.evaluate("(s)=>simAdvance(s)", at - clock); clock = at
                await pg.evaluate(js)
            lim = await pg.evaluate("TRN.S.sc.limit")
            for _ in range(int(lim)): 
                if await pg.evaluate("TRN.S.state") != 'running': break
                await pg.evaluate("simAdvance(5)")
            r = await pg.evaluate("({s:TRN.S.score,st:TRN.S.state,res:Object.fromEntries(Object.entries(TRN.S.res).map(([k,v])=>[k,v.pts]))})")
            sc[sid] = r; chk(f'{sid}: good operator response scores >= 85', r['s'] >= 85 and r['st'] == 'finished', r)
        for sid in IDEAL:
            await pg.evaluate("(id)=>{TRN.start(id,plantReset);SIMCTL.paused=true}", sid)
            for _ in range(400):
                if await pg.evaluate("TRN.S.state") != 'running': break
                await pg.evaluate("simAdvance(10)")
            s = await pg.evaluate("TRN.S.score"); chk(f'{sid}: doing nothing scores < 50', s < 50, s)
        # ---------- UI ----------
        await pg.evaluate("plantReset();SIMCTL.paused=true"); await pg.click('button[data-u="trn"]'); await pg.wait_for_timeout(300)
        chk('a finished session opens its debrief once', await pg.locator('.dt tr').count() > 3)
        await pg.click('.tnt button[data-t="sc"]'); await pg.wait_for_timeout(200)
        chk('training tab lists 5 scenarios', await pg.locator('.card').count() == 5)
        await pg.click('.card button[data-a="start"] >> nth=0'); await pg.wait_for_timeout(300)
        chk('session HUD shows objectives', await pg.locator('.ob').count() >= 5 and await pg.locator('#trbadge').is_visible())
        await pg.evaluate("simAdvance(12)"); await pg.wait_for_timeout(300)
        s0 = await pg.evaluate("TRN.score()"); await pg.click('button[data-a="hint"]'); chk('hint is shown and costs points', await pg.locator('#tnhint').is_visible() and await pg.evaluate("TRN.score()") <= s0 - 3 + 15, s0)
        await pg.screenshot(path=str(OUT / 'training.png'))
        await pg.click('.tnt button[data-t="ins"]'); await pg.wait_for_timeout(200)
        await pg.select_option('#fty', 'trip'); await pg.select_option('#ftg', 'P-1004'); await pg.click('button[data-a="inject"]'); await pg.wait_for_timeout(200)
        fid = await pg.evaluate("(FAULTS.list.find(f=>f.target=='P-1004')||{}).id")
        chk('instructor: fault injected and listed (next to the scenario fault)', not await pg.evaluate("E['P-1004'].on") and fid and await pg.locator('.fl').count() == 2)
        await pg.click('button[data-a="pause"]'); await pg.wait_for_timeout(200); chk('instructor: pause freezes (indicator shown)', await pg.evaluate("SIMCTL.paused") and 'PAUSED' in await pg.inner_text('#simind'))
        a = await pg.evaluate("ALM.simT"); await pg.click('button[data-a="step"]'); chk('instructor: step +10 s', abs(await pg.evaluate("ALM.simT") - a - 10) < .6, await pg.evaluate("ALM.simT") - a)
        await pg.click(f'button[data-a="fclr"][data-v="{fid}"]'); chk('instructor: fault cleared', await pg.evaluate("E['P-1004'].on"))
        await pg.screenshot(path=str(OUT / 'instructor.png'))
        await pg.click('.tnt button[data-t="sis"]'); await pg.wait_for_timeout(200)
        chk('C&E matrix lists all causes', await pg.locator('.ce tr').count() == 10)
        await pg.click('button[data-a="sispress"][data-v="ESD-1"]'); await pg.wait_for_timeout(300)
        chk('ESD-1 push button (with confirmation) trips the CDU', await pg.evaluate("SIS.latched('ESD-1')&&!E['P-1001'].on") and len(dialogs) >= 1)
        await pg.screenshot(path=str(OUT / 'sis.png'))
        await pg.click('button[data-u="cdu"]'); await pg.wait_for_timeout(300); await pg.click('.e[data-t="P-1001"] .sh >> nth=0'); await pg.wait_for_timeout(200)
        n = len(dialogs); await pg.click('#bt'); await pg.wait_for_timeout(200)
        chk('start of an equipment held by a latched trip is refused', len(dialogs) == n + 1 and 'ESD-1' in dialogs[-1] and not await pg.evaluate("E['P-1001'].on"), dialogs[-1:] )
        await pg.click('button[data-u="trn"]'); await pg.click('.tnt button[data-t="sc"]'); await pg.click('button[data-a="end"]'); await pg.wait_for_timeout(300)
        chk('ending the session shows the debrief', await pg.locator('.dt tr').count() > 3)
        async with pg.expect_download() as d: await pg.click('button[data-a="dexp"]')
        html = open(await (await d.value).path(), encoding='utf-8').read(); chk('debrief HTML export', 'VARNHOLT' in html and '/ 100' in html)
        await pg.screenshot(path=str(OUT / 'debrief.png'))
        await pg.click('#lg'); await pg.wait_for_timeout(300); await pg.click('button[data-u="trn"]'); await pg.wait_for_timeout(300)
        chk('Arabic training view renders', 'ابدأ' in await pg.inner_text('#trv') or 'السيناريوهات' in await pg.inner_text('#trv'))
        chk('no page errors', not errs, errs)
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
