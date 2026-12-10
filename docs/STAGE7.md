# Stage 7 — Training mode, instructor tools and SIS cause & effect (done)

## Training scenarios (Training tab)
Five scenarios with a timed initiating event, weighted objectives (total 100), a time limit and a debrief:
| # | Scenario | Level | Initiating event | Key objectives |
|---|---|---|---|---|
| 1 | Crude charge pump trip | 1 | P-1001 trips | ack ≤ 30 s · protect heater (TIC MAN, fire ≤ 20 %) · restart pump · charge back, FIC AUTO · PSV must not lift |
| 2 | Cooling-water loss | 2 | P-5002 trips | ack · cut charge ≤ 35 t/h within 2 min · restore cooling · restore charge · no PSV lift |
| 3 | Blind level transmitter + feed increase | 3 | LIC-1103 transmitter freezes, charge raised to 75 t/h | detect (LIC MAN within 2.5 min) · bring level ≤ 70 % · no SIS trip · never > 90 % |
| 4 | Furnace firing runaway — SIS recovery | 2 | TIC-1102 output fails to 100 % → SIS trips F-1001 | TIC back to AUTO/≤ 50 % · reset the latched trip after the cause clears · restart · 360 ± 5 °C · no damage |
| 5 | Loss of fuel gas | 2 | FG-001 lost, heaters trip | ack · cut charge ≤ 10 t/h · restore fuel gas · heaters running · charge restored |
Scoring: an objective met by its deadline = full weight, up to 1.5x the deadline = half, later = 0; "keep" objectives lose their weight when violated; each hint costs 3 points. Grades: ≥ 90 Excellent, ≥ 75 Good, ≥ 60 Pass. The debrief lists every objective with time and points, the event timeline (alarms, operator actions, SIS, faults) and exports as HTML / JSON.
**Objectives are an educational operating convention for this training plant, not a site procedure** — they are plain data in `js/training.js` (`SCENARIOS`); edit them to match your own procedures.

## Instructor tools
Freeze / run, speed ×1 ×2 ×5 ×10 (indicator always visible in the top bar), step +10 s while frozen, fault injection (equipment trip, controller output stuck, transmitter frozen, transmitter bias +15 % of span), list and clear faults. All instructor actions are journaled. Available to everyone in this build (no access control).

## SIS cause & effect (Safety C&E)
7 automatic causes (V-1001 pressure/level, F-1001/F-1002/F-2001 outlet temperature, V-2001 pressure) and 2 manual push buttons (ESD-1 crude+vacuum shutdown, ESD-0 plant shutdown) mapped to 8 effects. Trips are **latched**: the equipment stays off, a priority-1 alarm `SIS-<id>` is raised, restart is refused (with the reason) until the cause has cleared and the trip has been reset. Per-cause bypass (journaled) and a global SIS switch. Set-points are training conventions, not a SIL design.

## Verification
`tools/train_test.py` (39 checks): no spurious trips in 10 min normal operation · trip/latch/reset/bypass/ESD · faults · speed ×5 and freeze with the real timer · **for every scenario a scripted good response scores 90–100 and doing nothing scores 10–45** · UI (cards, HUD, hint cost, instructor panel, matrix, ESD with confirmation, start refusal, debrief export, Arabic). All older tools still pass; they now disable SIS or reset it explicitly because the live timer runs SIS between test calls.

## Limits
- No scenario replay / recording; no guided start-up / shutdown checklists (suggestion #20) and no HAZOP what-if library (#16) yet.
- Progress and attempts live in memory (lost on reload). No trainee identity or access control.
- Scoring checks plant state and operator actions only; it does not judge reasoning. Calibration was done against scripted responses — try each scenario yourself and adjust deadlines/weights.
- SIS and faults act on the CDU/VDU/HT equipment listed above; other units have no latched trips.
