/* VARNHOLT — Stage 5: historian (no DOM).
 * Samples every process value once per simulated second into ring buffers (2 hours), plus controller PV/SP/OP.
 * Provides series for the trend viewer, CSV export and operating-point snapshots with a diff. */
const HIST = (() => {
  const CAP = 7200;                       // samples kept per channel (1 Hz -> 2 h)
  const CH = {}, TT = new Float32Array(CAP);
  let n = 0, acc = 0, simT = 0;
  const snaps = [];
  const KIND = { T: ['Temperature', 'درجة الحرارة'], P: ['Pressure', 'الضغط'], L: ['Level', 'المستوى'], PV: ['PV', 'المتغير المقاس'], SP: ['SP', 'نقطة الضبط'], OP: ['OP', 'خرج المتحكم'], F: ['Flow', 'التدفق'], Q: ['Duty', 'القدرة الحرارية'], FUEL: ['Fuel gas', 'غاز الوقود'], Y: ['Yield', 'المردود'], EP: ['End point', 'نقطة النهاية'] };

  function reg(name, o) { CH[name] = Object.assign({ name, buf: new Float32Array(CAP).fill(NaN) }, o); }
  function init() {
    Object.values(E).forEach(e => {
      if (e.t) reg(e.tag + '.T', { tag: e.tag, kind: 'T', unit: '°C', dec: 0, get: () => e.cur.t });
      if (e.p) reg(e.tag + '.P', { tag: e.tag, kind: 'P', unit: 'bar', dec: 2, get: () => e.cur.p });
      if (e.l !== undefined) reg(e.tag + '.L', { tag: e.tag, kind: 'L', unit: '%', dec: 0, get: () => e.lv });
    });
    LOOPS.forEach(L => {
      reg(L.id + '.PV', { tag: L.fin, kind: 'PV', unit: L.eu, dec: L.dec, get: () => L.pv, loop: L.id });
      reg(L.id + '.SP', { tag: L.fin, kind: 'SP', unit: L.eu, dec: L.dec, get: () => L.sp, loop: L.id });
      reg(L.id + '.OP', { tag: L.fin, kind: 'OP', unit: '%', dec: 1, get: () => L.op, loop: L.id });
    });
    if (typeof THERMO !== 'undefined') {
      const d = THERMO.st.duty;
      reg('F-1001.Q', { tag: 'F-1001', kind: 'Q', unit: 'kW', dec: 0, get: () => d.F1001 }); reg('E-1001.Q', { tag: 'E-1001', kind: 'Q', unit: 'kW', dec: 0, get: () => d.E1001 }); reg('E-1003.Q', { tag: 'E-1003', kind: 'Q', unit: 'kW', dec: 0, get: () => d.E1003 });
      reg('F-1001.FUEL', { tag: 'F-1001', kind: 'FUEL', unit: 'kg/h', dec: 0, get: () => d.fuel });
      [['naph', 'naphtha'], ['kero', 'kerosene'], ['dies', 'diesel'], ['resid', 'residue']].forEach(([k, s]) => reg('CDU.Y.' + k, { tag: 'T-1001', kind: 'Y', sub: s, unit: '%', dec: 1, get: () => THERMO.st.y[k] * 100 }));
      reg('T-1001.EP', { tag: 'T-1001', kind: 'EP', unit: '°C', dec: 0, get: () => THERMO.st.ep });
    }
    reg('CRUDE.F', { tag: 'P-1001', kind: 'F', unit: 't/h', dec: 1, get: () => 50 * QF });
  }
  function sample(dt) {
    acc += dt; simT += dt;
    while (acc >= 1) {
      acc -= 1; const i = n % CAP; TT[i] = simT - acc;
      for (const k in CH) { const v = CH[k].get(); CH[k].buf[i] = v === undefined || v === null ? NaN : v; }
      n++;
    }
  }
  const count = () => Math.min(n, CAP);
  /* last `secs` seconds of a channel -> {t:[], v:[]} (t = simulated seconds) */
  function series(name, secs) {
    const c = CH[name]; if (!c) return { t: [], v: [] };
    const m = Math.min(count(), Math.max(2, Math.floor(secs))), t = [], v = [];
    for (let k = n - m; k < n; k++) { const i = ((k % CAP) + CAP) % CAP; t.push(TT[i]); v.push(c.buf[i]); }
    return { t, v };
  }
  const last = name => { const c = CH[name]; return c && n ? c.buf[(n - 1) % CAP] : NaN; };
  const channels = () => Object.values(CH);
  const label = (c, ar) => c.tag + ' · ' + (c.loop ? c.loop + ' ' : '') + (c.sub ? c.sub + ' ' : '') + KIND[c.kind][ar ? 1 : 0];

  /* CSV of the chosen channels for the last `secs` seconds (UTF-8 BOM so Excel opens Arabic correctly) */
  function csv(names, secs) {
    names = names && names.length ? names : Object.keys(CH);
    const s = names.map(k => series(k, secs)), rows = s.length ? s[0].t.length : 0, out = ['sim_s,' + names.join(',')];
    for (let r = 0; r < rows; r++) out.push([s[0].t[r].toFixed(0)].concat(s.map(x => Number.isNaN(x.v[r]) ? '' : (+x.v[r].toFixed(3)))).join(','));
    return '\ufeff' + out.join('\r\n');
  }

  /* operating-point snapshots */
  function snapshot(label) {
    const st = { run: [], off: [], trip: [] };
    Object.values(E).forEach(o => (st[!o.on ? 'off' : (o.pass || o.psv) ? 'run' : 'trip']).push(o.tag));
    const vals = {}; for (const k in CH) { const v = CH[k].get(); if (v !== undefined && v !== null && !Number.isNaN(v)) vals[k] = v; }
    const s = {
      id: snaps.length ? snaps[snaps.length - 1].id + 1 : 1, label: label || 'Snapshot', sim: simT, clock: new Date().toLocaleTimeString('en-GB'), vals, qf: QF, ...st,
      alarms: ALM.list().map(a => ({ key: a.key, tag: a.tag, pri: a.pri, st: ALM.state(a), msg: a.msg })),
      loops: Object.fromEntries(LOOPS.map(L => [L.id, { pv: L.pv, sp: L.sp, op: L.op, mode: L.mode }]))
    };
    snaps.push(s); if (snaps.length > 30) snaps.shift(); return s;
  }
  /* what changed between two snapshots: values (sorted by relative change), equipment states, alarms */
  function diff(a, b) {
    const rows = [];
    for (const k in b.vals) if (k in a.vals) {
      const x = a.vals[k], y = b.vals[k], d = y - x, base = Math.max(Math.abs(x), Math.abs(y), 1e-6);
      if (Math.abs(d) / base > 0.02 && Math.abs(d) > 1e-6) rows.push({ ch: k, a: x, b: y, d, rel: d / base, unit: CH[k] ? CH[k].unit : '' });
    }
    rows.sort((p, q) => Math.abs(q.rel) - Math.abs(p.rel));
    const stOf = s => { const m = {}; ['run', 'off', 'trip'].forEach(k => s[k].forEach(t => m[t] = k)); return m; }, sa = stOf(a), sb = stOf(b);
    const states = Object.keys(sb).filter(t => sa[t] !== sb[t]).map(t => ({ tag: t, from: sa[t], to: sb[t] }));
    const ka = new Set(a.alarms.map(x => x.key)), kb = new Set(b.alarms.map(x => x.key));
    return { rows, states, newAlarms: b.alarms.filter(x => !ka.has(x.key)), goneAlarms: a.alarms.filter(x => !kb.has(x.key)), dt: b.sim - a.sim };
  }
  const del = id => { const i = snaps.findIndex(s => s.id === id); if (i >= 0) snaps.splice(i, 1); };
  /* persistence: full = ring buffers included (IndexedDB); not full = snapshots only (portable backup file) */
  function exportState(full) { const o = { n, simT, acc, snaps: JSON.parse(JSON.stringify(snaps)) }; if (full) { o.TT = TT.slice(); o.ch = {}; for (const k in CH) o.ch[k] = CH[k].buf.slice(); } return o; }
  function importState(o) {
    if (!o) return; if (o.snaps) { snaps.length = 0; o.snaps.forEach(s => snaps.push(s)); }
    if (o.TT && o.TT.length === CAP) { TT.set(o.TT); for (const k in o.ch || {}) if (CH[k] && o.ch[k].length === CAP) CH[k].buf.set(o.ch[k]); n = o.n; acc = o.acc || 0; simT = o.simT; }
  }
  function reset() { n = 0; acc = 0; simT = 0; for (const k in CH) CH[k].buf.fill(NaN); snaps.length = 0; }
  init();
  return { CH, CAP, sample, series, last, channels, label, csv, snapshot, diff, del, snaps, reset, exportState, importState, count, get simT() { return simT; }, get n() { return n; }, KIND };
})();
