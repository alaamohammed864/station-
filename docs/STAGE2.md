# Stage 2 — PID controllers (CDU) (done)

## What was added
- `js/control.js`: `PID` class — PI with error in % of span, direct/reverse action, **AUTO/MAN**, **bumpless** transfer, conditional-integration **anti-windup**, SP **ramp**, hold (frozen + tracking) while the equipment is not running.
- Four loops on the CDU, each with ISA bubble on the final element (`FIC 1101`, `TIC 1102`, `LIC 1103`, `PIC 1104`) showing live PV and mode (A/M):
  | Loop | PV | Final element | Effect modelled |
  |---|---|---|---|
  | FIC-1101 | crude charge flow (design 50 t/h) | FV-1001 opening (design 60 %) | throughput factor `QF`; 0 % closes the valve and stops the train |
  | TIC-1102 | F-1001 outlet temperature | firing rate | outlet T = design + 4 °C per % of firing above the load demand |
  | LIC-1103 | V-1001 level | P-1002 speed | outflow = speed/50, inflow follows `QF` |
  | PIC-1104 | V-1001 pressure | K-1001 speed | pressure falls with speed, rises with throughput |
- **Faceplate** in the side panel (select the final element or the measuring equipment): PV, SP, OP, OP bar, AUTO/MAN buttons, Kp, Ti. OP is editable only in MAN; SP changes ramp; fields keep focus while typing (the panel no longer refreshes under the cursor).
- Flows shown on pipes/stubs/faceplate scale with `QF` (utility lines and storage-to-storage lines excluded); the KPI "CRUDE" too.
- Reset restores all controllers.

## Compatibility
Solver hooks are neutral at design values (`??1`, `||0`), so **simulation results are identical** to Stage 1 and to the original for all 6 scenarios (`tools/sim_regress.py`).

## Verified
`tools/ctl_test.py` (14 checks): steady at design · SP 50→60 t/h tracked within 1 t/h · temperature, level and pressure held after the +20 % load step · no alarms · TIC in MAN at 100 % firing → over-temperature alarm (F-1001TH) · bumpless return to AUTO and recovery · FV-1001 at 0 % stops the train, re-opening restores it · Reset. Layout check still 0 issues on all sheets.

## Limits (be aware)
- Only the CDU has loops. VDU/HT/AM flows follow `QF` for display, but their own levels/temperatures do not react dynamically.
- Process responses are first-order educational models, not thermodynamics (that is Stage 4). Tuning values are reasonable, not optimised.
- Valve position / pump speed are numbers in the faceplate, not drawn on the symbols. Instrument signal lines (dashed) between transmitters and controllers are **not drawn** yet.
- Controller state is not persisted across page reloads.
