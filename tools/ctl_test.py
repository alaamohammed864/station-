#!/usr/bin/env python3
"""Stage-2 controller tests (headless). Runs the four CDU loops in simulated time and checks the behaviour.
Exit code 1 if any check fails.  Usage: python3 tools/ctl_test.py"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
RUN = "(s)=>{for(let i=0;i<s*4;i++){ctlStep(.25);step(.25)}}"           # s simulated seconds
ST = """()=>({fic:LOOP['FIC-1101'].pv,tic:LOOP['TIC-1102'].pv,lic:LOOP['LIC-1103'].pv,pic:LOOP['PIC-1104'].pv,
 ficOP:LOOP['FIC-1101'].op,ticOP:LOOP['TIC-1102'].op,QF:QF,
 alm:Object.keys(alarms).filter(k=>alarms[k].act),T1:E['T-1001'].pass,F:E['F-1001'].pass})"""
async def main():
    ok = True
    def chk(name, cond, info=''):
        nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto((ROOT / 'pid.html').as_uri()); await pg.wait_for_timeout(400)
        await pg.evaluate("SIS.on=false")   # these tests drive the plant by hand; SIS has its own test (train_test.py)
        await pg.evaluate(RUN, 120); s = await pg.evaluate(ST)
        chk('steady at design: all PV on SP', abs(s['fic'] - 50) < .5 and abs(s['tic'] - 360) < 3 and abs(s['lic'] - 50) < 3 and abs(s['pic'] - 1.5) < .1, s)
        chk('no alarms at design', not s['alm'], s['alm'])
        await pg.evaluate("LOOP['FIC-1101'].setSP(60,false)"); await pg.evaluate(RUN, 200); s = await pg.evaluate(ST)
        chk('FIC follows SP 60 t/h', abs(s['fic'] - 60) < 1, s['fic'])
        chk('TIC holds outlet temperature after load change', abs(s['tic'] - 360) < 4, s['tic'])
        chk('LIC holds receiver level', abs(s['lic'] - 50) < 5, s['lic'])
        chk('PIC holds receiver pressure', abs(s['pic'] - 1.5) < .15, s['pic'])
        chk('throughput factor follows (1.2)', abs(s['QF'] - 1.2) < .03, s['QF'])
        chk('no alarms after +20 % load', not s['alm'], s['alm'])
        await pg.evaluate("(()=>{const t=LOOP['TIC-1102'];t.mode='MAN';t.op=100})()"); await pg.evaluate(RUN, 150); s = await pg.evaluate(ST)
        chk('TIC in MAN with 100 % firing -> furnace over-temperature', s['tic'] > 400 and any('F-1001' in a for a in s['alm']), (s['tic'], s['alm']))
        await pg.evaluate("(()=>{const t=LOOP['TIC-1102'];t.mode='AUTO'})()"); await pg.evaluate(RUN, 300); s = await pg.evaluate(ST)
        chk('bumpless return to AUTO, temperature recovers', abs(s['tic'] - 360) < 6, s['tic'])
        await pg.evaluate("(()=>{const f=LOOP['FIC-1101'];f.mode='MAN';f.op=0})()"); await pg.evaluate(RUN, 20); s = await pg.evaluate(ST)
        chk('FV-1001 closed by 0 % OP stops the crude train', not s['F'] and s['QF'] < .05, (s['F'], s['QF']))
        await pg.evaluate("(()=>{const f=LOOP['FIC-1101'];f.op=60})()"); await pg.evaluate(RUN, 60); s = await pg.evaluate(ST)
        chk('re-opening restores flow', s['QF'] > .9, s['QF'])
        await pg.evaluate("document.getElementById('rs').click()"); await pg.wait_for_timeout(300); s = await pg.evaluate(ST)
        chk('Reset restores controllers and design flow', abs(s['QF'] - 1) < .01 and abs(s['ficOP'] - 60) < .01 and not s['alm'], s)
        chk('no page errors', not errs, errs)
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())
