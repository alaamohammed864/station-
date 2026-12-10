/* VARNHOLT — Stage 2: PID controllers + simple process-response models (educational, not rigorous).
 * Four loops on the CDU: FIC-1101 (crude charge, FV-1001), TIC-1102 (furnace outlet, F-1001 firing),
 * LIC-1103 (receiver level, P-1002 speed), PIC-1104 (receiver pressure, K-1001 speed).
 * Design values (OP0) give factors of exactly 1, so with untouched controllers the plant behaves as before.
 * Hooks into the solver (engine.js): o.qin / o.qout (level), o.dT (temperature), o.dP (pressure). */
class PID {
  constructor(c) {
    Object.assign(this, { kp: 1, ti: 30, span: 100, sp: 0, op: 50, mode: 'AUTO', dir: 1, min: 0, max: 100, pv: 0, I: 0, spT: null, ramp: 1, dec: 1 }, c);
    this.init = { sp: this.sp, op: this.op, kp: this.kp, ti: this.ti, mode: 'AUTO' };
    this.I = this.op;
  }
  setSP(v, ramp) { v = +v; if (!isFinite(v)) return; if (ramp) this.spT = v; else { this.sp = v; this.spT = null; } }
  /* one PI step. dir=+1 direct (PV below SP -> OP up), dir=-1 reverse. hold = process not running: freeze, bumpless. */
  step(pv, dt, hold) {
    /* instructor-injected faults: transmitter frozen / biased (the controller sees the faulty value), output stuck */
    if (this.pvFault) { if (this.pvFault.type === 'freeze') { if (this.pvFault.v === undefined) this.pvFault.v = pv; pv = this.pvFault.v; } else pv += this.pvFault.b; }
    this.pv = pv;
    if (this.spT !== null) { const d = this.spT - this.sp, m = this.ramp * dt; if (Math.abs(d) <= m) { this.sp = this.spT; this.spT = null } else this.sp += Math.sign(d) * m; }
    const e = this.dir * (this.sp - pv) / this.span * 100;       // error in % of span
    if (this.stuck || this.mode === 'MAN' || hold) { this.I = this.op - this.kp * e; return this.op; }   // MAN / hold / stuck: output unchanged, integral tracks OP -> bumpless AUTO
    const inc = this.kp * e * dt / this.ti;
    let u = this.kp * e + this.I + inc;
    if (u > this.max) u = this.max; else if (u < this.min) u = this.min; else this.I += inc;   // anti-windup (conditional integration)
    return this.op = u;
  }
  reset() { Object.assign(this, this.init); this.I = this.op; this.spT = null; this.pvFault = null; this.stuck = false; }
}

const LOOP = {};
const LOOPS = [
  { id: 'FIC-1101', fn: 'FIC', num: '1101', name: ['Crude charge flow', 'تدفق تغذية الخام'], eu: 't/h', span: 100, sp: 50, op: 60, kp: .6, ti: 10, dir: 1, dec: 1, fin: 'FV-1001', meas: 'P-1001', fin_en: 'valve opening %', fin_ar: 'فتحة الصمام %' },
  { id: 'TIC-1102', fn: 'TIC', num: '1102', name: ['Furnace outlet temperature', 'حرارة خروج الفرن'], eu: '°C', span: 200, sp: 360, op: 50, kp: .4, ti: 30, dir: 1, dec: 0, fin: 'F-1001', meas: 'F-1001', fin_en: 'firing rate %', fin_ar: 'معدل الاحتراق %' },
  { id: 'LIC-1103', fn: 'LIC', num: '1103', name: ['Receiver level', 'مستوى وعاء الاستقبال'], eu: '%', span: 100, sp: 50, op: 50, kp: 3, ti: 60, dir: -1, dec: 0, fin: 'P-1002', meas: 'V-1001', fin_en: 'pump speed %', fin_ar: 'سرعة المضخة %' },
  { id: 'PIC-1104', fn: 'PIC', num: '1104', name: ['Receiver pressure', 'ضغط وعاء الاستقبال'], eu: 'bar', span: 4, sp: 1.5, op: 50, kp: 2, ti: 20, dir: -1, dec: 2, fin: 'K-1001', meas: 'V-1001', fin_en: 'compressor speed %', fin_ar: 'سرعة الضاغط %' }
].map(c => (LOOP[c.id] = Object.assign(new PID(c), { id: c.id, fn: c.fn, num: c.num, name: c.name, eu: c.eu, fin: c.fin, meas: c.meas, fin_en: c.fin_en, fin_ar: c.fin_ar })));
/* attach to equipment: label row on the final element, faceplate on final element and measuring equipment */
LOOPS.forEach(L => {
  const fe = E[L.fin], me = E[L.meas];
  (fe.lrows = fe.lrows || []).push(L.id); fe.nr++;
  [fe, me].forEach(o => { o.loops = o.loops || []; if (!o.loops.includes(L.id)) o.loops.push(L.id); });
});

let QF = 1;               // throughput factor of the crude charge (1 = design 50 t/h)
let fvAuto = false;       // FV-1001 was closed by its controller (OP < 1 %)
const flowLag = { pv: 50 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function ctlStep(dt) {
  const fv = E['FV-1001'], p1 = E['P-1001'], F = E['F-1001'], V = E['V-1001'], P2 = E['P-1002'], K = E['K-1001'];
  const fic = LOOP['FIC-1101'], tic = LOOP['TIC-1102'], lic = LOOP['LIC-1103'], pic = LOOP['PIC-1104'];
  // valve fully closed by its own controller output
  if (fic.op < 1 && fv.on && !fvAuto) { fv.on = false; fvAuto = true } else if (fic.op >= 1 && fvAuto) { fv.on = true; fvAuto = false }
  // FIC: flow follows valve opening; design opening 60 % = 50 t/h
  const ok = !!(fv.pass && p1.pass);
  flowLag.pv += ((ok ? 50 * fic.op / 60 : 0) - flowLag.pv) * Math.min(1, dt / 3);
  fic.step(flowLag.pv, dt, !ok);
  QF = clamp(flowLag.pv / 50, 0, 1.5);
  // TIC: outlet temperature depends on firing relative to the heat demand (4 °C per % of firing)
  tic.step(F.cur.t ?? 30, dt, !F.pass);
  F.dT = 4 * (tic.op - (typeof THERMO !== 'undefined' ? THERMO.fireReq : 50 * QF));   // firing needed = f(charge, preheat fouling)
  // LIC: P-1002 speed sets the outflow of V-1001; the inflow follows the charge
  lic.step(V.lv ?? 50, dt, !P2.pass);
  V.qin = QF; V.qout = lic.op / 50;
  // PIC: K-1001 speed pulls the receiver pressure down; throughput pushes it up
  pic.step(V.cur.p ?? 1.5, dt, !K.pass);
  V.dP = K.pass ? .4 * (QF - 1) - .012 * (pic.op - 50) : 0;
}
function ctlReset() {
  LOOPS.forEach(L => L.reset());
  QF = 1; fvAuto = false; flowLag.pv = 50;
  Object.values(E).forEach(o => { delete o.dT; delete o.dP; delete o.qin; delete o.qout });
}
