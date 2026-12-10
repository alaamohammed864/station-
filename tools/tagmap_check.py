#!/usr/bin/env python3
"""Validates data/tagmap.json: every P&ID tag is mapped, every mapped group exists in the GLB model.
Usage: python3 tools/tagmap_check.py   (exit 1 on problems)"""
import gzip, json, re, struct, subprocess, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
tm = json.load(open(ROOT / 'data' / 'tagmap.json'))
d = gzip.open(ROOT / 'refinery-meshopt-webp-q82-optimized.glb.gz').read()
n = struct.unpack('<I', d[12:16])[0]; glb = json.loads(d[20:20 + n])
groups = {re.sub(r'_\d+$', '', x.get('name', '')) for x in glb['nodes']}
js = "const SH=[];" + open(ROOT / 'js' / 'data.js', encoding='utf-8').read().split('const SH=', 1)[1].split('const PP=')[0] + ";console.log(JSON.stringify(EQ.map(e=>e[1])))"
tags = json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout)
bad = 0
for t in tags:
    if t not in tm['tags']: print('UNMAPPED tag', t); bad += 1
for t, m in tm['tags'].items():
    if t not in tags: print('UNKNOWN tag in map', t); bad += 1
    for g in m['g']:
        if g not in groups: print('MISSING group', g, 'for', t); bad += 1
print(f"{len(tags)} P&ID tags, {len(tm['tags'])} mapped, {len({g for m in tm['tags'].values() for g in m['g']})} distinct 3D groups — {'OK' if not bad else str(bad) + ' problem(s)'}")
sys.exit(1 if bad else 0)
