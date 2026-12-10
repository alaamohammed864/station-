# Stage 8 — Offline (PWA) and persistence (done)

## Offline / installable
- **three.js r160 is vendored** in `vendor/three-0.160.0/` (build + the four addons used; MIT, unmodified). The import map no longer points to jsDelivr: no CDN dependency, no external request at all (known issue #6 of the original brief). This also helps where jsDelivr is slow or blocked.
- **`sw.js` service worker**: pre-caches the app shell (html, js, data, icons, vendor); html/js/json are *network-first with a 3 s timeout* (a new deployment is picked up when online, the cache is the offline fallback), vendor/icons/model are *cache-first*. The 3D model (~4 MB) is cached the first time the page has loaded it. Old caches are deleted on activation; a toast says "Ready to work offline" / "App updated — reload".
- **`manifest.webmanifest` + icons**: installable (Chrome/Edge *Install*, Android/iOS *Add to Home screen*), standalone window.
- **Release rule**: `python3 tools/stamp_sw.py` regenerates the pre-cache list and a content-hash VERSION in `sw.js`. If you forget, `tools/offline_test.py` fails ("sw.js is STALE").
- `vercel.json`: `sw.js` and the manifest always revalidate; `vendor/` is immutable.

## Persistence (IndexedDB, browser-local — nothing is sent anywhere)
- **Saved**: alarm/operator journal (3000 events) and KPI counters, the 2-hour historian (all channels), snapshots, training attempts, controller tuning (Kp, Ti), and small UI preferences (trend pens/range, operator name, shift, notes).
- **Not saved on purpose**: live plant state (the plant restarts from design), SIS bypass / SIS switch, injected faults, freeze/speed — a bypass or fault must never survive silently.
- Autosave every 20 s when something changed, and on page hide/close; restore on load (the main loop waits until restore finished). A `SESSION RESTORED …` event is added to the journal; simulated time continues monotonically.
- **Reports → Saved data**: Save now, Export backup (JSON: journal, snapshots, attempts, tuning — not the historian buffers; use the CSV export for those), Import backup, Clear saved data.

## Verification
`tools/offline_test.py` (19 checks, everything served from localhost with no CDN): service worker active, model cached, 26 shell files cached; with the network switched off: 3D page + model + tag map reload from the cache, P&ID simulation runs, trends/training views open, `pid.html` opens directly; persistence across reload (journal, 330 s of history, snapshot, training attempt, tuning, operator name), plottable restored history, backup export, clear, import. All other tools still pass.

## Limits
- Open the app once online before relying on offline use (the model is cached on first load). Browsers may evict site data under storage pressure; export a backup of anything important.
- Service workers need https:// or localhost (Vercel is https). Opening the files from `file://` works for the P&ID but without offline caching.
- iOS Safari limits storage for sites that are not added to the Home screen.
- The backup file does not contain the historian buffers (size); a restored backup therefore brings journal/snapshots/attempts but not the trend history.
