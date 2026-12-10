#!/usr/bin/env python3
"""Simulation regression: runs every training scenario and compares the set of running equipment and
active alarms with tools/baseline.json (captured from the original 291-line pid.html).  Exit 1 on any difference."""
import json, asyncio, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
JS = """(scn)=>{if(typeof ctlReset==='function')ctlReset();if(typeof SIS!=='undefined'){SIS.reset_all();SIS.on=false}if(typeof THERMO!=='undefined'){THERMO.reset();THERMO.alarmsOn=false}Object.values(E).forEach(o=>{o.on=true;o.lv=INIT[o.tag].l;o.cur={}});alarms={};for(let i=0;i<80;i++)step(1);alarms={};
 if(scn!==null)SCN[scn][1].forEach(t=>E[t].on=false);for(let i=0;i<150;i++)step(1);
 return{run:Object.values(E).filter(o=>o.pass).map(o=>o.tag).sort(),alm:Object.keys(alarms).filter(k=>alarms[k].act).sort()}}"""
async def main():
    base = json.load(open(ROOT / 'tools' / 'baseline.json')); ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(400)
        for k, v in base.items():
            r = await pg.evaluate(JS, None if k == 'None' else int(k))
            same = r['run'] == v['run'] and r['alm'] == v['alm']; ok &= same
            print(f"scenario {k:>4}: running={len(r['run'])} alarms={len(r['alm'])}  {'OK' if same else 'DIFFERS'}")
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
