// Tiny realtime store shared by the TV page (index.html) and the phone page (play.html).
// Uses Firebase Realtime Database when firebase-config.js is filled in;
// otherwise falls back to a same-browser demo (tabs sync via localStorage + BroadcastChannel).
window.RT = (() => {
  const cfg = window.FIREBASE_CONFIG || {};
  const configured = cfg.apiKey && !/^PASTE/.test(cfg.apiKey) && cfg.databaseURL;

  if (configured && typeof firebase !== 'undefined') {
    firebase.initializeApp(cfg);
    const db = firebase.database();
    let offset = 0;
    db.ref('.info/serverTimeOffset').on('value', s => { offset = s.val() || 0; });
    return {
      mode: 'firebase',
      now: () => Date.now() + offset,                       // server-corrected clock
      set: (p, v) => db.ref(p).set(v),
      update: (p, v) => db.ref(p).update(v),
      get: p => db.ref(p).get().then(s => s.val()),
      remove: p => db.ref(p).remove(),
      on: (p, cb) => { const r = db.ref(p), h = s => cb(s.val()); r.on('value', h); return () => r.off('value', h); },
    };
  }

  // ---------- demo mode ----------
  const KEY = 'holidayTriviaDraft.demoDB';
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('holiday-trivia-demo') : null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const parts = p => p.split('/').filter(Boolean);
  const getAt = (o, p) => parts(p).reduce((a, k) => (a == null ? undefined : a[k]), o);
  const setAt = (o, p, v) => {
    const ks = parts(p); let a = o;
    ks.slice(0, -1).forEach(k => { if (typeof a[k] !== 'object' || a[k] === null) a[k] = {}; a = a[k]; });
    if (v === null || v === undefined) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = v;
  };
  const subs = new Set();
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const notify = () => { const t = load(); subs.forEach(s => s.cb(clone(getAt(t, s.p)))); };
  // Tabs hear about changes via BroadcastChannel / storage events; a light poll covers
  // browsers (e.g. Safari on file:// pages) where those events don't fire.
  let lastSeen = localStorage.getItem(KEY);
  const check = () => { const now = localStorage.getItem(KEY); if (now !== lastSeen) { lastSeen = now; notify(); } };
  if (bc) bc.onmessage = check;
  addEventListener('storage', e => { if (e.key === KEY) check(); });
  setInterval(check, 400);
  const write = fn => { const t = load(); fn(t); lastSeen = JSON.stringify(t); localStorage.setItem(KEY, lastSeen); bc && bc.postMessage(1); notify(); return Promise.resolve(); };
  return {
    mode: 'demo',
    now: () => Date.now(),
    set: (p, v) => write(t => setAt(t, p, clone(v))),
    update: (p, v) => write(t => Object.entries(v).forEach(([k, val]) => setAt(t, `${p}/${k}`, clone(val)))),
    get: p => Promise.resolve(clone(getAt(load(), p))),
    remove: p => write(t => setAt(t, p, null)),
    on: (p, cb) => { const s = { p, cb }; subs.add(s); cb(clone(getAt(load(), p))); return () => subs.delete(s); },
  };
})();
