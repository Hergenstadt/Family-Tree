/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Speichern auf dem Server: mit Zusammenführen bei mehreren Geräten und Zwischenspeicher im Browser, falls der Server weg ist. */
(function (root) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const strip = (d) => ({ persons: clone(d.persons), unions: clone(d.unions), meta: clone(d.meta || {}) });
  let rev = 0, base = null, known = new Set(), hooks = null, timer = null, busy = false, dirty = false, retry = 0, idb = null;
  const S = { state: 'ok', error: '' };

  async function api(path, opt = {}) {
    const r = await fetch('api/' + path, { method: opt.method || 'GET', headers: { 'X-Stammbaum': '1', 'X-Lang': (root.I18N || {}).lang || 'de', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store' });
    let data = null;
    try { data = await r.json(); } catch { /* leer */ }
    if (r.ok || (opt.allow || []).includes(r.status)) return { status: r.status, data };
    const e = new Error((data && data.error) || tr(`Server meldet ${r.status}`, `Server returned ${r.status}`)); e.status = r.status; throw e;
  }
  const openIdb = () => new Promise((res) => { try { const q = indexedDB.open('stammbaum-puffer', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } });
  const idbDo = (mode, fn) => new Promise((res) => { if (!idb) return res(null); try { const t = idb.transaction('kv', mode); const r = fn(t.objectStore('kv')); t.oncomplete = () => res(r ? r.result : null); t.onerror = t.onabort = () => res(null); } catch { res(null); } });
  const setState = (s, e) => { S.state = s; S.error = e || ''; hooks.status(); };

  async function load() {
    idb = await openIdb();
    const [st, ph] = [await api('state'), await api('photos')];
    rev = st.data.rev; base = strip(st.data.doc); known = new Set(Object.keys(ph.data));
    let doc = { ...clone(base), photos: ph.data };
    const p = await idbDo('readonly', (s) => s.get('pending'));
    if (p && p.doc && p.base) { // nicht übertragene Änderungen vom letzten Mal nachholen
      const m = root.Link.merge3(p.base, p.doc, base);
      doc = { ...m.doc, photos: { ...ph.data, ...(p.photos || {}) } };
      dirty = true;
      hooks.recovered = true;
    }
    return doc;
  }
  function touch() { dirty = true; setState('dirty'); clearTimeout(timer); timer = setTimeout(push, 500); }

  async function push() {
    clearTimeout(timer);
    if (busy || !dirty) return;
    busy = true; dirty = false;
    const doc = hooks.get(); const mine = strip(doc);
    const fresh = {};
    for (const p of Object.values(mine.persons)) if (p.photo && doc.photos[p.photo] && !known.has(p.photo)) fresh[p.photo] = doc.photos[p.photo];
    await idbDo('readwrite', (s) => s.put({ base, doc: mine, photos: fresh }, 'pending'));
    try {
      for (const [id, data] of Object.entries(fresh)) { await api('photos/' + id, { method: 'PUT', body: { data } }); known.add(id); }
      const r = await api('state', { method: 'PUT', body: { rev, doc: mine }, allow: [409] });
      if (r.status === 409) { await take(r.data.rev, r.data.doc); dirty = true; } else { rev = r.data.rev; base = mine; }
      retry = 0;
      if (!dirty) { await idbDo('readwrite', (s) => s.delete('pending')); setState('ok'); }
    } catch (e) {
      dirty = true;
      if (e.status === 401) { setState('fail', tr('Abgemeldet', 'Signed out')); hooks.login(); } else {
        setState('fail', e.status ? e.message : tr('Server nicht erreichbar', 'Server not reachable'));
        retry = Math.min(retry + 1, 6); timer = setTimeout(push, 2000 * 2 ** (retry - 1));
      }
      busy = false; return;
    }
    busy = false;
    if (dirty) { clearTimeout(timer); timer = setTimeout(push, 50); }
  }
  /** Fremden Stand übernehmen und eigene, noch nicht gespeicherte Änderungen darauf anwenden. */
  async function take(newRev, theirs) {
    const missing = Object.values(theirs.persons).map((p) => p.photo).filter((id) => id && !hooks.get().photos[id]);
    const got = {};
    for (const id of missing) { try { got[id] = (await api('photos/' + id)).data.data; known.add(id); } catch { /* Foto fehlt */ } }
    const m = root.Link.merge3(base, strip(hooks.get()), theirs);
    rev = newRev; base = clone(theirs);
    hooks.merged({ ...m.doc, photos: { ...hooks.get().photos, ...got } }, m.conflicts);
  }
  async function poll() {
    if (busy || dirty || document.hidden) return;
    try {
      const r = await api('rev');
      if (r.data.rev !== rev && !busy && !dirty) { busy = true; try { const s = await api('state'); await take(s.data.rev, s.data.doc); } finally { busy = false; } if (dirty) touch(); }
      if (S.state === 'fail') setState('ok');
    } catch (e) { if (e.status === 401) hooks.login(); }
  }
  function start(h) {
    hooks = h;
    setInterval(poll, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); if (dirty) push(); } else if (dirty) push(); });
    window.addEventListener('online', () => dirty && push());
    window.addEventListener('beforeunload', (e) => { if (dirty || busy) { push(); e.preventDefault(); } });
  }
  /** Wartet, bis alles auf dem Server liegt; wirft einen Fehler, wenn das nicht klappt. */
  async function flush() {
    for (let i = 0; i < 100 && (dirty || busy); i++) { if (!busy) await push(); if (S.state === 'fail') throw new Error(S.error); await new Promise((r) => setTimeout(r, 60)); }
  }
  async function backup(label) { await flush(); return (await api('backups', { method: 'POST', body: { label } })).data.name; }
  root.Store = { S, api, load, touch, push, start, backup, flush, isDirty: () => dirty || busy };
})(self);
