#!/usr/bin/env python3
"""Stage-3 alarm-management tests (headless).  Usage: python3 tools/alm_test.py   (exit 1 on failure)"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
RUN = "(s)=>{for(let i=0;i<s*4;i++){ctlStep(.25);step(.25);ALM.step(.25)}}"
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 860})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(500)
        await pg.evaluate("SIS.on=false")   # these tests drive the plant by hand; SIS has its own test (train_test.py)
        # --- scenario: fuel-gas loss -> burner trips (critical) ---
        await pg.evaluate("document.getElementById('sc').value='5';document.getElementById('sc').dispatchEvent(new Event('change'))")
        await pg.evaluate(RUN, 40)
        L = await pg.evaluate("ALM.list().map(s=>({k:s.key,pri:s.pri,st:ALM.state(s)}))")
        chk('burner trips are Priority 1 and unacknowledged', any(a['k'].endswith('TR') and a['pri'] == 1 and a['st'] == 'UNACK' for a in L), L)
        chk('journal has ACTIVE events and the operator action', await pg.evaluate("ALM.J.some(j=>j.type=='ACTIVE')&&ALM.J.some(j=>j.type=='OPERATOR'&&/SCENARIO/.test(j.msg))"))
        c = await pg.evaluate("ALM.counts()"); chk('badge counts follow priorities', c['active'] == len(L) and c['unack'] == len(L), c)
        # --- acknowledge one, shelve one ---
        k0 = L[0]['k']; k1 = L[-1]['k']
        await pg.evaluate("(k)=>ALM.ack(k)", k0); st = await pg.evaluate("(k)=>ALM.state(ALM.S[k])", k0); chk('ACK -> ACKED', st == 'ACKED', st)
        await pg.evaluate("(k)=>ALM.shelve(k,15)", k1)
        chk('shelved alarm leaves the active list and is counted as shelved', await pg.evaluate("(k)=>!ALM.list().some(s=>s.key==k)&&ALM.shelved().some(s=>s.key==k)&&ALM.counts().shelved==1", k1))
        await pg.evaluate(RUN, 16 * 60)
        r = await pg.evaluate("(k)=>({back:ALM.list().some(s=>s.key==k),st:alarms[k]?ALM.state(ALM.S[k]):'gone',j:ALM.J.some(j=>j.type=='UNSHELVE'&&j.key==k)})", k1)
        chk('after 15 min the alarm returns unacknowledged', r['back'] and r['st'] == 'UNACK' and r['j'], r)
        # --- return to normal -> RTN -> ack -> CLEARED ---
        await pg.evaluate("E['FG-001'].on=true"); await pg.evaluate(RUN, 120)
        r = await pg.evaluate("ALM.list().map(s=>ALM.state(s))"); chk('after recovery alarms are RTN-UNACK (ack still needed)', r and all(x.startswith('RTN') for x in r), r)
        await pg.evaluate("ALM.ackAll()"); await pg.evaluate(RUN, 2)
        chk('acknowledged + returned alarms are cleared and journaled', await pg.evaluate("ALM.list().length==0&&ALM.J.some(j=>j.type=='CLEARED')"))
        # --- KPIs ---
        K = await pg.evaluate("ALM.kpi()"); chk('KPI counts activations', K['total'] >= 1 and K['top'], {k: K[k] for k in ('total', 'last10', 'peak10', 'cls')})
        # --- export ---
        csv = await pg.evaluate("ALM.csv()"); chk('CSV has BOM, header and rows', csv.startswith('\ufeffclock,sim_mm_ss,event') and csv.count('\n') > 3)
        js = json.loads(await pg.evaluate("ALM.json()")); chk('JSON export parses', 'journal' in js and 'kpi' in js)
        # --- UI ---
        await pg.evaluate("document.getElementById('rs').click()"); await pg.wait_for_timeout(300)
        await pg.evaluate("E['P-1001'].on=false;E['P-5002'].on=false"); await pg.evaluate(RUN, 30); await pg.wait_for_timeout(500)
        rows = await pg.locator('#abody .ar').count(); chk('active tab lists alarms', rows > 0, rows)
        await pg.click('#abody button[data-a="ack"] >> nth=0'); await pg.wait_for_timeout(200)
        chk('ACK button works', await pg.evaluate("ALM.J.some(j=>j.type=='ACK')"))
        await pg.click('#abody button[data-a="shf"] >> nth=0'); await pg.wait_for_timeout(200)
        chk('Shelve button works', await pg.evaluate("ALM.counts().shelved==1"))
        await pg.click('#atb button[data-t="his"]'); await pg.wait_for_timeout(200)
        async with pg.expect_download() as d: await pg.click('#abody button[data-a="csv"]')
        dl = await d.value; chk('CSV download from the History tab', dl.suggested_filename.endswith('.csv'), dl.suggested_filename)
        await pg.click('#atb button[data-t="kpi"]'); await pg.wait_for_timeout(200)
        chk('KPI tab renders', await pg.locator('#abody .kc').count() >= 5)
        await pg.screenshot(path='/tmp/alm_kpi.png')
        await pg.click('#atb button[data-t="act"]'); await pg.click('#abody .ar >> nth=0'); await pg.wait_for_timeout(300)
        chk('clicking a row opens the equipment', await pg.evaluate("sel!==null"))
        chk('no page errors', not errs, errs)
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
