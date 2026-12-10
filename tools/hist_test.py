#!/usr/bin/env python3
"""Stage-5 tests: historian, trends, snapshots, reports (headless).  Usage: python3 tools/hist_test.py [shots_dir]   (exit 1 on failure)"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); OUT.mkdir(exist_ok=True)
RUN = "(s)=>{for(let i=0;i<s*4;i++){ctlStep(.25);step(.25);ALM.step(.25);HIST.sample(.25)}}"
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 860})
        await ctx.add_init_script("window.print=()=>{window.__printed=true}")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.setItem('vh-lang','en')")
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(500)
        await pg.evaluate("SIS.on=false")   # these tests drive the plant by hand; SIS has its own test (train_test.py)
        # ---- historian core ----
        await pg.evaluate("HIST.reset();ALM.reset();ctlReset()")
        await pg.evaluate(RUN, 300)
        n = await pg.evaluate("HIST.count()"); chk('1 Hz sampling (~300 samples for 300 s)', 295 <= n <= 320, n)
        s = await pg.evaluate("HIST.series('F-1001.T',300)"); chk('series returns time/value pairs', len(s['t']) == len(s['v']) > 100 and 340 < s['v'][-1] < 380, s['v'][-1])
        await pg.evaluate("LOOP['FIC-1101'].setSP(60,false)"); await pg.evaluate(RUN, 300)
        f = await pg.evaluate("HIST.series('CRUDE.F',300)"); chk('step change in flow is recorded (50 -> 60 t/h)', f['v'][0] < 53 and f['v'][-1] > 58, (f['v'][0], f['v'][-1]))
        await pg.evaluate("HIST.reset()"); await pg.evaluate(RUN, 7400)
        w = await pg.evaluate("({c:HIST.count(),n:HIST.n,s:HIST.series('CRUDE.F',7200)})")
        chk('ring buffer wraps at 2 h and stays ordered', w['c'] == 7200 and w['n'] > 7200 and all(w['s']['t'][i] < w['s']['t'][i + 1] for i in range(0, 7199, 301)), (w['c'], w['n']))
        # ---- snapshots + diff ----
        await pg.evaluate("HIST.reset();ALM.reset();ctlReset();document.getElementById('rs').click()"); await pg.evaluate(RUN, 120)
        await pg.evaluate("HIST.snapshot('before')"); await pg.evaluate("E['P-1001'].on=false"); await pg.evaluate(RUN, 150); await pg.evaluate("HIST.snapshot('after')")
        d = await pg.evaluate("(()=>{const s=HIST.snaps;return HIST.diff(s[0],s[1])})()")
        chk('diff lists the equipment that tripped', any(x['tag'] == 'P-1001' and x['to'] == 'off' for x in d['states']), [x['tag'] for x in d['states']][:6])
        chk('diff lists changed values and new alarms', len(d['rows']) > 3 and len(d['newAlarms']) > 0, (len(d['rows']), len(d['newAlarms'])))
        csv = await pg.evaluate("HIST.csv(['CRUDE.F','F-1001.T'],60)")
        lines = csv.split('\r\n'); chk('CSV: BOM, header and 60 rows', csv.startswith('\ufeffsim_s,CRUDE.F,F-1001.T') and len(lines) == 61, len(lines))
        # ---- trends UI ----
        await pg.evaluate("document.getElementById('rs').click()"); await pg.evaluate(RUN, 200)
        await pg.evaluate("ALM.op('Test operator action')"); await pg.evaluate("E['P-1002'].on=false"); await pg.evaluate(RUN, 80)
        await pg.click('button[data-u="trd"]'); await pg.wait_for_timeout(400)
        px = await pg.evaluate("(()=>{const c=document.getElementById('trc'),g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data,s=new Set();for(let i=0;i<d.length;i+=4*97)s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size})()")
        chk('trend canvas is drawn (several colours)', px > 8, px)
        chk('default pens present', await pg.locator('#trchips .chip').count() == 4)
        await pg.fill('#trq', 'V-1001'); await pg.wait_for_timeout(200)
        chk('search filters the channel list', 0 < await pg.locator('#trlist label').count() < 8)
        await pg.locator('#trlist input').first.click(); await pg.wait_for_timeout(200)
        chk('pen added from the list', await pg.locator('#trchips .chip').count() in (4, 5))
        box = await pg.locator('#trc').bounding_box(); await pg.mouse.move(box['x'] + box['width'] * .6, box['y'] + box['height'] * .4); await pg.wait_for_timeout(300)
        chk('cursor shows values', 'cu' in await pg.inner_html('#trinfo'))
        await pg.select_option('#trr', '120'); await pg.click('#trp'); chk('range + pause controls work', await pg.inner_text('#trp') == 'Resume')
        await pg.click('#trp'); await pg.screenshot(path=str(OUT / 'trends.png'))
        async with pg.expect_download() as dl: await pg.click('#trcsv')
        chk('trend CSV download', (await dl.value).suggested_filename.endswith('.csv'))
        # faceplate -> trend
        await pg.click('button[data-u="cdu"]'); await pg.wait_for_timeout(300)
        await pg.click('.e[data-t="V-1001"] .sh >> nth=0'); await pg.wait_for_timeout(300); await pg.click('#totrend'); await pg.wait_for_timeout(400)
        chk('faceplate Trend button opens the trend with that equipment', await pg.evaluate("cur=='trd'&&pens.every(k=>k.startsWith('V-1001'))"), await pg.evaluate("pens"))
        # ---- reports UI ----
        await pg.click('button[data-u="rpt"]'); await pg.wait_for_timeout(300)
        await pg.fill('#rpop', 'Tester A'); await pg.fill('#rpnt', 'Handover: P-1002 stopped for test.')
        async with pg.expect_download() as dl: await pg.click('#rpg')
        d1 = await dl.value; path = await d1.path(); html = open(path, encoding='utf-8').read()
        chk('report downloads as HTML with operator, notes and sections', 'Tester A' in html and 'P-1002 stopped for test' in html and 'Active alarms' in html and 'Controllers' in html and html.count('<svg') >= 4, len(html))
        chk('report lists the stopped equipment and operator actions', 'P-1002' in html and 'Test operator action' in html)
        async with ctx.expect_page() as pop: await pg.click('#rpp')
        pp = await pop.value; await pp.wait_for_timeout(1200); chk('print view opens and calls print()', await pp.evaluate("!!window.__printed") and 'Shift Handover' in await pp.content())
        await pg.click('#rpst'); await pg.fill('#rpsl', 'after'); await pg.click('#rpst'); await pg.wait_for_timeout(200)
        await pg.evaluate("E['P-1003'].on=false"); await pg.evaluate(RUN, 60); await pg.click('#rpst'); await pg.wait_for_timeout(200)
        chk('snapshots listed and comparable', await pg.locator('#rpsn .sn').count() >= 2)
        await pg.click('#rpcmp'); await pg.wait_for_timeout(200); chk('compare shows a result', await pg.locator('#rpdiff').inner_text() != '')
        await pg.screenshot(path=str(OUT / 'reports.png'))
        # Arabic report
        await pg.click('#lg'); await pg.wait_for_timeout(400); await pg.click('button[data-u="rpt"]')
        ar = await pg.evaluate("buildReport({operator:'م',shift:'x',notes:'y'})"); chk('Arabic report is RTL', 'dir="rtl"' in ar and 'تقرير تسليم المناوبة' in ar)
        chk('no page errors', not errs, errs)
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
