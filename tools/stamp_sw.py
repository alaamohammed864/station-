#!/usr/bin/env python3
"""Stamp sw.js: regenerate the pre-cache list (SHELL) and VERSION (content hash of every shell file).
Run before each release / commit that changes any app file:   python3 tools/stamp_sw.py
`python3 tools/stamp_sw.py --check` exits 1 when sw.js is stale (used by tools/offline_test.py)."""
import hashlib, pathlib, re, sys, json
ROOT = pathlib.Path(__file__).resolve().parent.parent
def shell():
    files = ['index.html', 'pid.html', 'manifest.webmanifest']
    for pat in ['js/*.js', 'data/*.json', 'icons/*.png', 'vendor/**/*.js']:
        files += sorted(str(p.relative_to(ROOT)) for p in ROOT.glob(pat))
    return files
def stamp():
    files = shell(); h = hashlib.sha1()
    for f in files: h.update(f.encode()); h.update((ROOT / f).read_bytes())
    return files, h.hexdigest()[:10]
files, ver = stamp()
sw = (ROOT / 'sw.js').read_text(encoding='utf-8')
new = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{ver}';", sw)
new = re.sub(r"/\*SHELL\*/.*?/\*END\*/", lambda m: '/*SHELL*/' + json.dumps(['./'] + files) + '/*END*/', new, flags=re.S)
if '--check' in sys.argv:
    print('sw.js is current' if new == sw else 'sw.js is STALE — run tools/stamp_sw.py'); sys.exit(0 if new == sw else 1)
(ROOT / 'sw.js').write_text(new, encoding='utf-8'); print('sw.js stamped', ver, len(files) + 1, 'files')
