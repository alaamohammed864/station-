# Stage 6 — 3D <-> P&ID link (done)

## Message contract (index.html <-> pid.html)
| Direction | Message | Effect |
|---|---|---|
| P&ID -> 3D | `{type:'show3d', tag}` ("Show in 3D" button) | switch to 3D, highlight the equipment's group, fly the camera to it, open the info card |
| P&ID -> 3D | `{type:'state', states:{tag:{s:'run'|'off'|'trip', a:priority|0}}}` every 1 s | status markers and the card's live status |
| 3D -> P&ID | `{type:'select', tag}` | open the tag's sheet and its faceplate |
| 3D -> P&ID | `{type:'lang', lang}` | language stays in sync (also on frame load) |

## Features
- **Fly-to + highlight**: pulsing cyan box around the equipment group, smooth camera move (cancelled as soon as you touch the scene).
- **Click to inspect** (orbit mode): click any model part -> its group is highlighted and the card lists every P&ID tag in that area; click a tag chip -> P&ID opens on that equipment.
- **Status markers** above every mapped group (toggle in the top bar): green running · grey stopped · amber tripped · yellow/orange/red alarm by priority, pulsing. Worst state in the group wins. An idle PSV counts as healthy.
- **data/tagmap.json**: 71 tags -> 26 groups of the model (`cdu_atmospheric_column`, `cdu_crude_heater`, `cdu_equipment`, `hydrotreater_1`, `amine_unit`, `sru_unit`, `cooling_tower_1/2`, `flare_stack`, tanks, sphere ...). `tools/tagmap_check.py` validates it against the GLB.

## Honest limits
- The model is organised by **area/unit groups**, not by individual equipment: e.g. all CDU pumps/exchangers/drums share the group `cdu_equipment`, so they highlight together (the card says so and lists the tags). Finer mapping needs a re-export of the model with named meshes.
- **Tank <-> product assignment is an assumption** (nearest bund: T1xx crude, T3xx gasoline, T5xx middle distillates, T4xx diesel, T2xx VGO, T7xx fuel oil, S1 LPG). Edit `data/tagmap.json` if your plant convention differs.
- Hydrotreater uses `hydrotreater_1`; `hydrotreater_2` and the reformer/FCC/coker areas of the model have no P&ID counterpart yet.
- Picking works in orbit mode only (not in walk mode). Markers are screen-space sprites without occlusion.
- Tested headless with software WebGL (slow but real): load, fly-to, picking, both navigation directions, state colours, language sync. Not tested on a real GPU/phone, and not tested on the live Vercel deployment (CDN three.js) — run `tools/link3d_test.py` against it after deploying.

## Test note
`tools/sim_regress.py` now calls `ctlReset()` before every scenario. The live UI timer keeps running the Stage-2 controllers between test calls and leaves factors (`qin/qout/dT/dP`) on the equipment; the Reset button clears them, so the test must too. Verified: 40 consecutive full scenario sequences give zero deviation from the baseline, on both this build and the original pid.html.
