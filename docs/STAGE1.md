# Stage 1 — layout cleanup + ISA-5.1 symbol library (done)

## What changed
- **All 6 sheets + overview re-laid out** on a 10 px grid. New orthogonal router (A*, bend/crossing/overlap costs) avoids equipment and labels; layout checker reports 0 issues on every sheet.
- **Labels**: tag + ISA instrument bubbles (field / DCS mounting) with live values; label side and slide position chosen automatically away from ports, leads, stubs and neighbours. Equipment name moved to tooltip and faceplate.
- **Unique loop numbers** (ISA): TI-1001, TI-1002 … per variable letter and unit group (before: TI-1001 appeared on E-1001, F-1001 and T-1001 at once).
- **Headers** (`hdr` type) for export / fuel gas / steam / cooling-water: ports align with the partner (`L*`), like real P&IDs.
- **Off-page stubs** with 3-line labels: `→ UNIT · TAG`, service, live flow (t/h). Flow arrows on every line.
- **Overview**: 5 units in a row, utilities/flare as a bus (was 12 crossing lines, now 3).
- **Legend sheet** (new tab): equipment, valve types, instrument bubbles, line types, media colours.
- **Code split** into `js/*.js` (no build step).
- **Fix**: Reset button gave a false "T-1002 Pressure HIGH" alarm (pressures restarted at 1 bar without the start-up warm-up). Reset now warms up exactly like start-up.

## Verified (headless Chromium)
layout_check: 0 issues on sto/cdu/vdu/ht/am/ut/ov · 0 console errors · 0 alarms after start-up · simulation: running-equipment and alarm sets identical to the original for all 6 scenarios + baseline · AR (RTL) and mobile viewport rendered.

## Not done / known limits
- Not yet tested inside `index.html` iframe on the live site (Three.js loads from CDN; no internet in the build sandbox) — `pid.html` itself is unchanged in its `postMessage` contract (`show3d`).
- Overview: three long arcs between non-adjacent units are not labelled.
- Instrument signals (FT/PT/LT + controllers, dashed signal lines) → Stage 2. Line numbers/specs → Stage 2/3.

## Addendum for PROJECT_BRIEF.md
Replace §3 layout with the structure in README; §5.1 data now lives in `js/data.js` (EQ has no x/y — positions in `js/layout.js`); §6 item 1 (CDU overlaps) and item 2 (file size) are resolved; roadmap Stage 1 = done.
