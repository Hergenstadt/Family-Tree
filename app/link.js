/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Verknüpfungslogik: verbindet Personen so, dass vorhandene Paare, Geschwister und Platzhalter richtig mitgenommen werden. Ohne DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./layout.js'));
  else root.Link = factory(root.TreeLayout);
})(typeof self !== 'undefined' ? self : this, function (TL) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const uid = () => Math.random().toString(36).slice(2, 10);
  const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
  const Y = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? +m[1] : null; };
  const other = (u, id) => (u.a === id ? u.b : u.a);
  const unionsOf = (doc, id) => Object.values(doc.unions).filter((u) => u.a === id || u.b === id);
  const kidsOf = (doc, u) => Object.values(doc.persons).filter((p) => p.parentUnion === u).map((p) => p.id);
  const pairOf = (doc, a, b) => Object.values(doc.unions).find((u) => (u.a === a && u.b === b) || (u.a === b && u.b === a));
  const isPlaceholder = (p) => !!p && (p.first === 'Unbekannt' || p.first === 'Unknown') && !p.birth && !p.death && !p.photo && !p.notes && !p.job;

  function ancestors(doc, id) {
    const s = new Set(), q = [id];
    while (q.length) {
      const u = doc.unions[(doc.persons[q.pop()] || {}).parentUnion];
      if (u) for (const x of [u.a, u.b]) if (x != null && !s.has(x)) { s.add(x); q.push(x); }
    }
    return s;
  }
  function newUnion(doc, a, b, kind) { const u = { id: uid(), a, b: b == null ? null : b, kind: kind || 'ehe', date: '' }; doc.unions[u.id] = u; return u; }
  function dropIfEmpty(doc, id) { const u = doc.unions[id]; if (u && u.b == null && !kidsOf(doc, id).length) delete doc.unions[id]; }
  const fail = (error) => ({ ok: false, error });
  const done = (note) => ({ ok: true, note: note || '' });

  /** Entfernt einen Platzhalter „Unbekannt“, sobald er nirgends mehr gebraucht wird. */
  function dropPlaceholder(doc, id) {
    if (isPlaceholder(doc.persons[id]) && !doc.persons[id].parentUnion && !unionsOf(doc, id).length) delete doc.persons[id];
  }

  /**
   * p wird Elternteil von c. unionId: gewünschtes Elternpaar von p, 'single' = nur p, undefined = automatisch.
   */
  function parent(doc, c, p, unionId) {
    const C = doc.persons[c], A = doc.persons[p];
    if (!C || !A || c === p) return fail(tr('Ungültige Auswahl', 'Invalid selection'));
    if (ancestors(doc, p).has(c)) return fail(tr(`${nm(A)} stammt von ${nm(C)} ab und kann nicht Elternteil sein`, `${nm(A)} descends from ${nm(C)} and cannot be a parent`));
    const pu = doc.unions[C.parentUnion];
    if (pu) {
      if (pu.a === p || pu.b === p) return fail(tr(`${nm(A)} ist bereits als Elternteil eingetragen`, `${nm(A)} is already entered as a parent`));
      const ph = [pu.a, pu.b].find((x) => x != null && isPlaceholder(doc.persons[x]));
      if (pu.b != null && ph == null) return fail(tr(`${nm(C)} hat bereits zwei Eltern eingetragen`, `${nm(C)} already has two parents`));
      const rest = ph != null ? other(pu, ph) : pu.a;
      const kids = kidsOf(doc, pu.id);
      if (kids.some((k) => k === p || ancestors(doc, p).has(k))) return fail(tr(`${nm(A)} stammt von einem Geschwister ab und kann nicht Elternteil sein`, `${nm(A)} descends from a sibling and cannot be a parent`));
      if (rest == null) { // bisher nur Platzhalter
        const target = unionId && unionId !== 'single' && doc.unions[unionId];
        if (target) { for (const k of kids) doc.persons[k].parentUnion = target.id; delete doc.unions[pu.id]; } else { pu.a = p; pu.b = null; }
        dropPlaceholder(doc, ph);
        return done(kids.length > 1 ? tr('Geschwister wurden mitverbunden', 'Siblings were connected too') : '');
      }
      const pair = pairOf(doc, rest, p);
      if (pair) { for (const k of kids) doc.persons[k].parentUnion = pair.id; delete doc.unions[pu.id]; } else { pu.a = rest; pu.b = p; }
      if (ph != null) dropPlaceholder(doc, ph);
      return done(kids.length > 1 ? tr(`Auch für ${kids.length - 1} Geschwister übernommen`, `Also applied to ${kids.length - 1} sibling(s)`) : '');
    }
    let u = null;
    if (unionId && unionId !== 'single') u = doc.unions[unionId];
    if (!u) {
      const pairs = unionsOf(doc, p).filter((x) => x.b != null);
      if (!unionId && pairs.length === 1) u = pairs[0];
      else u = unionsOf(doc, p).find((x) => x.b == null) || newUnion(doc, p, null);
    }
    for (const x of [u.a, u.b]) if (x != null && (x === c || ancestors(doc, x).has(c))) return fail(tr('Das würde einen Kreis im Stammbaum ergeben', 'That would create a loop in the family tree'));
    C.parentUnion = u.id;
    return done(u.b != null ? tr(`Kind von ${nm(doc.persons[u.a])} & ${nm(doc.persons[u.b])}`, `Child of ${nm(doc.persons[u.a])} & ${nm(doc.persons[u.b])}`) : '');
  }

  /** a und b werden Partner. shareKids: Ids von Verbindungen ohne zweiten Elternteil, die das Paar gemeinsam hat. */
  function partner(doc, a, b, shareKids) {
    if (a === b || !doc.persons[a] || !doc.persons[b]) return fail(tr('Ungültige Auswahl', 'Invalid selection'));
    if (pairOf(doc, a, b)) return fail(tr('Die beiden sind bereits verbunden', 'These two are already connected'));
    if (ancestors(doc, a).has(b) || ancestors(doc, b).has(a)) return fail(tr('Direkte Vorfahren und Nachkommen können keine Partner sein', 'Direct ancestors and descendants cannot be partners'));
    const u = newUnion(doc, a, b);
    for (const id of shareKids || []) {
      if (!doc.unions[id]) continue;
      for (const k of kidsOf(doc, id)) if (k !== a && k !== b) doc.persons[k].parentUnion = u.id;
      dropIfEmpty(doc, id);
    }
    return done();
  }

  /** b wird (Voll-)Geschwister von a. */
  function sibling(doc, a, b) {
    const A = doc.persons[a], B = doc.persons[b];
    if (!A || !B || a === b) return fail(tr('Ungültige Auswahl', 'Invalid selection'));
    const ua = doc.unions[A.parentUnion], ub = doc.unions[B.parentUnion];
    if (ua && ub && ua.id === ub.id) return fail(tr('Die beiden sind bereits Geschwister', 'These two are already siblings'));
    if (ancestors(doc, a).has(b) || ancestors(doc, b).has(a)) return fail(tr('Direkte Vorfahren und Nachkommen können keine Geschwister sein', 'Direct ancestors and descendants cannot be siblings'));
    const loop = (child, u) => [u.a, u.b].some((x) => x != null && (x === child || ancestors(doc, x).has(child)));
    const onlyPh = (u) => [u.a, u.b].every((x) => x == null || isPlaceholder(doc.persons[x]));
    if (ua && ub) {
      const [weak, strong] = onlyPh(ub) ? [ub, ua] : onlyPh(ua) ? [ua, ub] : [null, null];
      if (!weak) return fail(tr('Beide haben schon unterschiedliche Eltern. Halbgeschwister entstehen von selbst über den gemeinsamen Elternteil.', 'Both already have different parents. Half-siblings arise automatically through the shared parent.'));
      const ks = kidsOf(doc, weak.id);
      if (ks.some((k) => loop(k, strong))) return fail(tr('Das würde einen Kreis im Stammbaum ergeben', 'That would create a loop in the family tree'));
      for (const k of ks) doc.persons[k].parentUnion = strong.id;
      const ph = [weak.a, weak.b]; delete doc.unions[weak.id]; for (const x of ph) if (x != null) dropPlaceholder(doc, x);
      return done(tr('Eltern übernommen', 'Parents applied'));
    }
    if (ua || ub) {
      const u = ua || ub, c = ua ? b : a;
      if (loop(c, u)) return fail(tr('Das würde einen Kreis im Stammbaum ergeben', 'That would create a loop in the family tree'));
      doc.persons[c].parentUnion = u.id;
      return done(tr('Eltern übernommen', 'Parents applied'));
    }
    const id = uid();
    doc.persons[id] = { id, first: tr('Unbekannt', 'Unknown'), last: A.last || B.last || '', maiden: '', gender: '', birth: '', birthPlace: '', death: '', deathPlace: '', dead: false, job: '', notes: '', photo: null, parentUnion: null };
    const u = newUnion(doc, id, null);
    A.parentUnion = u.id; B.parentUnion = u.id;
    return done(tr('Eltern sind noch unbekannt. Sobald du sie einträgst, gelten sie für alle Geschwister.', 'The parents are still unknown. Once you enter them, they apply to all siblings.'));
  }

  /** Führt zwei Einträge derselben Person zusammen; keep bleibt, drop verschwindet. */
  function mergePersons(doc, keep, drop) {
    const K = doc.persons[keep], D = doc.persons[drop];
    if (!K || !D || keep === drop) return fail(tr('Ungültige Auswahl', 'Invalid selection'));
    if (ancestors(doc, keep).has(drop) || ancestors(doc, drop).has(keep)) return fail(tr('Vorfahre und Nachkomme können nicht dieselbe Person sein', 'An ancestor and a descendant cannot be the same person'));
    if (pairOf(doc, keep, drop)) return fail(tr('Partner können nicht dieselbe Person sein', 'Partners cannot be the same person'));
    const before = JSON.stringify([doc.persons, doc.unions]);
    for (const f of ['first', 'last', 'maiden', 'gender', 'birth', 'birthPlace', 'death', 'deathPlace', 'job', 'photo', 'parentType']) if (!K[f] && D[f]) K[f] = D[f];
    if ((D.birth || '').length > (K.birth || '').length) K.birth = D.birth;
    if ((D.death || '').length > (K.death || '').length) K.death = D.death;
    K.dead = !!(K.dead || D.dead);
    if (D.notes && D.notes !== K.notes) K.notes = [K.notes, D.notes].filter(Boolean).join('\n');
    if (!K.parentUnion) K.parentUnion = D.parentUnion || null;
    const old = D.parentUnion;
    delete doc.persons[drop];
    for (const u of Object.values(doc.unions)) { if (u.a === drop) u.a = keep; if (u.b === drop) u.b = keep; }
    const seen = new Map();
    for (const u of Object.values(doc.unions)) {
      if (u.a !== keep && u.b !== keep) continue;
      if (u.b == null) continue;
      const k = other(u, keep);
      if (!seen.has(k)) { seen.set(k, u); continue; }
      const t = seen.get(k);
      t.date = t.date || u.date; t.endDate = t.endDate || u.endDate; if ((!t.kind || t.kind === 'ehe') && u.kind) t.kind = u.kind;
      for (const c of kidsOf(doc, u.id)) doc.persons[c].parentUnion = t.id;
      delete doc.unions[u.id];
    }
    if (old) dropIfEmpty(doc, old);
    if (ancestors(doc, keep).has(keep)) { const [p, u] = JSON.parse(before); doc.persons = p; doc.unions = u; return fail(tr('Das würde einen Kreis im Stammbaum ergeben', 'That would create a loop in the family tree')); }
    return done();
  }

  /** Vorschläge für fehlende oder doppelte Verbindungen. Es wird nichts verändert. */
  function suggest(doc) {
    const out = [];
    const P = doc.persons;
    const fits = (parentId, kidId) => { const a = Y(P[parentId].birth), b = Y(P[kidId].birth), d = Y(P[parentId].death); return !(a && b && (b - a < 14 || b - a > 60)) && !(d && b && b > d + 1); };
    for (const u of Object.values(doc.unions)) {
      if (u.b != null || !P[u.a]) continue;
      const kids = kidsOf(doc, u.id);
      const pairs = unionsOf(doc, u.a).filter((x) => x.b != null);
      if (!kids.length || pairs.length !== 1) continue;
      const x = other(pairs[0], u.a);
      if (kids.every((k) => fits(x, k))) out.push({ type: 'parent', kids, p: x, ids: [x, ...kids], text: tr(`${nm(P[x])} auch als Elternteil von ${kids.map((k) => nm(P[k])).join(', ')} eintragen?`, `Also enter ${nm(P[x])} as a parent of ${kids.map((k) => nm(P[k])).join(', ')}?`), why: tr(`Bisher ist nur ${nm(P[u.a])} eingetragen.`, `So far only ${nm(P[u.a])} is entered.`) });
    }
    const by = new Map();
    for (const p of Object.values(P)) {
      if (!p.first || isPlaceholder(p)) continue;
      const f = p.first.trim().toLowerCase().split(/\s+/)[0];
      for (const l of new Set([p.last, p.maiden].filter(Boolean).map((s) => s.trim().toLowerCase()))) { const k = f + '|' + l; if (!by.has(k)) by.set(k, []); by.get(k).push(p.id); }
    }
    const pairsSeen = new Set();
    for (const l of by.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = P[l[i]], b = P[l[j]], key = [a.id, b.id].sort().join();
      if (pairsSeen.has(key)) continue; pairsSeen.add(key);
      const ya = Y(a.birth), yb = Y(b.birth);
      if (!ya || !yb || ya !== yb || (a.gender && b.gender && a.gender !== b.gender)) continue;
      if (ancestors(doc, a.id).has(b.id) || ancestors(doc, b.id).has(a.id) || pairOf(doc, a.id, b.id)) continue;
      out.push({ type: 'merge', a: a.id, b: b.id, ids: [a.id, b.id], text: tr(`${nm(a)} (* ${ya}) ist zweimal eingetragen. Zusammenführen?`, `${nm(a)} (* ${ya}) is entered twice. Merge?`), why: tr('Gleicher Name und gleiches Geburtsjahr.', 'Same name and same year of birth.') });
    }
    const linked = new Set();
    for (const u of Object.values(doc.unions)) { linked.add(u.a); linked.add(u.b); }
    for (const p of Object.values(P)) {
      if (p.parentUnion || linked.has(p.id) || !Y(p.birth)) continue;
      const name = (p.maiden || p.last || '').trim().toLowerCase();
      if (!name) continue;
      const c = Object.values(doc.unions).filter((u) => u.b != null && P[u.a] && P[u.b] && [u.a, u.b].some((x) => (P[x].last || '').trim().toLowerCase() === name) && [u.a, u.b].every((x) => Y(P[x].birth) && fits(x, p.id) && Y(p.birth) - Y(P[x].birth) >= 17));
      if (c.length === 1) out.push({ type: 'child', c: p.id, u: c[0].id, ids: [p.id, c[0].a, c[0].b], text: tr(`${nm(p)} als Kind von ${nm(P[c[0].a])} & ${nm(P[c[0].b])} eintragen?`, `Enter ${nm(p)} as a child of ${nm(P[c[0].a])} & ${nm(P[c[0].b])}?`), why: tr('Nachname und Alter passen, sonst ist die Person nicht verbunden. Bitte prüfen.', 'Surname and age fit and the person is not connected otherwise. Please check.') });
    }
    return out;
  }
  function apply(doc, s) {
    if (s.type === 'parent') return parent(doc, s.kids[0], s.p);
    if (s.type === 'merge') return mergePersons(doc, s.a, s.b);
    if (s.type === 'child') { const u = doc.unions[s.u]; return u ? parent(doc, s.c, u.a, u.id) : fail(tr('Nicht mehr vorhanden', 'No longer exists')); }
    return fail(tr('Unbekannter Vorschlag', 'Unknown suggestion'));
  }

  /** Dreiwege-Zusammenführung zweier Bearbeitungsstände (feldweise; bei echtem Widerspruch gewinnt „mine“). */
  function merge3(base, mine, theirs) {
    const eq = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    const out = { persons: {}, unions: {}, meta: {} };
    let conflicts = 0;
    const fields = (b, m, t) => {
      const r = {};
      for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
        const v = eq(m[k], b[k]) ? t[k] : m[k];
        if (!eq(m[k], b[k]) && !eq(t[k], b[k]) && !eq(m[k], t[k])) conflicts++;
        if (v !== undefined) r[k] = v;
      }
      return r;
    };
    for (const part of ['persons', 'unions']) {
      const B = base[part] || {}, M = mine[part] || {}, T = theirs[part] || {};
      for (const id of new Set([...Object.keys(T), ...Object.keys(M)])) {
        const b = B[id], m = M[id], t = T[id];
        if (m && t) out[part][id] = fields(b || {}, m, t);
        else if (m) { if (!b || !eq(b, m)) out[part][id] = m; } else if (t) { if (!b || !eq(b, t)) out[part][id] = t; }
      }
    }
    out.meta = fields(base.meta || {}, mine.meta || {}, theirs.meta || {});
    return { doc: out, conflicts };
  }

  return { parent, partner, sibling, mergePersons, suggest, apply, merge3, ancestors, unionsOf, kidsOf, isPlaceholder, pairOf };
});
