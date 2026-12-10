# VARNHOLT Refinery Digital Twin — Project Brief (updated after stages 1–8)

> For any AI model / developer continuing the project. The owner (Alaa) writes in **Arabic**, expects **bilingual AR/EN UI with RTL**, **complete files** (not prototypes) and git commands; he uploads to GitHub himself.

## What it is
Static site (Vercel, **no build step**): `index.html` = 3D digital twin (Three.js r160 vendored, walk mode, click-to-inspect, status markers) · `pid.html` = P&ID / HMI operator + training platform (hosted in an iframe of `index.html`, also usable alone). Installable and offline (service worker). Live: https://new-refinery.vercel.app/ · Repo: github.com/alaamohammed864/new-refinery.

## Layout
```
index.html  pid.html  sw.js  manifest.webmanifest  vercel.json  README.md
js/data.js      process definition (sheets, equipment EQ, pipes PP)       js/layout.js   positions (10 px grid), sizes, label hints, overview
js/isa.js       ISA-5.1 symbols, bubbles, legend                           js/router.js   A* pipe router, label placement, layout checker
js/engine.js    qualitative solver (flows, levels, P/T, alarms) + hooks    js/control.js  PID class + 4 CDU loops (FIC/TIC/LIC/PIC), faults hooks
js/thermo.js    thermo-lite: flows/cuts, duties, fouling, pump H-Q, NPSH   js/alarms.js   ISA-18.2 alarm manager, journal, KPIs
js/historian.js 1 Hz / 2 h historian, snapshots, diff, CSV                 js/sis.js      SIS cause & effect, latched trips, ESD
js/training.js  SIMCTL, FAULTS, 5 scored scenarios                         js/store.js    IndexedDB persistence      js/pwa.js  SW registration
data/tagmap.json  P&ID tag -> 3D model group     vendor/three-0.160.0/  three.js (no CDN)     icons/  tools/  docs/STAGE*.md
```
`pid.html` contains the UI (i18n AR/EN, rendering, faceplates, alarm bar, trends, reports, training, thermo blocks, 3D link messages).

## Conventions (do not break)
- No build step, no CDN; pin versions. Keep `index.html` = 3D (primary), `pid.html` = HMI. postMessage contract: `show3d`, `select`, `lang`, `state`.
- Bilingual dictionaries in sync; RTL tested; SVG canvas stays `direction:ltr`.
- Positions/sizes are multiples of 10; `E[tag].geo` = geometry (`E[tag].h` is the trend history — never reuse it).
- The solver's pass logic is the verified baseline: add behaviour through hooks (`o.qin/qout`, `o.dT`, `o.dP`, `SIS.alarms`, `THERMO.alarms`), keep defaults neutral, and run `tools/sim_regress.py`.
- Before every release: `python3 tools/stamp_sw.py` and run all tools (README lists them). Tests freeze the live timer (`SIMCTL.paused`) and call `plantReset()` — `plantReset` re-enables SIS.

## Status
Roadmap stages 1–8 are done (see docs/STAGE1…STAGE8.md; stage 4 is a deliberately scoped "thermo-lite"). All tools pass: layout_check, sim_regress, ctl_test, alm_test, tagmap_check, hist_test, train_test, thermo_test, link3d_test, offline_test, balance_check.

## Known limits / next ideas
- Detailed models only on the CDU; VDU/HT/amine/utilities are qualitative. No rigorous thermodynamics, energy balance on columns, compressor surge, desalter, FCC/reformer units, catalyst deactivation.
- 3D model is organised by area groups, not single equipment; tank↔product mapping is an assumption (edit `data/tagmap.json`).
- No guided start-up/shutdown checklists, HAZOP library, scenario replay, trainee identity/access control, backend/OPC-UA adapters, PDF export without the print dialog.
- Not tested on a real GPU / phone / the live Vercel deployment; objectives and SIS set-points are training conventions, not site procedures.
