/* VARNHOLT — Stage 7: training mode (no DOM).
 * SIMCTL  – instructor simulation control (freeze, speed x1..x10).
 * FAULTS  – instructor fault injection (equipment trip, output stuck, transmitter frozen / biased).
 * TRN     – scenarios with timed initiating events, weighted objectives and a score.
 * The objectives encode an educational operating convention for this training plant; they are data (SCENARIOS) and can be edited. */
const SIMCTL = { paused: false, speed: 1 };

const FAULTS = (() => {
  const list = [];   // {id, type, target, label}
  let n = 0;
  const TYPES = {
    trip:   { en: 'Equipment trip (stop)', ar: 'فصل معدة (إيقاف)', targets: () => Object.keys(E) },
    foul:   { en: 'Preheat exchanger fouling (E-1001, 30 %)', ar: 'ترسّب مبادل التسخين E-1001 (30 %)', targets: () => ['E-1001'] },
    stuck:  { en: 'Controller output stuck', ar: 'انحشار خرج المتحكم', targets: () => LOOPS.map(l => l.id) },
    freeze: { en: 'Transmitter frozen', ar: 'تجمّد المرسِل', targets: () => LOOPS.map(l => l.id) },
    bias:   { en: 'Transmitter bias (+15 % of span)', ar: 'انحراف المرسِل (+15 % من المدى)', targets: () => LOOPS.map(l => l.id) }
  };
  function inject(type, target, quiet) {
    if (!TYPES[type] || list.some(f => f.type === type && f.target === target)) return null;
    if (type === 'trip') { if (!E[target]) return null; E[target].on = false; }
    else if (type === 'foul') { if (target !== 'E-1001') return null; THERMO.setFoul(target, .3); }
    else { const L = LOOP[target]; if (!L) return null; if (type === 'stuck') L.stuck = true; else L.pvFault = type === 'freeze' ? { type: 'freeze' } : { type: 'bias', b: .15 * L.span }; }
    const f = { id: ++n, type, target }; list.push(f);
    if (!quiet) ALM.evt('FAULT', target, 'FAULT INJECTED: ' + TYPES[type].en + ' — ' + target);
    return f;
  }
  function clear(id, quiet) {
    const i = list.findIndex(f => f.id === id); if (i < 0) return;
    const f = list[i]; list.splice(i, 1);
    if (f.type === 'trip') { if (!SIS.guard(f.target)) E[f.target].on = true; }
    else if (f.type === 'foul') { THERMO.setFoul(f.target, 0); }
    else { const L = LOOP[f.target]; if (f.type === 'stuck') L.stuck = false; else L.pvFault = null; }
    if (!quiet) ALM.evt('FAULT', f.target, 'FAULT CLEARED: ' + TYPES[f.type].en + ' — ' + f.target);
  }
  const clearAll = quiet => list.slice().forEach(f => clear(f.id, quiet));
  return { list, TYPES, inject, clear, clearAll };
})();

