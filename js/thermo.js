/* VARNHOLT — Stage 4: "thermo-lite" (no DOM).  EDUCATIONAL coefficients, not fitted to real data and not rigorous thermodynamics.
 * Sits on top of the qualitative solver: it never changes which equipment is running (pass logic) — it computes
 *   - consistent mass flows (kg/h) for every labelled pipe: crude charge x QF, column cuts that move with the furnace
 *     outlet temperature, reflux ratio, and unit factors for the VDU / hydrotreater / amine units;
 *   - heat duties (kW): preheat exchanger E-1001, furnace F-1001 (+ fuel gas), overhead condenser E-1003 (+ cooling water);
 *   - preheat fouling (instructor fault) that raises the furnace duty;  - naphtha end point;
 *   - pump H-Q operating points (affinity laws) and NPSH of P-1002 with a cavitation alarm.
 * At design conditions (QF = 1, fouling 0, reflux ratio 0.75, furnace outlet 360 °C) every value equals the original data. */
const THERMO = (() => {
  const CP = { crude: 2.1, hc: 2.2, resid: 2.0, gas: 2.3, h2: 14.3, amine: 3.9, acid: 1.2, fuel: 2.2, water: 4.18, cw: 4.18, steam: 2.0, flare: 2.0, sulfur: 1.1, air: 1.0, n2: 1.04 };   // kJ/kg/K
  const LHV = 48000, EFF = .85, LATENT = 280, CW_DT = 10, TAMB = 30, TTOP = 130;                  // kJ/kg, -, kJ/kg, K, °C, °C
  const find = (a, b) => PL.find(p => p.an === a && p.bn === b);
  const P = {   // pipes with explicit, computed rates
    feed: find('P-6001', 'P-1001'), hot: find('F-1001', 'T-1001'), ovh: find('T-1001', 'E-1003'), gas: find('V-1001', 'K-1001'), ngl: find('K-1001', 'SPH-001'),
    refl: find('P-1002', 'T-1001'), naph: find('P-1002', 'TK-6010'), kero: find('P-1003', 'TK-6014'), dies: find('P-1004', 'P-2001'),
    resid: find('T-1001', 'P-1005'), toVdu: find('E-1001', 'F-1002'), fuel: PL.find(p => p.an === 'FG-001' && p.bn === 'F-1001')
  };
  const E1 = E['E-1001'], F1 = E['F-1001'], D = {
    feed: P.feed.f, Tpre0: E1.t[0], Tfoz0: F1.t[0], rr0: P.refl.f / P.naph.f, fire0: 50,
    y: { gas: P.gas.f / P.feed.f, naph: P.naph.f / P.feed.f, kero: P.kero.f / P.feed.f, dies: P.dies.f / P.feed.f, resid: P.resid.f / P.feed.f }
  };
  const Qfuel0 = D.feed * CP.crude * (D.Tfoz0 - D.Tpre0) / 3600 * 3600 / (EFF * LHV);        // design fuel gas, kg/h
  if (P.fuel && P.fuel.f === undefined) P.fuel.f = Math.round(Qfuel0);                         // so that it gets a live label
  const st = { tf: D.Tfoz0, foul: {}, rr: D.rr0, y: Object.assign({}, D.y), rate: new Map(), uf: { cdu: 1, vdu: 1, ht: 1, am: 1, ut: 1, sto: 1 }, cav: 0, cavOn: false, tpre: D.Tpre0, duty: { E1001: 0, F1001: 0, E1003: 0, fuel: 0, cw: 0 }, ep: 165, prod: {} };
  let alarmsOn = true, on = true;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* preheat outlet temperature: fouling cuts the effectiveness, a higher charge rate shortens the residence time */
  const tpre = (q = QF, fo = st.foul['E-1001'] || 0) => TAMB + (D.Tpre0 - TAMB) * (1 - .6 * fo) * Math.pow(clamp(q, .2, 1.5), -.3);
  const fireReq = () => D.fire0 * QF * (D.Tfoz0 - tpre()) / (D.Tfoz0 - D.Tpre0);                // % firing needed to hold the design outlet temperature

  /* pumps: Hd design head (m), flow() = current mass flow (kg/h), rho kg/m3, optional vessel source for NPSH */
  const PUMPS = {
    'P-1001': { Hd: 180, rho: 850, q0: () => D.feed, flow: () => st.prod.feed },
    'P-1002': { Hd: 80, rho: 700, q0: () => D.y.naph * D.feed * (1 + D.rr0), flow: () => st.prod.naph + st.prod.refl, speed: () => LOOP['LIC-1103'].op / 50, src: { tag: 'V-1001', H: 2.0, z: 1.5, npshr: 2.5 } },
    'P-1003': { Hd: 70, rho: 800, q0: () => D.y.kero * D.feed, flow: () => st.prod.kero },
    'P-1004': { Hd: 90, rho: 840, q0: () => D.y.dies * D.feed, flow: () => st.prod.dies },
    'P-1005': { Hd: 60, rho: 950, q0: () => D.y.resid * D.feed, flow: () => st.prod.resid }
  };
  /* H-Q point of a pump at speed fraction N and mass flow m: shut-off head 1.25 Hd, system curve through the design point */
  function pump(tag) {
    const c = PUMPS[tag]; if (!c) return null;
    const Hd = c.Hd, Hs = 1.25 * Hd, Hst = .3 * Hd, Qd = c.q0() / c.rho, N = c.speed ? Math.max(c.speed(), .01) : 1;
    const Qcap = Qd * Math.sqrt(Math.max(0, (N * N * Hs - Hst) / (Hs - Hst)));                   // intersection with the system curve at this speed
    const Q = (c.flow() || 0) / c.rho, H = N * N * Hs * (1 - (1 - Hd / Hs) * Math.pow(Q / (N * Qd), 2));
    const o = { tag, N, Qd, Q, Qcap, H, Hd, margin: Qcap > 0 ? (Qcap - Q) / Qcap : 0, eff: clamp(1 - Math.pow((Q / Qd - 1), 2) * .6, 0, 1) * .75 };
    if (c.src) {
      const s = E[c.src.tag], lvl = (s.lv ?? 50) / 100, P = (s.cur.p ?? 1.5), Pv = P * (.97 + .0035 * ((s.cur.t ?? 45) - 45));
      o.npsha = c.src.z + c.src.H * lvl + (P - Pv) * 1e5 / (c.rho * 9.81); o.npshr = c.src.npshr * Math.pow(Math.max(Q / Qd, .2), 2); o.npshm = o.npsha - o.npshr;
    }
    return o;
  }

  function step(dt) {
    if (!on) return;
    const Ft = F1.pass ? F1.cur.t ?? D.Tfoz0 : D.Tfoz0;
    st.tf += ((F1.pass ? Ft : D.Tfoz0) - st.tf) * clamp(dt / 30, 0, 1);       // 30 s filter: the yields follow the temperature, not its measurement noise
    const dT = st.tf - D.Tfoz0, q = QF;
    // preheat exchanger: its outlet temperature moves through the solver's temperature hook
    st.tpre = tpre(); E1.dT = st.tpre - D.Tpre0;
    // column cuts: +1.5 % distillate per 10 °C of furnace outlet, mostly diesel
    const dd = clamp(.0015 * dT, -.15, .15), y = st.y;
    y.gas = D.y.gas; y.naph = D.y.naph + .1 * dd; y.kero = D.y.kero + .3 * dd; y.dies = D.y.dies + .6 * dd; y.resid = 1 - y.gas - y.naph - y.kero - y.dies;
    const feed = D.feed * q, pr = st.prod = { feed, gas: y.gas * feed, naph: y.naph * feed, kero: y.kero * feed, dies: y.dies * feed, resid: y.resid * feed };
    pr.refl = st.rr * pr.naph; pr.ovh = pr.naph + pr.gas + pr.refl;
    st.uf.cdu = q; st.uf.vdu = q * y.resid / D.y.resid; st.uf.ht = st.uf.am = q * y.dies / D.y.dies;
    const R = st.rate; R.clear();
    R.set(P.feed, feed); R.set(P.hot, feed); R.set(P.ovh, pr.ovh); R.set(P.gas, pr.gas); R.set(P.ngl, pr.gas); R.set(P.refl, pr.refl); R.set(P.naph, pr.naph);
    R.set(P.kero, pr.kero); R.set(P.dies, pr.dies); R.set(P.resid, pr.resid); R.set(P.toVdu, pr.resid);
    // heat duties (kW) and fuel gas (kg/h)
    const d = st.duty, run = F1.pass && E1.pass;
    d.E1001 = feed * CP.crude * (st.tpre - TAMB) / 3600;
    d.F1001 = F1.pass ? feed * CP.crude * (Ft - st.tpre) / 3600 : 0;
    d.fuel = d.F1001 * 3600 / (EFF * LHV);
    d.E1003 = E['E-1003'].pass ? pr.ovh * (LATENT + CP.gas * (TTOP - (E['E-1003'].cur.t ?? 50))) / 3600 : 0;
    d.cw = d.E1003 * 3600 / (CP.cw * CW_DT);
    if (P.fuel) R.set(P.fuel, d.fuel);
    // naphtha end point (illustrative): hotter feed -> heavier tail, more reflux -> sharper cut
    st.ep = 165 + .3 * dT + 60 * (D.rr0 - st.rr);
    // cavitation: P-1002 NPSH margin negative for 10 s
    const pm = pump('P-1002'); st.cavNow = !!(pm && E['P-1002'].pass && pm.npshm < 0);
    st.cav = st.cavNow ? st.cav + dt : 0; st.cavOn = st.cav >= 10;
  }
  /* mass flow (kg/h) of a pipe while it runs; same rule as before for everything that has no explicit model */
  function rate(p) {
    if (!on) return p.f * ((!AUX[p.m] && !(p.a && p.b && p.a.u === 'sto' && p.b.u === 'sto')) ? QF : 1);
    const r = st.rate.get(p); if (r !== undefined) return r;
    if (AUX[p.m] || (p.a && p.b && p.a.u === 'sto' && p.b.u === 'sto')) return p.f;
    return p.f * (st.uf[(p.a || p.b).u] ?? QF);
  }
  /* material balance (kg/h): equipment and plant level; 'closure' = out / in */
  function balance() {
    const r = x => rate(x) || 0, pr = st.prod, c = (i, o) => i > 0 ? o / i : 1;
    const row = (name, i, o) => ({ name, in: i, out: o, diff: o - i, closure: c(i, o) });
    const prods = r(P.naph) + r(P.kero) + r(find('P-2002', 'TK-6012')) + r(find('P-1006', 'TK-6015')) + r(find('E-1011', 'TK-6013')) + r(P.ngl);
    const side = r(find('P-1011', 'Slop Tank')) + r(find('V-2002', 'T-3001'));
    return [
      row('T-1001', r(P.hot) + r(P.refl), r(P.ovh) + r(P.kero) + r(P.dies) + r(P.resid)),
      row('V-1001', r(P.ovh), r(P.gas) + r(P.naph) + r(P.refl)),
      row('E-1001 (hot side)', r(P.resid), r(P.toVdu)),
      row('CDU (feed → products)', r(P.feed), pr.naph + pr.kero + pr.dies + pr.resid + pr.gas),
      row('Plant (crude → products + side streams)', r(P.feed), prods + side)
    ];
  }
  function reset() { st.tf = D.Tfoz0; st.foul = {}; st.rr = D.rr0; st.cav = 0; st.cavOn = false; st.cavNow = false; E1.dT = 0; step(0); }
  const setFoul = (tag, v) => { if (tag === 'E-1001') st.foul[tag] = clamp(v, 0, .8); };
  const alarmsHook = A => { if (alarmsOn && st.cavOn) A('P-1002CV', 'P-1002', 'Pump cavitation — NPSH low'); };
  step(0);
  return { D, st, CP, step, rate, balance, pump, reset, tpre, setFoul, alarms: alarmsHook, PUMPS, find, P,
    get fireReq() { return fireReq(); }, get on() { return on; }, set on(v) { on = !!v; }, get alarmsOn() { return alarmsOn; }, set alarmsOn(v) { alarmsOn = !!v; } };
})();
