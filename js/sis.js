/* VARNHOLT — Stage 7: safety instrumented system (SIS) cause & effect matrix. No DOM.
 * Automatic trips are LATCHED: the effect stays until the cause has cleared and the operator resets it.
 * Educational model — trip set-points are conventions of this training plant, not a real SIL design.
 * Hooks: SIS.step(dt) from the main loop, SIS.alarms(A) from the solver's alarm pass (engine.js). */
const SIS = (() => {
  const lim = (tag, k) => () => E[tag].t[1] * k;
  /* causes: auto ones have a test() and a delay (s) that must be exceeded continuously; manual ones are push buttons */
  const CAUSES = [
    { id: 'PAHH-1101', tag: 'V-1001', lvl: 2, delay: 2, en: 'V-1001 pressure very high (> 2.6 bar)', ar: 'ضغط V-1001 مرتفع جداً (> 2.6 bar)', test: () => E['V-1001'].cur.p > 2.6 },
    { id: 'TAHH-1102', tag: 'F-1001', lvl: 2, delay: 2, en: 'F-1001 outlet temperature very high (> 420 °C)', ar: 'حرارة خروج F-1001 مرتفعة جداً (> 420 °C)', test: () => E['F-1001'].cur.t > 420 },
    { id: 'LAHH-1103', tag: 'V-1001', lvl: 2, delay: 3, en: 'V-1001 level very high (> 97 %)', ar: 'مستوى V-1001 مرتفع جداً (> 97 %)', test: () => E['V-1001'].lv > 97 },
    { id: 'LALL-1104', tag: 'V-1001', lvl: 3, delay: 3, en: 'V-1001 level very low (< 3 %)', ar: 'مستوى V-1001 منخفض جداً (< 3 %)', test: () => E['V-1001'].lv < 3 },
    { id: 'TAHH-1105', tag: 'F-1002', lvl: 2, delay: 2, en: 'F-1002 outlet temperature very high (> 105 % of limit)', ar: 'حرارة خروج F-1002 مرتفعة جداً (> 105 % من الحد)', test: () => E['F-1002'].cur.t > lim('F-1002', 1.05)() },
    { id: 'TAHH-2106', tag: 'F-2001', lvl: 2, delay: 2, en: 'F-2001 outlet temperature very high (> 105 % of limit)', ar: 'حرارة خروج F-2001 مرتفعة جداً (> 105 % من الحد)', test: () => E['F-2001'].cur.t > lim('F-2001', 1.05)() },
    { id: 'PAHH-2107', tag: 'V-2001', lvl: 2, delay: 2, en: 'V-2001 pressure very high (> 130 % of limit)', ar: 'ضغط V-2001 مرتفع جداً (> 130 % من الحد)', test: () => E['V-2001'].cur.p > E['V-2001'].p[1] * 1.3 },
    { id: 'ESD-1', tag: 'P-1001', lvl: 1, manual: true, en: 'ESD level 1 — crude & vacuum units shutdown (push button)', ar: 'ESD المستوى 1 — إيقاف وحدتي التقطير (زر)' },
    { id: 'ESD-0', tag: 'P-1001', lvl: 0, manual: true, en: 'ESD level 0 — plant shutdown (push button)', ar: 'ESD المستوى 0 — إيقاف المحطة (زر)' }
  ];
  /* effects: equipment that is tripped when the cause fires (the matrix) */
  const EFFECTS = ['F-1001', 'F-1002', 'F-2001', 'P-1001', 'P-1002', 'P-2001', 'K-1001', 'K-2001'];
  const MATRIX = {
    'PAHH-1101': ['F-1001', 'P-1001'], 'TAHH-1102': ['F-1001'], 'LAHH-1103': ['K-1001'], 'LALL-1104': ['P-1002'],
    'TAHH-1105': ['F-1002'], 'TAHH-2106': ['F-2001', 'K-2001'], 'PAHH-2107': ['F-2001', 'K-2001', 'P-2001'],
    'ESD-1': ['F-1001', 'F-1002', 'P-1001', 'P-1002', 'K-1001'],
    'ESD-0': ['F-1001', 'F-1002', 'F-2001', 'P-1001', 'P-1002', 'P-2001', 'K-1001', 'K-2001']
  };
  const st = {};            // id -> {latched, since, timer, bypass}
  CAUSES.forEach(c => st[c.id] = { latched: false, timer: 0, bypass: false });
  let on = true;

  function trip(c, why) {
    const s = st[c.id]; if (s.latched) return; s.latched = true; s.since = ALM.simT;
    (MATRIX[c.id] || []).forEach(t => { const o = E[t]; if (o) { o.on = false; o.sis = c.id; } });
    ALM.evt('SIS', c.tag, 'SIS TRIP ' + c.id + (why ? ' (' + why + ')' : '') + ' → ' + (MATRIX[c.id] || []).join(', '));
  }
  function step(dt) {
    if (!on) return;
    for (const c of CAUSES) {
      const s = st[c.id]; if (c.manual || s.latched || s.bypass) { s.timer = 0; continue; }
      if (c.test()) { s.timer += dt; if (s.timer >= c.delay) trip(c, 'auto'); } else s.timer = 0;
    }
  }
  const cause = id => CAUSES.find(c => c.id === id);
  const active = c => c.manual ? st[c.id].latched : (st[c.id].timer > 0 || c.test());
  /* reset a latched trip: allowed only when the cause has cleared (manual buttons: always) */
  function reset(id) {
    const c = cause(id), s = st[id]; if (!c || !s.latched) return false;
    if (!c.manual && c.test()) return false;
    s.latched = false; s.timer = 0; Object.values(E).forEach(o => { if (o.sis === id) delete o.sis; });
    ALM.evt('SIS', c.tag, 'SIS RESET ' + id); return true;
  }
  function press(id) { const c = cause(id); if (c && c.manual) trip(c, 'push button'); }
  function setBypass(id, v) { const s = st[id]; if (!s || cause(id).manual) return; s.bypass = !!v; if (v) { s.timer = 0 } ALM.evt('SIS', cause(id).tag, 'SIS ' + (v ? 'BYPASS ON ' : 'BYPASS OFF ') + id); }
  /* equipment that must not be restarted while the cause that tripped it is still latched */
  const guard = tag => { const o = E[tag]; return o && o.sis && st[o.sis] && st[o.sis].latched ? o.sis : null; };
  const latched = id => !!(st[id] && st[id].latched);
  const anyLatched = () => CAUSES.some(c => st[c.id].latched);
  /* solver hook: a latched trip is an (always priority-1) alarm until it is reset */
  function alarmsHook(A) { CAUSES.forEach(c => { if (st[c.id].latched) A('SIS-' + c.id, c.tag, 'SIS TRIP ' + c.id + ' — reset required'); }); }
  function hardReset() { CAUSES.forEach(c => { st[c.id].latched = false; st[c.id].timer = 0; st[c.id].bypass = false; }); Object.values(E).forEach(o => { delete o.sis; }); on = true; }
  return { CAUSES, EFFECTS, MATRIX, st, step, trip, reset, press, setBypass, guard, latched, anyLatched, active, cause, alarms: alarmsHook, reset_all: hardReset,
    get on() { return on; }, set on(v) { on = !!v; ALM.evt('SIS', '', 'SIS ' + (on ? 'ENABLED' : 'DISABLED')); } };
})();
