# Stage 4 — Thermo-lite engine (done, scoped down)

**Scope decision**: a full thermodynamic engine (components, EOS, column rigorous models) would replace the qualitative solver and break the verified baseline. This stage adds a *thermo-lite layer on top of the solver*: it never changes which equipment is running (pass logic) and equals the supplied design data at design conditions. Coefficients are **educational, not fitted to real plant data**.

## What it models (`js/thermo.js`, `THERMO`)
- **Mass flows (kg/h) for every labelled pipe**: crude charge × QF; column cuts that move with the furnace outlet temperature (+1.5 % distillate per 10 °C, mostly diesel, 30 s filter) with the residue/diesel changes propagated to the VDU and hydrotreater/amine units; reflux ratio R/D (design 0.75, adjustable 0.4–1.2 on the T-1001 faceplate): product unchanged, overhead and condenser load change.
- **Heat duties (kW)**: preheat exchanger E-1001, furnace F-1001 (+ **fuel gas kg/h**, 85 % efficiency, LHV 48 MJ/kg — fuel gas now has a live flow label), overhead condenser E-1003 (+ **cooling water t/h**, ΔT 10 K). Preheat outlet temperature depends on charge rate and on **fouling**.
- **Preheat fouling** (instructor fault, 30 %): outlet 180 → 153 °C, furnace duty and fuel +15 %, firing demand 50 → 57 %; TIC-1102 compensates and holds 360 °C. The furnace's firing demand (`THERMO.fireReq`) replaces the former fixed 50 %·QF in the Stage-2 temperature model (identical at design).
- **Naphtha end point** (illustrative: 165 °C at design, +0.3 °C/°C of furnace outlet, −60 °C per unit of extra reflux ratio).
- **Pumps (P-1001…P-1005)**: H–Q operating point with affinity laws (speed from LIC-1103 for P-1002), capacity margin; **NPSH** of P-1002 from the V-1001 level and pressure; **cavitation alarm** (P2 `P-1002CV`) after 10 s of negative margin (below ~17 % level; the SIS LALL trip at 3 % protects the pump first).
- **Material balance** (Reports tab and shift report): T-1001, V-1001, E-1001 hot side, CDU and plant — closure 100 % on the CDU rows, 99.4 % on the plant line at design (supplied flows leave ~0.3 t/h unaccounted). `tools/balance_check.py` lists equipment whose design pipe flows do not close (none among the 4 fully quantified).
- Historian channels: F-1001/E-1001/E-1003 duty, fuel gas, yields, naphtha end point.

## Compatibility
Pass/alarm logic untouched: `tools/sim_regress.py` (6 scenarios) still identical to the baseline. At QF = 1, no fouling, rr = 0.75 every labelled pipe equals its data flow within 0.1 % (residual = filtered measurement noise).

## Verification (`tools/thermo_test.py`, 33 checks)
Design equivalence · balances close · charge +20 % (feed 60 t/h, preheat 172 °C, firing 62.6 %, TIC follows) · fouling 30 % and clearing · furnace +12 °C (residue to VDU −3.8 %, diesel up, VDU/HT flows follow) · reflux ratio 1.0 (reflux = product, overhead +14 %, EP 150 °C) · pump design point, affinity laws, NPSH, cavitation alarm · historian · UI faceplates, reflux input journaled, instructor fouling, balance table, shift report.

## Limits
- Only the CDU has detailed models; VDU / hydrotreater / amine flows follow it through simple factors and their own temperatures/pressures stay qualitative.
- No component thermodynamics, no energy balance on columns, no heat integration beyond E-1001, no compressor curves / surge, no desalter, no catalyst deactivation, no tank breathing (suggestions A1, A4–A12 not done).
- Pump curves are diagnostic (they do not reduce flow); cavitation only raises an alarm.
- Constants (cp, latent heat, yields vs temperature, end-point formula, NPSH geometry) are illustrative and meant to be edited in `js/thermo.js`.
