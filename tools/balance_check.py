#!/usr/bin/env python3
"""Material balance of the DESIGN data (js/data.js), per equipment, for equipment whose every process pipe carries a flow figure.
Informational: prints the equipment whose out/in differs by more than the tolerance (default 2 %).  --strict exits 1 if any.
Usage: python3 tools/balance_check.py [--tol 2] [--strict]"""
import json, pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
tol = float(sys.argv[sys.argv.index('--tol') + 1]) if '--tol' in sys.argv else 2.0
js = r"""
const vm=require('vm'),fs=require('fs'),ctx={console};vm.createContext(ctx);
for(const f of ['isa','layout','data','router','engine']){let c=fs.readFileSync(process.argv[1]+'/js/'+f+'.js','utf8');
 c=c.replace(/^const (\w+) =/mg,'var $1 =').replace(/^const (\w+)=/mg,'var $1=').replace(/^let (\w+)=/mg,'var $1=');if(f=='router')c=c.replace('if (typeof module','if(false&&typeof module');vm.runInContext(c,ctx)}
const {E,AUX}=ctx,out=[];
for(const o of Object.values(E)){const ins=o.ins.filter(p=>!AUX[p.m]),outs=o.outs.filter(p=>!AUX[p.m]);
 if(!ins.length||!outs.length)continue;if([...ins,...outs].some(p=>p.f===undefined))continue;
 const i=ins.reduce((s,p)=>s+p.f,0),x=outs.reduce((s,p)=>s+p.f,0);out.push({tag:o.tag,name:o.name,in:i,out:x});}
console.log(JSON.stringify(out));"""
rows = json.loads(subprocess.run(['node', '-e', js, str(ROOT)], capture_output=True, text=True, check=True).stdout)
bad = [r for r in rows if abs(r['out'] - r['in']) > tol / 100 * max(r['in'], r['out'])]
print(f"{len(rows)} equipment with every process pipe quantified; {len(bad)} differ by more than {tol} %:")
for r in bad: print(f"  {r['tag']:8} in {r['in']:>7} out {r['out']:>7}  Δ {r['out'] - r['in']:>+7} kg/h ({(r['out'] - r['in']) / max(r['in'], 1) * 100:+.1f} %)  {r['name']}")
print('(streams without a flow figure are not checked; steam, fuel, air, N2 and cooling water are utilities)')
sys.exit(1 if bad and '--strict' in sys.argv else 0)
