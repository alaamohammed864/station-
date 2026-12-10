# Stage 5 — Historian, trends, snapshots, reports (done)

## What was added
- **`js/historian.js`** (`HIST`, no DOM): samples every simulated second into 2-hour ring buffers (7200 samples): temperature / pressure / level of every instrumented equipment, PV / SP / OP of the four controllers and the crude charge flow (~65 channels). Series, CSV export (UTF-8 BOM) and operating-point **snapshots** with a **diff** (changed values sorted by relative change > 2 %, equipment state changes, new/cleared alarms).
- **Trends tab**: up to 8 pens from a searchable channel list, ranges 2 – 120 min, pause/resume, per-pen normalised scale (with a floor so that measurement noise is not blown up) or a shared axis when all pens have the same unit, cursor with values at the pointer, **event strip** under the time axis (alarms as triangles coloured by priority, operator actions as blue ticks, alarm lines through the plot), legend with current / min / max, CSV of the visible pens, snapshot button.
- **Faceplate -> trend**: every equipment that has instruments gets a *Trend* button that opens the trend with its channels.
- **Reports tab**:
  - **Shift handover report** (operator, shift, notes) as a self-contained **HTML** file or **Print / Save as PDF** (print stylesheet, A4-friendly): plant status and equipment not running, active and shelved alarms, EEMUA-191 KPIs, controller table, 8 sparklines (last 30 min), all process values, latest operator actions and alarm events, snapshots. Arabic -> RTL.
  - **Historian CSV** (all channels or the selected pens, 5 – 120 min) and **alarm journal CSV**.
  - **Snapshots** list + A/B comparison table.

## Compatibility
The solver is untouched. `sim_regress`, `ctl_test`, `alm_test`, `layout_check`, `tagmap_check`, `link3d_test` still pass.

## Limits
- History, snapshots and the journal live in memory (lost on reload) — persistence is Stage 8. Export before closing.
- 1 Hz resolution, 2 h depth, simulated time only (the HMI runs at 1x).
- PDF is produced through the browser's print dialog (no PDF library, no build step); layout is checked in Chromium only.
- The trend has no zoom/pan, no trend of derived values, no multi-axis for mixed units (use *Normalize*).
