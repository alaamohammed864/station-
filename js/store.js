/* VARNHOLT — Stage 8: persistence (IndexedDB, browser-local; nothing leaves the device).
 * Saved: alarm/operator journal + KPI counters, historian (2 h), snapshots, training attempts, controller tuning (Kp, Ti).
 * NOT saved on purpose: live plant state (the plant restarts from design), SIS bypasses/switch, faults, SIMCTL.
 * Autosave every 20 s when something changed, and when the page is hidden/closed.  busy=true while restoring: the main loop waits. */
const STORE = (() => {
  let busy = true, lastSig = '', lastSaved = null, lastInfo = null;
  const open = () => new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('IndexedDB not available'));
    const r = indexedDB.open('varnholt', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = (mode, fn) => open().then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { d.close(); res(r && r.result); }; t.onerror = t.onabort = () => { d.close(); rej(t.error); }; }));
  const get = k => tx('readonly', s => s.get(k)), set = (k, v) => tx('readwrite', s => s.put(v, k)), del = k => tx('readwrite', s => s.delete(k));
  const sig = () => [HIST.n, ALM.J.length, TRN.history.length, HIST.snaps.length].join('|');
  function collect(full) {
    return { v: 1, saved: Date.now(), alm: ALM.exportState(), hist: HIST.exportState(full), trn: TRN.exportHistory(), tuning: Object.fromEntries(LOOPS.map(L => [L.id, { kp: L.kp, ti: L.ti }])) };
  }
  function apply(s) {
    ALM.importState(s.alm); HIST.importState(s.hist); TRN.importHistory(s.trn);
    LOOPS.forEach(L => { const t = (s.tuning || {})[L.id]; if (t) { if (t.kp >= 0) { L.kp = t.kp; L.init.kp = t.kp } if (t.ti >= 1) { L.ti = t.ti; L.init.ti = t.ti } } });
    const info = { events: ALM.J.length, minutes: Math.round(HIST.count() / 60), attempts: TRN.history.length, snapshots: HIST.snaps.length, saved: s.saved };
    ALM.evt('SESSION', '', `SESSION RESTORED — ${info.events} journal events, ${info.minutes} min of history, ${info.attempts} training attempts, ${info.snapshots} snapshots`);
    return info;
  }
  async function save(force) {
    const g = sig(); if (!force && g === lastSig) return false;
    try { await set('state', collect(true)); lastSig = g; lastSaved = Date.now(); return true; } catch (e) { console.warn('save failed:', e); return false; }
  }
  async function restore() {
    busy = true;
    try { const s = await get('state'); if (s && s.v === 1) { lastInfo = apply(s); lastSig = sig(); lastSaved = s.saved; } } catch (e) { console.warn('restore failed:', e); }
    busy = false; return lastInfo;
  }
  const clear = async () => { await del('state'); lastSig = ''; lastSaved = null; };
  const exportJSON = () => JSON.stringify(collect(false));
  function importJSON(txt) { const s = JSON.parse(txt); if (!s || s.v !== 1) throw new Error('not a VARNHOLT backup'); const i = apply(s); lastSig = ''; return i; }
  async function usage() { try { const e = await navigator.storage.estimate(); return e.usage || 0; } catch (e) { return 0; } }
  return { save, restore, clear, exportJSON, importJSON, usage, get busy() { return busy; }, get lastSaved() { return lastSaved; }, get lastInfo() { return lastInfo; } };
})();
