# Stage 3 — Alarm management (done)

## What was added
- **`js/alarms.js`** (`ALM`, no DOM). The solver still raises raw conditions in `alarms`; `ALM` mirrors them every tick (simulated time) and adds:
  - **Priority** (rules in `priOf`): P1 Critical = burner trip, PSV lifting, pressure > 130 % of its limit, temperature > 115 % of its limit · P2 Major = pressure/temperature high, level high-high · P3 Minor = level low-low.
  - **ISA-18.2-style states**: active-unacknowledged, active-acknowledged, returned-unacknowledged (ack still needed), returned-acknowledged → cleared.
  - **Shelving** (5 / 15 / 60 min): hidden from the list, badge and priority counts; returns automatically **unacknowledged** when time elapses; manual unshelve.
  - **Journal** (3000 events): ACTIVE, ACK, RTN, CLEARED, SHELVE, UNSHELVE, ESCALATED **and operator actions** (start/stop, scenario, Reset, controller SP/OP/mode/Kp/Ti, Ack-all).
  - **KPIs** (EEMUA 191 / ISA-18.2): alarms in the last 10 min, peak per 10 min, average per hour with class (≤ 6 acceptable, ≤ 12 manageable, > 12 overloaded), alarm flood (> 10 in 10 min), standing and stale (> 30 min) alarms, top-5 most frequent, chattering (≥ 3 in 10 min).
  - **Export**: CSV (UTF-8 BOM, opens correctly in Excel with Arabic) and JSON (journal + KPIs).
- **UI** (bottom area, expandable): tabs Active / Shelved / History / KPI, priority filter chips with live counts, Ack-all, per-row Ack and Shelve, optional alert sound (off by default), click a row to open the equipment and its faceplate. Equipment on the diagram take the colour of their highest-priority active alarm and blink while unacknowledged.
- AR / EN, RTL.

## Compatibility
The solver was not touched in this stage. `tools/sim_regress.py` (6 scenarios) and `tools/ctl_test.py` still pass.

## Limits
- Priorities are rule-based on the alarm type (no per-alarm configuration table yet); no alarm suppression by design / out-of-service, no "first-out" grouping, no alarm-to-action guidance.
- The journal lives in memory: it is lost on page reload (export first). Persistence → Stage 8.
- Times are simulated seconds since page load plus the browser clock; the HMI runs at 1× only.
- The sound uses WebAudio and needs a first click on the bell button (browser autoplay rules).
