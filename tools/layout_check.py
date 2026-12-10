#!/usr/bin/env python3
"""Layout checker + screenshots for pid.html.
Usage: python3 tools/layout_check.py [outdir] [lang]
Exit code 1 if any sheet has layout issues (overlaps, pipes through equipment/labels, unrouted pipes),
a console error occurs, or alarms are active right after start-up.  Needs: pip install playwright && playwright install chromium
"""
import sys, asyncio, pathlib
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'shots'); out.mkdir(exist_ok=True)
lang = sys.argv[2] if len(sys.argv) > 2 else 'en'
async def main():
    bad = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(f"localStorage.setItem('vh-lang','{lang}')")
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(500)
        rep = await pg.evaluate('LAYOUT_CHECK()')
        for u, r in rep.items():
            print(f"{u:4} issues={len(r['issues'])} bends={r['bends']} crossings={r['crossings']}")
            for i in r['issues']: print('     -', i)
            bad += len(r['issues'])
        for u in ['ov', 'sto', 'cdu', 'vdu', 'ht', 'am', 'ut', 'leg']:
            await pg.evaluate(f"go('{u}')"); await pg.wait_for_timeout(300)
            await pg.locator('#cv').screenshot(path=str(out / f'{u}.png'))
        al = await pg.evaluate('Object.keys(alarms).length')
        print('console errors:', errs, '| alarms after start-up:', al)
        await b.close()
    sys.exit(1 if (bad or errs or al) else 0)
asyncio.run(main())
