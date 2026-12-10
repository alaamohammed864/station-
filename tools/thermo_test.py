#!/usr/bin/env python3
"""Stage-4 tests: thermo-lite model (balances, duties, fouling, column cuts, pump curves, NPSH) + UI.
The live timer is frozen; time advances through simAdvance().  Usage: python3 tools/thermo_test.py [shots_dir]"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); OUT.mkdir(exist_ok=True)
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 860})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.setItem('vh-lang','en')")
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_function("!STORE.busy")
        ev = pg.evaluate
        await ev("SIMCTL.paused=true;plantReset();SIS.on=false")   # plantReset re-enables SIS: switch it off afterwards
        S = "(()=>{const s=THERMO.st,d=s.duty;return {tpre:s.tpre,req:THERMO.fireReq,tic:LOOP['TIC-1102'].op,tf:E['F-1001'].cur.t,fuel:d.fuel,duty:d.F1001,ovh:s.prod.ovh,ep:s.ep,y:s.y,prod:s.prod,QF}})()"
        R = "([a,b])=>THERMO.rate(PL.find(p=>p.an==a&&p.bn==b))"
        # ---------- design ----------
        await ev("simAdvance(120)"); d = await ev(S)
        chk('design: preheat 180 °C, firing demand 50 %, yields sum to 1', abs(d['tpre'] - 180) < .01 and abs(d['req'] - 50) < .01 and abs(sum(d['y'].values()) - 1) < 1e-9, (d['tpre'], d['req']))
        worst = await ev("Math.max(...PL.filter(p=>p.f!==undefined&&p.an!=='FG-001').map(p=>Math.abs(THERMO.rate(p)-p.f)/p.f))")
        chk('design: every labelled pipe carries its design flow (within 0.3 %)', worst < .003, round(worst * 100, 3))
        bal = await ev("THERMO.balance().map(r=>[r.name,r.closure])")
        chk('design: CDU balances close (T-1001, V-1001, E-1001, CDU)', all(abs(c - 1) < 1e-6 for n, c in bal[:4]), bal[:4])
        chk('design: plant closure between 99 % and 100 %', .99 <= bal[4][1] <= 1.0, bal[4][1])
        chk('design: duties (E-1001 4.4 MW, F-1001 5.3 MW) and fuel gas ~465 kg/h', abs(d['duty'] - 5250) < 120 and 440 < d['fuel'] < 490, (d['duty'], d['fuel']))
        # ---------- load change ----------
        await ev("LOOP['FIC-1101'].setSP(60,false)"); await ev("simAdvance(500)"); d = await ev(S)
        chk('charge +20 %: feed 60 t/h and CDU balance still closes', abs(await ev(R, ['P-6001', 'P-1001']) - 60000) < 600 and abs((await ev("THERMO.balance()[3].closure")) - 1) < 1e-6, d['QF'])
        chk('charge +20 %: preheat outlet falls (shorter residence), firing demand rises ~62 %', 169 < d['tpre'] < 176 and 61 < d['req'] < 64.5, (d['tpre'], d['req']))
        chk('charge +20 %: TIC follows the demand and holds 360 °C', abs(d['tic'] - d['req']) < 2.5 and abs(d['tf'] - 360) < 4, (d['tic'], d['tf']))
        await ev("LOOP['FIC-1101'].setSP(50,false)"); await ev("simAdvance(500)")
        # ---------- fouling ----------
        d0 = await ev(S); await ev("FAULTS.inject('foul','E-1001')"); await ev("simAdvance(600)"); d = await ev(S)
        chk('fouling 30 %: preheat outlet ~153 °C', 150 < d['tpre'] < 156, d['tpre'])
        chk('fouling 30 %: furnace duty and fuel gas rise ~15 %', 1.12 < d['duty'] / d0['duty'] < 1.19 and 1.12 < d['fuel'] / d0['fuel'] < 1.19, (round(d['duty'] / d0['duty'], 3), round(d['fuel'] / d0['fuel'], 3)))
        chk('fouling 30 %: TIC compensates (firing ~57 %, outlet 360 °C)', 55 < d['tic'] < 60 and abs(d['tf'] - 360) < 4, (d['tic'], d['tf']))
        await ev("FAULTS.clearAll()"); await ev("simAdvance(600)"); d = await ev(S)
        chk('fouling cleared: back to design', abs(d['tpre'] - 180) < .01 and abs(d['tic'] - 50) < 2.5, (d['tpre'], d['tic']))
        # ---------- column cuts ----------
        r0 = await ev(R, ['E-1001', 'F-1002']); await ev("LOOP['TIC-1102'].setSP(372,false)"); await ev("simAdvance(500)"); d = await ev(S); r1 = await ev(R, ['E-1001', 'F-1002'])
        chk('furnace +12 °C: residue to the VDU falls ~3.8 %, diesel rises', 3.0 < (1 - r1 / r0) * 100 < 4.6 and d['prod']['dies'] > 12000 * 1.04, (round((1 - r1 / r0) * 100, 2), d['prod']['dies']))
        chk('furnace +12 °C: yields still sum to 1, CDU closes, naphtha end point rises', abs(sum(d['y'].values()) - 1) < 1e-9 and abs(await ev("THERMO.balance()[3].closure") - 1) < 1e-6 and d['ep'] > 167, d['ep'])
        chk('VDU and hydrotreater flows follow the cuts', await ev("(()=>{const v=THERMO.rate(PL.find(p=>p.an=='F-1002'&&p.bn=='T-1002')),h=THERMO.rate(PL.find(p=>p.an=='P-2001'&&p.bn=='E-2001'));return Math.abs(v-THERMO.st.prod.resid)<1&&Math.abs(h-THERMO.st.prod.dies)<1})()"))
        await ev("LOOP['TIC-1102'].setSP(360,false)"); await ev("simAdvance(500)")
        # ---------- reflux ratio ----------
        dd = await ev(S); await ev("THERMO.st.rr=1.0"); await ev("simAdvance(200)"); d = await ev(S)
        refl = await ev(R, ['P-1002', 'T-1001']); naph = await ev(R, ['P-1002', 'TK-6010'])
        chk('reflux ratio 1.0: reflux = naphtha product, product unchanged, overhead load +14 %', abs(refl - naph) < 150 and abs(naph - 8000) < 150 and 1.12 < d['ovh'] / dd['ovh'] < 1.16, (refl, naph, round(d['ovh'] / dd['ovh'], 3)))
        chk('reflux ratio 1.0: sharper cut (end point ~150 °C), V-1001 closes', 145 < d['ep'] < 155 and abs(await ev("THERMO.balance()[1].closure") - 1) < 1e-6, d['ep'])
        await ev("THERMO.st.rr=0.75"); await ev("simAdvance(30)")
        # ---------- pumps ----------
        pm = await ev("THERMO.pump('P-1002')"); chk('pump P-1002 at design: Q=20 m³/h, H=80 m, capacity ≈ demand', abs(pm['Q'] - 20) < .3 and abs(pm['H'] - 80) < 1.5 and abs(pm['Qcap'] - 20) < .01, pm)
        chk('pump P-1002: NPSH margin positive at 50 % level', pm['npshm'] > .5, pm['npshm'])
        await ev("(()=>{const l=LOOP['LIC-1103'];l.mode='MAN';l.op=35})()"); pm2 = await ev("THERMO.pump('P-1002')")
        chk('affinity laws: at 70 % speed the capacity is below the demand (negative margin)', pm2['Qcap'] < pm2['Q'] and pm2['margin'] < 0 and abs(pm2['N'] - .7) < .001, (pm2['N'], round(pm2['Qcap'], 1), round(pm2['Q'], 1)))
        await ev("(()=>{const l=LOOP['LIC-1103'];l.mode='AUTO';l.op=50})()")
        await ev("THERMO.alarmsOn=true;E['V-1001'].lv=8;FAULTS.inject('stuck','LIC-1103')"); await ev("simAdvance(14)")
        chk('low level (8 %, above the SIS LALL trip): NPSH margin negative and cavitation alarm (P2) after 10 s', await ev("THERMO.pump('P-1002').npshm<0&&ALM.list().some(a=>a.key=='P-1002CV'&&a.pri==2)"), await ev("THERMO.pump('P-1002').npshm"))
        await ev("FAULTS.clearAll();E['V-1001'].lv=50"); await ev("simAdvance(20)")
        chk('level restored: cavitation alarm returns to normal', await ev("!alarms['P-1002CV']||!alarms['P-1002CV'].act"))
        # ---------- historian ----------
        chk('historian records duties, yields and end point', await ev("['F-1001.Q','F-1001.FUEL','CDU.Y.dies','T-1001.EP','E-1003.Q'].every(k=>HIST.series(k,120).v.some(v=>v>0))"))
        # ---------- UI ----------
        await ev("plantReset();SIMCTL.paused=true"); await pg.click('button[data-u="cdu"]'); await pg.wait_for_timeout(300)
        for tag, key in [('F-1001', 'fuel'), ('T-1001', 'ep'), ('E-1003', 'cw'), ('E-1001', 'tpre')]:
            await pg.click(f'.e[data-t="{tag}"] .sh >> nth=0'); await pg.wait_for_timeout(250)
            chk(f'faceplate {tag} shows thermal values', await pg.locator(f'#panel .th [data-k="{key}"]').count() == 1 and len((await pg.locator(f'#panel .th [data-k="{key}"]').inner_text()).strip()) > 2, await pg.locator(f'#panel .th [data-k="{key}"]').inner_text())
        await pg.click('.e[data-t="T-1001"] .sh >> nth=0'); await pg.wait_for_timeout(250); await pg.fill('#th-rr', '0.9'); await pg.press('#th-rr', 'Enter'); await pg.evaluate("document.getElementById('th-rr').dispatchEvent(new Event('change'))")
        chk('reflux-ratio input drives the model and is journaled', abs(await ev("THERMO.st.rr") - .9) < 1e-9 and await ev("ALM.J.some(j=>j.type=='OPERATOR'&&/reflux ratio/.test(j.msg))"))
        await pg.screenshot(path=str(OUT / 'thermo_panel.png'))
        await pg.click('.e[data-t="P-1002"] .sh >> nth=0'); await pg.wait_for_timeout(250)
        chk('pump faceplate shows H–Q and NPSH', 'm' in await pg.locator('#panel .th [data-k="p.npsh"]').inner_text() and await pg.locator('#panel .th [data-k="p.cap"]').count() == 1)
        await pg.click('button[data-u="trn"]'); await pg.click('.tnt button[data-t="ins"]'); await pg.wait_for_timeout(200)
        await pg.select_option('#fty', 'foul'); await pg.click('button[data-a="inject"]'); await pg.wait_for_timeout(200)
        chk('instructor can inject preheat fouling from the UI', await ev("THERMO.st.foul['E-1001']>0.29"))
        await pg.click('button[data-u="rpt"]'); await pg.wait_for_timeout(300)
        chk('Reports tab shows the live material balance', await pg.locator('#rpbal table tr').count() >= 6 and 'Closure' in await pg.inner_text('#rpbal'))
        await pg.screenshot(path=str(OUT / 'thermo_balance.png'))
        html = await ev("buildReport({operator:'x',shift:'y',notes:'z'})"); chk('shift report contains the balance and duties', 'Material balance' in html and 'E-1003' in html and 'Closure' in html)
        chk('no page errors', not errs, errs)
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