const TRN = (() => {
  let S = null;                       // current session
  const history = [];                 // finished sessions (this page load)
  /* helpers used by objective tests (all relative to the session start) */
  const L = id => LOOP[id], lim = () => S ? S.t : 0;
  const acked = () => ALM.J.some(j => j.type === 'ACK' && j.sim >= S.sim0);
  const ever = key => () => !!(alarms[key] && alarms[key].act);
  const opSince = re => ALM.J.some(j => j.type === 'OPERATOR' && j.sim >= S.sim0 && re.test(j.msg));

  /* kind 'do' = must be achieved before `by` seconds (full weight) or before 1.5x`by` (half weight);
     kind 'keep' = full weight unless `fail()` becomes true at any time. */
  const SCENARIOS = [
    { id: 't1', level: 1, limit: 720,
      en: 'Crude charge pump trip', ar: 'فصل مضخة تغذية الخام',
      d_en: 'P-1001 trips. Protect the heater, restart the pump and bring the unit back to design charge.', d_ar: 'تفصل المضخة P-1001. احمِ الفرن، أعد تشغيل المضخة وأعد الوحدة إلى معدل التغذية التصميمي.',
      timeline: [{ at: 5, fn: () => FAULTS.inject('trip', 'P-1001', true), note: 'P-1001 trips' }],
      obj: [
        { id: 'ack', kind: 'do', by: 30, w: 15, en: 'Acknowledge the alarms within 30 s', ar: 'أقِرّ الإنذارات خلال 30 ث', test: () => acked(), hint_en: 'Use "Ack all" in the alarm bar.', hint_ar: 'استخدم «إقرار الكل» في شريط الإنذارات.' },
        { id: 'fire', kind: 'do', by: 90, w: 20, en: 'Protect the heater: TIC-1102 in MAN with firing ≤ 20 % (or stop F-1001) within 90 s', ar: 'احمِ الفرن: TIC-1102 يدوي مع احتراق ≤ 20 % (أو أوقف F-1001) خلال 90 ث', test: () => (L('TIC-1102').mode === 'MAN' && L('TIC-1102').op <= 20) || !E['F-1001'].on, hint_en: 'CDU sheet → select F-1001 → TIC-1102 → MAN, OP 15.', hint_ar: 'شيت CDU ← اختر F-1001 ← TIC-1102 ← MAN ثم OP = 15.' },
        { id: 'pump', kind: 'do', by: 240, w: 20, en: 'Restart P-1001 within 4 min', ar: 'أعد تشغيل P-1001 خلال 4 دقائق', test: () => E['P-1001'].on, hint_en: 'Select P-1001 and press Start.', hint_ar: 'اختر P-1001 واضغط تشغيل.' },
        { id: 'flow', kind: 'do', by: 480, w: 25, en: 'Charge back to ≥ 45 t/h with FIC-1101 in AUTO within 8 min', ar: 'عودة التغذية ≥ 45 t/h مع FIC-1101 تلقائي خلال 8 دقائق', test: () => QF > .9 && E['P-1001'].pass && L('FIC-1101').mode === 'AUTO', hint_en: 'Clear the pump fault, check FIC-1101 is AUTO with SP 50.', hint_ar: 'تأكد أن FIC-1101 تلقائي وSP = 50.' },
        { id: 'heater', kind: 'do', by: 600, w: 10, en: 'Heater back in service with TIC-1102 in AUTO within 10 min', ar: 'الفرن عاد للخدمة مع TIC-1102 تلقائي خلال 10 دقائق', test: () => E['F-1001'].pass && L('TIC-1102').mode === 'AUTO', hint_en: 'Return TIC-1102 to AUTO once feed is back.', hint_ar: 'أعد TIC-1102 إلى AUTO بعد عودة التغذية.' },
        { id: 'psv', kind: 'keep', w: 10, en: 'PSV-1001 must not lift', ar: 'يجب ألا يفتح PSV-1001', fail: ever('PSV-1001LF') }
      ] },
    { id: 't2', level: 2, limit: 900,
      en: 'Cooling-water loss', ar: 'فقدان ماء التبريد',
      d_en: 'The cooling-water pump P-5002 trips. Reduce the load, restore cooling and re-establish the charge.', d_ar: 'تفصل مضخة ماء التبريد P-5002. خفّض الحمل، أعد التبريد ثم أعد التغذية.',
      timeline: [{ at: 5, fn: () => FAULTS.inject('trip', 'P-5002', true), note: 'P-5002 trips' }],
      obj: [
        { id: 'ack', kind: 'do', by: 30, w: 15, en: 'Acknowledge the alarms within 30 s', ar: 'أقِرّ الإنذارات خلال 30 ث', test: () => acked(), hint_en: 'Use "Ack all".', hint_ar: 'استخدم «إقرار الكل».' },
        { id: 'cut', kind: 'do', by: 120, w: 25, en: 'Cut the charge to ≤ 35 t/h within 2 min (FIC-1101 SP or MAN)', ar: 'خفّض التغذية إلى ≤ 35 t/h خلال دقيقتين (SP أو يدوي)', test: () => (L('FIC-1101').mode === 'AUTO' && L('FIC-1101').sp <= 35) || (L('FIC-1101').mode === 'MAN' && L('FIC-1101').op <= 42), hint_en: 'FIC-1101: set SP to 30 (AUTO) or MAN with OP ≈ 36.', hint_ar: 'FIC-1101: SP = 30 (تلقائي) أو يدوي مع OP ≈ 36.' },
        { id: 'cw', kind: 'do', by: 300, w: 25, en: 'Restore cooling water (P-5002) within 5 min', ar: 'أعد ماء التبريد (P-5002) خلال 5 دقائق', test: () => E['P-5002'].on, hint_en: 'Utilities sheet → P-5002 → Start.', hint_ar: 'شيت الخدمات ← P-5002 ← تشغيل.' },
        { id: 'back', kind: 'do', by: 600, w: 25, en: 'Charge back to ≥ 45 t/h with FIC-1101 in AUTO within 10 min', ar: 'عودة التغذية ≥ 45 t/h مع FIC-1101 تلقائي خلال 10 دقائق', test: () => QF > .9 && L('FIC-1101').mode === 'AUTO', hint_en: 'Raise the FIC-1101 SP back to 50 after cooling is restored.', hint_ar: 'ارفع SP للمتحكم FIC-1101 إلى 50 بعد عودة التبريد.' },
        { id: 'psv', kind: 'keep', w: 10, en: 'PSV-1001 must not lift', ar: 'يجب ألا يفتح PSV-1001', fail: ever('PSV-1001LF') }
      ] },
    { id: 't3', level: 3, limit: 900,
      en: 'Blind level transmitter + feed increase', ar: 'مرسِل مستوى معطّل + زيادة التغذية',
      d_en: 'LIC-1103 transmitter freezes while planning raises the charge. Spot the mismatch, take manual control and keep V-1001 under control.', d_ar: 'يتجمّد مرسِل LIC-1103 بينما يرفع التخطيط التغذية. اكتشف التناقض، خذ التحكم اليدوي وحافظ على V-1001.',
      timeline: [{ at: 1, fn: () => FAULTS.inject('freeze', 'LIC-1103', true), note: 'LIC-1103 transmitter freezes' }, { at: 12, fn: () => { L('FIC-1101').setSP(75, false); ALM.evt('INSTR', 'FIC-1101', 'Planning raises the charge to 75 t/h') }, note: 'charge raised to 75 t/h' }],
      obj: [
        { id: 'ack', kind: 'do', by: 180, w: 10, en: 'Acknowledge the level alarm', ar: 'أقِرّ إنذار المستوى', test: () => acked(), hint_en: 'Ack the V-1001 level alarm when it appears.', hint_ar: 'أقِرّ إنذار مستوى V-1001 عند ظهوره.' },
        { id: 'man', kind: 'do', by: 150, w: 30, en: 'Detect the frozen transmitter: LIC-1103 in MAN within 2.5 min', ar: 'اكتشف تجمّد المرسِل: LIC-1103 يدوي خلال 2.5 دقيقة', test: () => L('LIC-1103').mode === 'MAN', hint_en: 'Compare the LI indicator on V-1001 with the LIC-1103 PV — only one of them moves.', hint_ar: 'قارن مؤشر LI على V-1001 مع PV للمتحكم LIC-1103 — أحدهما فقط يتحرك.' },
        { id: 'lvl', kind: 'do', by: 420, w: 25, en: 'Bring V-1001 level back to ≤ 70 % within 7 min', ar: 'أعد مستوى V-1001 إلى ≤ 70 % خلال 7 دقائق', test: () => E['V-1001'].lv <= 70, hint_en: 'Raise the P-1002 speed (LIC-1103 OP > 60) or lower the charge.', hint_ar: 'ارفع سرعة P-1002 (OP > 60) أو خفّض التغذية.' },
        { id: 'sis', kind: 'keep', w: 15, en: 'No SIS trip (level must not reach 97 %)', ar: 'بلا فصل SIS (يجب ألا يبلغ المستوى 97 %)', fail: () => SIS.anyLatched() },
        { id: 'hh', kind: 'keep', w: 20, en: 'Never above 90 % (HIGH-HIGH alarm)', ar: 'ألا يتجاوز 90 % أبداً (إنذار HIGH-HIGH)', fail: ever('V-1001LH') }
      ] },
    { id: 't4', level: 2, limit: 900,
      en: 'Furnace firing runaway — SIS recovery', ar: 'انفلات احتراق الفرن — استعادة بعد فصل SIS',
      d_en: 'The TIC-1102 output fails high. The SIS trips the furnace. Find the cause, reset the trip safely and restart.', d_ar: 'يفشل خرج TIC-1102 عالياً فيفصل نظام السلامة الفرن. حدّد السبب، صفّر الفصل بأمان وأعد التشغيل.',
      timeline: [{ at: 5, fn: () => { const t = L('TIC-1102'); t.mode = 'MAN'; t.op = 100; ALM.evt('INSTR', 'F-1001', 'TIC-1102 output fails to 100 % (MAN)') }, note: 'TIC output fails high' }],
      obj: [
        { id: 'ack', kind: 'do', by: 30, w: 10, en: 'Acknowledge the alarms within 30 s', ar: 'أقِرّ الإنذارات خلال 30 ث', test: () => acked(), hint_en: 'Ack all.', hint_ar: 'إقرار الكل.' },
        { id: 'tic', kind: 'do', by: 60, w: 20, en: 'Put TIC-1102 back in AUTO (or firing ≤ 50 %) within 1 min', ar: 'أعد TIC-1102 إلى AUTO (أو احتراق ≤ 50 %) خلال دقيقة', test: () => L('TIC-1102').mode === 'AUTO' || L('TIC-1102').op <= 50, hint_en: 'Faceplate of F-1001 → TIC-1102 → AUTO.', hint_ar: 'لوحة F-1001 ← TIC-1102 ← AUTO.' },
        { id: 'rst', kind: 'do', by: 240, w: 20, en: 'Reset the SIS trip TAHH-1102 once the temperature has cleared', ar: 'صفّر فصل SIS (TAHH-1102) بعد زوال السبب', test: () => !SIS.latched('TAHH-1102'), hint_en: 'Training → Safety C&E → Reset (enabled when the cause is gone).', hint_ar: 'التدريب ← السبب والأثر ← إعادة ضبط (تُفعَّل بعد زوال السبب).' },
        { id: 'start', kind: 'do', by: 300, w: 15, en: 'Restart F-1001 within 5 min', ar: 'أعد تشغيل F-1001 خلال 5 دقائق', test: () => E['F-1001'].on, hint_en: 'Select F-1001 and press Start (blocked while the trip is latched).', hint_ar: 'اختر F-1001 واضغط تشغيل (محجوب أثناء الفصل المُغلَّق).' },
        { id: 'norm', kind: 'do', by: 600, w: 25, en: 'Furnace outlet at 360 ± 5 °C in AUTO within 10 min', ar: 'خروج الفرن 360 ± 5 °C تلقائياً خلال 10 دقائق', test: () => E['F-1001'].pass && L('TIC-1102').mode === 'AUTO' && Math.abs(E['F-1001'].cur.t - 360) < 5, hint_en: 'Wait for TIC-1102 to settle at SP 360.', hint_ar: 'انتظر استقرار TIC-1102 عند 360.' },
        { id: 'dmg', kind: 'keep', w: 10, en: 'Outlet temperature never above 480 °C', ar: 'ألا تتجاوز حرارة الخروج 480 °C', fail: () => E['F-1001'].cur.t > 480 }
      ] },
    { id: 't5', level: 2, limit: 1000,
      en: 'Loss of fuel gas', ar: 'فقدان غاز الوقود',
      d_en: 'The fuel-gas header FG-001 is lost: all heaters trip. Cut the charge, restore fuel gas and restart in order.', d_ar: 'يُفقد مجمّع غاز الوقود FG-001 فتفصل كل الأفران. اقطع التغذية، أعد الوقود وابدأ بالترتيب.',
      timeline: [{ at: 5, fn: () => FAULTS.inject('trip', 'FG-001', true), note: 'FG-001 lost' }],
      obj: [
        { id: 'ack', kind: 'do', by: 30, w: 15, en: 'Acknowledge the alarms within 30 s', ar: 'أقِرّ الإنذارات خلال 30 ث', test: () => acked(), hint_en: 'Ack all.', hint_ar: 'إقرار الكل.' },
        { id: 'cut', kind: 'do', by: 120, w: 25, en: 'Cut the crude charge to ≤ 10 t/h within 2 min (FIC-1101 MAN, OP ≈ 0)', ar: 'اقطع تغذية الخام إلى ≤ 10 t/h خلال دقيقتين', test: () => QF <= .2 || !E['FV-1001'].on, hint_en: 'FIC-1101 → MAN → OP 0.', hint_ar: 'FIC-1101 ← يدوي ← OP = 0.' },
        { id: 'fg', kind: 'do', by: 300, w: 20, en: 'Restore the fuel-gas header FG-001 within 5 min', ar: 'أعد مجمّع الوقود FG-001 خلال 5 دقائق', test: () => E['FG-001'].on, hint_en: 'Utilities sheet → FG-001 → Start.', hint_ar: 'شيت الخدمات ← FG-001 ← تشغيل.' },
        { id: 'furn', kind: 'do', by: 480, w: 20, en: 'All three heaters running again within 8 min', ar: 'عودة الأفران الثلاثة للعمل خلال 8 دقائق', test: () => E['F-1001'].pass && E['F-1002'].pass && E['F-2001'].pass, hint_en: 'Heaters need fuel gas AND feed — restore the charge.', hint_ar: 'الأفران تحتاج وقوداً وتغذية — أعد التغذية.' },
        { id: 'flow', kind: 'do', by: 720, w: 20, en: 'Charge back to ≥ 45 t/h with FIC-1101 in AUTO within 12 min', ar: 'عودة التغذية ≥ 45 t/h مع FIC-1101 تلقائي خلال 12 دقيقة', test: () => QF > .9 && L('FIC-1101').mode === 'AUTO', hint_en: 'FIC-1101 → AUTO, SP 50.', hint_ar: 'FIC-1101 ← تلقائي، SP = 50.' }
      ] }
  ];

  const GRADES = [[90, 'Excellent', 'ممتاز'], [75, 'Good', 'جيد'], [60, 'Pass', 'مقبول'], [0, 'Needs improvement', 'يحتاج تحسيناً']];
  const grade = s => GRADES.find(g => s >= g[0]);
  const HINT_COST = 3;

  function start(id, resetFn) {
    const sc = SCENARIOS.find(x => x.id === id); if (!sc) return null;
    if (S && S.state === 'running') end(true);
    resetFn();                                   // known starting point: plant reset, faults and SIS cleared
    SIMCTL.paused = false; SIS.on = true;
    S = { id, sc, t: 0, sim0: ALM.simT, state: 'running', fired: {}, res: {}, hints: 0, startClock: new Date().toLocaleTimeString('en-GB'), jStart: ALM.J.length };
    sc.obj.forEach(o => S.res[o.id] = { done: false, time: null, pts: o.kind === 'keep' ? o.w : 0, failed: false, expired: false });
    ALM.evt('TRAINING', '', 'TRAINING START: ' + sc.en);
    return S;
  }
  function step(dt) {
    if (!S || S.state !== 'running') return;
    S.t += dt;
    S.sc.timeline.forEach((e, i) => { if (!S.fired[i] && S.t >= e.at) { S.fired[i] = true; e.fn(); ALM.evt('INSTR', '', 'Scenario event: ' + e.note); } });
    let open = 0;
    S.sc.obj.forEach(o => {
      const r = S.res[o.id];
      if (o.kind === 'keep') { if (!r.failed && S.t > 5 && o.fail()) { r.failed = true; r.pts = 0; r.time = S.t; } return; }
      if (r.done || r.expired) return;
      if (S.t > 5 && o.test()) { r.done = true; r.time = S.t; r.pts = S.t <= o.by ? o.w : Math.round(o.w / 2); return; }
      if (S.t > o.by * 1.5) { r.expired = true; return; }
      open++;
    });
    if (S.t >= S.sc.limit || (open === 0 && S.t > 30)) end(false);
  }
  const score = () => { if (!S) return 0; let s = 0; S.sc.obj.forEach(o => s += S.res[o.id].pts); return Math.max(0, s - S.hints * HINT_COST); };
  function end(aborted) {
    if (!S || S.state !== 'running') return S;
    S.state = aborted ? 'aborted' : 'finished'; S.score = score(); S.grade = grade(S.score); S.endT = S.t;
    S.events = ALM.J.slice(S.jStart).filter(j => ['ACTIVE', 'ACK', 'RTN', 'OPERATOR', 'SIS', 'FAULT', 'INSTR', 'SHELVE'].includes(j.type));
    history.push(S); ALM.evt('TRAINING', '', 'TRAINING END: ' + S.sc.en + ' — ' + S.score + ' / 100'); return S;
  }
  function hint() {
    if (!S || S.state !== 'running') return null;
    const o = S.sc.obj.find(o => o.kind === 'do' && !S.res[o.id].done && !S.res[o.id].expired); if (!o) return null;
    S.hints++; return { en: o.hint_en, ar: o.hint_ar, id: o.id };
  }
  /* persistence of finished attempts (scenario objects hold functions, so only ids are stored) */
  const exportHistory = () => history.map(s => ({ scId: s.sc.id, sim0: s.sim0, t: s.t, endT: s.endT, state: s.state, res: s.res, hints: s.hints, startClock: s.startClock, score: s.score, grade: s.grade, events: s.events }));
  function importHistory(arr) { history.length = 0; (arr || []).forEach(x => { const sc = SCENARIOS.find(c => c.id === x.scId); if (sc) history.push(Object.assign({}, x, { sc, id: x.scId, shown: true })); }); }
  return { SCENARIOS, start, step, end, hint, score, grade, history, exportHistory, importHistory, HINT_COST, get S() { return S; }, GRADES };
})();
