# VARNHOLT Refinery Digital Twin · التوأم الرقمي لمصفاة Varnholt

Static site (Vercel, no build step): **`index.html`** = 3D digital twin (Three.js, walk mode) · **`pid.html`** = P&ID / HMI operator screen (hosted in an iframe by `index.html`).
موقع ثابت بدون build: الشاشة الرئيسية ثلاثية الأبعاد، والشاشة الثانوية مخططات P&ID تفاعلية.

Live: https://new-refinery.vercel.app/

**Installable and offline**: open it once online; the browser then caches the app, the vendored three.js and the 3D model (service worker). Use *Install* / *Add to Home screen* for a standalone app. Records (journal, 2 h history, snapshots, training attempts) are saved in the browser (IndexedDB) and restored on the next visit.

## P&ID / HMI structure (Stage 1)

```
pid.html            UI: i18n (AR/EN, RTL), rendering, faceplate, alarms, interaction, main loop
js/data.js          Process definition: sheets, equipment (EQ), pipes (PP), medium colours
js/layout.js        Geometry: position of every item per sheet (LAY), size overrides (SZO), label hints (LP), overview blocks (OVL)
js/isa.js           ISA-5.1 symbol library: equipment, valves, instrument bubbles, line types, legend sheet
js/router.js        Orthogonal A* pipe router, label placement, layout checker (no dependencies)
js/engine.js        Qualitative simulation (flow propagation, levels, P/T, alarms). Stage-2 hooks: o.qin/o.qout, o.dT, o.dP (neutral by default)
js/sis.js           Stage 7: SIS cause & effect (latched trips, ESD-1/ESD-0, bypass) — hooks into the solver's alarm pass
js/training.js      Stage 7: SIMCTL (freeze / speed), FAULTS (instructor injection), TRN (5 scenarios, objectives, scoring)
js/thermo.js        Stage 4: thermo-lite (mass flows incl. column cuts, duties, fouling, pump H-Q / NPSH) — never changes which equipment runs
js/store.js         Stage 8: IndexedDB persistence (autosave / restore / backup)
js/pwa.js           Stage 8: service-worker registration + offline-ready toast
sw.js               Stage 8: service worker (generated list/version — run tools/stamp_sw.py before each release)
manifest.webmanifest, icons/, vendor/three-0.160.0/   Stage 8: PWA manifest, icons, three.js r160 (no CDN)
js/historian.js     Stage 5: historian (1 Hz, 2 h ring buffers, ~65 channels), snapshots + diff, CSV (no DOM)
js/alarms.js        Stage 3: alarm management (ISA-18.2 style): priorities, states, shelving, journal, KPIs, CSV/JSON export (no DOM)
js/control.js       Stage 2: PID class (AUTO/MAN, anti-windup, bumpless, SP ramp) + 4 CDU loops: FIC-1101, TIC-1102, LIC-1103, PIC-1104
data/tagmap.json    Stage 6: P&ID tag -> 3D model group(s); edit freely, validate with tools/tagmap_check.py
tools/              layout_check.py (layout + screenshots) · sim_regress.py (simulation regression) · ctl_test.py (controller behaviour) · alm_test.py (alarm management) · tagmap_check.py · hist_test.py (historian/trends/reports) · train_test.py (SIS, faults, scenarios, scoring, UI) · thermo_test.py · balance_check.py · offline_test.py · stamp_sw.py · link3d_test.py (3D link, headless WebGL) · baseline.json
```

Rules: positions are multiples of 10 px (routing grid) · sizes in `ISA.SZ` are multiples of 10 · use `X:L*` on a header (`hdr`) to align a port with its partner · never store geometry in `E[tag].h` (reserved for trend history; geometry is `E[tag].geo`).

## Checks before every commit
```bash
pip install playwright && playwright install chromium
python3 tools/layout_check.py      # 0 layout issues, 0 console errors, 0 alarms after start-up
python3 tools/sim_regress.py       # simulation identical to baseline (all 6 training scenarios)
python3 tools/ctl_test.py          # PID loops: set-point tracking, disturbance, MAN/AUTO, valve closure, Reset
python3 tools/alm_test.py          # alarms: priority, ack, shelving, RTN/clear, journal, KPIs, export, UI
python3 tools/hist_test.py         # historian, trends, snapshots, shift report, CSV
python3 tools/thermo_test.py       # balances close, duties, fouling, column cuts, reflux ratio, pump curves, NPSH, UI
python3 tools/balance_check.py     # per-equipment material balance of the DESIGN data (informational)
python3 tools/train_test.py        # SIS C&E, faults, sim control, 5 scenarios (good run >= 85, idle < 50), UI
python3 tools/tagmap_check.py      # every P&ID tag mapped, every 3D group exists in the GLB
python3 tools/link3d_test.py       # 3D <-> P&ID link (headless WebGL, no internet needed)
python3 tools/offline_test.py      # service worker, offline reload, persistence, backup/restore
python3 tools/stamp_sw.py          # REQUIRED before every release that changes an app file (use --check to verify)
```
Open `pid.html` over `http://` or `file://` (it loads `js/*.js` with relative paths).
