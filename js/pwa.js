/* VARNHOLT — registers the service worker (offline support) and reports its state.  Needs https:// or http://localhost. */
(() => {
  const AR = (() => { try { return (localStorage.getItem('vh-lang') || 'ar') === 'ar' } catch (e) { return true } })();
  const MSG = { 'offline-ready': AR ? 'التطبيق جاهز للعمل دون إنترنت' : 'Ready to work offline', updated: AR ? 'تم تحديث التطبيق — أعد تحميل الصفحة' : 'App updated — reload the page' };
  function toast(t) {
    const d = document.createElement('div'); d.textContent = t;
    d.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:99;background:#0b2a4a;color:#fff;border:1px solid #1f6feb;border-radius:8px;padding:8px 16px;font:13px "Segoe UI",Tahoma,sans-serif;box-shadow:0 4px 18px #0008';
    (document.body || document.documentElement).appendChild(d); setTimeout(() => d.remove(), 4500);
  }
  const PWA = window.PWA = { ready: false, version: null, modelCached: false,
    cacheModel(url) { navigator.serviceWorker && navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage({ type: 'cache-model', url: new URL(url, location.href).href })) },
    async status() { const k = 'caches' in window ? await caches.keys() : []; return { controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller), caches: k, ready: PWA.ready, version: PWA.version, modelCached: PWA.modelCached } } };
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data || {};
    if (m.type === 'offline-ready' || m.type === 'updated') { PWA.ready = true; PWA.version = m.version; if (window.top === window) toast(MSG[m.type]) }
    if (m.type === 'model-cached') PWA.modelCached = true;
  });
  navigator.serviceWorker.register('sw.js').then(r => { if (r.active) { PWA.ready = true } }).catch(e => console.warn('service worker not registered:', e));
})();
