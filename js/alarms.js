/* VARNHOLT — Stage 3: alarm management (ISA-18.2 / EEMUA 191 style). No DOM here.
 * The solver (engine.js) keeps raising/clearing raw alarm conditions in `alarms`.  ALM mirrors them and adds
 * priority, shelving, an event journal (alarms + operator actions) and performance KPIs.
 * Time base: simulated seconds (ALM.step(dt) is called from the main loop). */
const ALM = (() => {
  const S = {};            // key -> {key,tag,msg,pri,n,t0,rtn,act,ack}
  const shelf = {};        // key -> {until, by}
  const J = [];            // journal: {sim,clock,type,key,tag,pri,msg}
  const acts = [];         // sim time of every ACTIVE event (for KPIs)
  const byKey = {};        // key -> [sim times of activations]
  let simT = 0, peak = 0, onNew = null;
  const clock = () => new Date().toLocaleTimeString('en-GB');
  const MAX = 3000;

  /* priority rules (1 critical, 2 major, 3 minor) */
  function priOf(k, a) {
    if (k.startsWith('SIS-')) return 1;                                          // a latched SIS trip is always critical
    const o = E[a.tag] || {}, s = k.slice(-2), num = parseFloat((a.msg.match(/[\d.]+/) || [0])[0]);
    if (s === 'TR' || s === 'LF') return 1;                                   // burner trip, PSV lifting to flare
    if (s === 'PH') return o.p && num >= 1.3 * o.p[1] ? 1 : 2;                // pressure high (critical when > 130 % of limit)
    if (s === 'TH') return o.t && num >= 1.15 * o.t[1] ? 1 : 2;               // temperature high (critical when > 115 % of limit)
    if (s === 'LH' || s === 'CV') return 2;                                     // level high-high, pump cavitation
    return 3;                                                                 // LL and anything else
  }
  function ev(type, s, msg) {
    J.push({ sim: simT, clock: clock(), type, key: s ? s.key : '', tag: s ? s.tag : '', pri: s ? s.pri : '', msg: msg || (s ? s.msg : '') });
    if (J.length > MAX) J.shift();
  }
  const isShelved = k => !!shelf[k];

  function step(dt) {
    simT += dt;
    for (const k in alarms) {
      const a = alarms[k]; let s = S[k];
      const p = priOf(k, a);
      if (!s) {
        s = S[k] = { key: k, tag: a.tag, pri: p, n: 0, t0: simT, clock: clock(), rtn: false };
        s.n++; activate(s, a);
      } else if (a.act && s.rtn) { s.rtn = false; s.n++; s.t0 = simT; s.clock = clock(); s.pri = p; activate(s, a); }
      else if (p < s.pri) { s.pri = p; ev('ESCALATED', s, a.msg); }
      s.msg = a.msg; s.act = a.act; s.ack = a.ack;
      if (!a.act && !s.rtn) { s.rtn = true; ev('RTN', s, a.msg); }
    }
    for (const k in S) if (!(k in alarms)) { ev('CLEARED', S[k]); delete S[k]; delete shelf[k]; }
    for (const k in shelf) if (shelf[k].until <= simT) { delete shelf[k]; if (alarms[k]) { alarms[k].ack = false; ev('UNSHELVE', S[k], 'shelving time elapsed'); if (onNew) onNew(S[k]); } }
  }
  function activate(s, a) {
    acts.push(simT); (byKey[s.key] = byKey[s.key] || []).push(simT);
    ev('ACTIVE', s, a.msg);
    const w = acts.filter(t => simT - t <= 600).length; if (w > peak) peak = w;
    if (onNew && !isShelved(s.key)) onNew(s);
  }
  function ack(k) { const a = alarms[k]; if (a && !a.ack) { a.ack = true; if (S[k]) S[k].ack = true; ev('ACK', S[k]); } }
  function ackAll(maxPri) { Object.keys(alarms).forEach(k => { if (!isShelved(k) && (!maxPri || (S[k] && S[k].pri <= maxPri))) ack(k); }); }
  function shelve(k, minutes) { if (!alarms[k] || !S[k]) return; shelf[k] = { until: simT + minutes * 60 }; ev('SHELVE', S[k], 'shelved for ' + minutes + ' min'); }
  function unshelve(k) { if (shelf[k]) { delete shelf[k]; if (alarms[k]) { alarms[k].ack = false; if (S[k]) S[k].ack = false; } ev('UNSHELVE', S[k], 'by operator'); } }
  function evt(type, tag, msg) { J.push({ sim: simT, clock: clock(), type, key: '', tag: tag || '', pri: '', msg }); if (J.length > MAX) J.shift(); }
  function op(msg, tag) { J.push({ sim: simT, clock: clock(), type: 'OPERATOR', key: '', tag: tag || '', pri: '', msg }); if (J.length > MAX) J.shift(); }

  /* views */
  const list = () => Object.values(S).filter(s => !isShelved(s.key)).sort((a, b) => (a.pri - b.pri) || (b.t0 - a.t0));
  const shelved = () => Object.values(S).filter(s => isShelved(s.key)).sort((a, b) => shelf[a.key].until - shelf[b.key].until);
  const state = s => s.rtn ? (s.ack ? 'RTN-ACK' : 'RTN-UNACK') : (s.ack ? 'ACKED' : 'UNACK');
  const counts = () => { const c = { 1: 0, 2: 0, 3: 0, unack: 0, active: 0, shelved: Object.keys(shelf).filter(k => S[k]).length };
    list().forEach(s => { if (!s.rtn) { c[s.pri]++; c.active++; } if (!s.ack) c.unack++; }); return c; };
  const remaining = k => shelf[k] ? Math.max(0, shelf[k].until - simT) : 0;

  /* KPIs: counts over the last 10 simulated minutes, EEMUA 191 rate classes, ISA-18.2 flood, chattering */
  function kpi() {
    const w = acts.filter(t => simT - t <= 600).length, span = Math.max(simT, 600), perHour = acts.length / (span / 3600);
    const top = Object.entries(byKey).map(([k, v]) => ({ key: k, tag: (S[k] && S[k].tag) || k, n: v.length })).sort((a, b) => b.n - a.n).slice(0, 5);
    const chatter = Object.entries(byKey).filter(([k, v]) => v.filter(t => simT - t <= 600).length >= 3).map(([k]) => k);
    const stale = Object.values(S).filter(s => !s.rtn && simT - s.t0 > 1800).length;
    const cls = perHour <= 6 ? 'ok' : perHour <= 12 ? 'warn' : 'bad';
    return { last10: w, peak10: peak, perHour, total: acts.length, flood: w > 10, cls, top, chatter, stale, standing: Object.values(S).filter(s => !s.rtn).length, simT };
  }

  /* export */
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const fmtSim = t => { const m = Math.floor(t / 60), s = Math.floor(t % 60); return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
  function csv() { return '\ufeff' + ['clock,sim_mm_ss,event,tag,priority,key,message'].concat(J.map(j => [j.clock, fmtSim(j.sim), j.type, j.tag, j.pri, j.key, j.msg].map(esc).join(','))).join('\r\n'); }
  const json = () => JSON.stringify({ exported: new Date().toISOString(), sim_seconds: simT, kpi: kpi(), journal: J }, null, 1);
  /* persistence: the journal and the KPI counters survive a reload; live alarm states do not (the plant restarts from design) */
  function exportState() { return { simT, peak, J: J.slice(), acts: acts.slice(), byKey: JSON.parse(JSON.stringify(byKey)) }; }
  function importState(o) { if (!o) return; simT = o.simT || 0; peak = o.peak || 0; J.length = 0; (o.J || []).forEach(j => J.push(j)); acts.length = 0; (o.acts || []).forEach(t => acts.push(t)); for (const k in byKey) delete byKey[k]; Object.assign(byKey, o.byKey || {}); }
  function reset() { for (const k in S) delete S[k]; for (const k in shelf) delete shelf[k]; J.length = 0; acts.length = 0; for (const k in byKey) delete byKey[k]; simT = 0; peak = 0; }

  return { S, J, step, ack, ackAll, shelve, unshelve, op, evt, list, shelved, state, counts, remaining, kpi, csv, json, reset, exportState, importState, isShelved, fmtSim, priOf,
    set onNew(f) { onNew = f; }, get simT() { return simT; } };
})();
