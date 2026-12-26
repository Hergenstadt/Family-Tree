/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Plausibilitätsprüfung für Stammbaum-Daten. Liefert [{level:'fehler'|'warnung'|'hinweis', ids:[personIds], text}] */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./layout.js'));
  else root.Checks = factory(root.TreeLayout);
})(typeof self !== 'undefined' ? self : this, function (TL) {
  'use strict';
  const Y = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? parseInt(m[1], 10) : null; };
  const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || 'Unbenannt';
  const NOW = new Date().getFullYear();

  function run(doc, deep) {
    const out = [];
    const add = (level, ids, text) => out.push({ level, ids: ids.filter((x) => x != null), text });
    const P = doc.persons, U = doc.unions;
    const by = (id) => Y(P[id].birth), dy = (id) => Y(P[id].death);
    const dead = (id) => !!(P[id].death || P[id].dead);

    for (const id of Object.keys(P)) {
      const p = P[id], b = by(id), d = dy(id);
      if (b && d && d < b) add('fehler', [id], `${nm(p)}: gestorben (${d}) vor der Geburt (${b}).`);
      if (b && d && d - b > 115) add('warnung', [id], `${nm(p)}: wäre bei Tod ${d - b} Jahre alt geworden – stimmt das?`);
      if (b && !d && !p.dead && NOW - b > 110) add('warnung', [id], `${nm(p)}: geboren ${b}, aber kein Sterbedatum – lebt die Person noch?`);
      if (b && b > NOW) add('fehler', [id], `${nm(p)}: Geburtsjahr ${b} liegt in der Zukunft.`);
      // Eltern
      const u = p.parentUnion && U[p.parentUnion];
      if (u) {
        for (const par of [u.a, u.b]) {
          if (par == null || !P[par]) continue;
          const pb = by(par), pd = dy(par), isM = P[par].gender === 'f';
          if (b && pb) {
            const age = b - pb;
            if (age < 12) add('fehler', [id, par], `${nm(P[par])} wäre bei der Geburt von ${nm(p)} erst ${age} Jahre alt (${pb} → ${b}).`);
            else if (age < 16) add('warnung', [id, par], `${nm(P[par])} wäre bei der Geburt von ${nm(p)} erst ${age} Jahre alt.`);
            else if (isM && age > 50) add(age > 55 ? 'fehler' : 'warnung', [id, par], `${nm(P[par])} wäre bei der Geburt von ${nm(p)} ${age} Jahre alt.`);
            else if (!isM && age > 75) add('warnung', [id, par], `${nm(P[par])} wäre bei der Geburt von ${nm(p)} ${age} Jahre alt.`);
          }
          if (b && pd) {
            if (isM && b > pd) add('fehler', [id, par], `${nm(p)} (${b}) wurde nach dem Tod der Mutter ${nm(P[par])} (${pd}) geboren.`);
            else if (!isM && b > pd + 1) add('fehler', [id, par], `${nm(p)} (${b}) wurde mehr als ein Jahr nach dem Tod des Vaters ${nm(P[par])} (${pd}) geboren.`);
          }
        }
      }
    }
    // Partnerschaften
    for (const u of Object.values(U)) {
      if (u.b == null || !P[u.a] || !P[u.b]) continue;
      const my = Y(u.date), ey = Y(u.endDate);
      for (const id of [u.a, u.b]) {
        const b = by(id), d = dy(id);
        if (my && b && my < b + 16) add(my < b ? 'fehler' : 'warnung', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: Verbindung ${my}, aber ${nm(P[id])} ist erst ${b} geboren (Alter ${my - b}).`);
        if (my && d && my > d) add('fehler', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: Verbindung ${my} nach dem Tod von ${nm(P[id])} (${d}).`);
      }
      if (my && ey && ey < my) add('fehler', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: Ende (${ey}) vor Beginn (${my}).`);
      if (u.kind === 'geschieden' && !u.endDate) add('hinweis', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: geschieden, aber ohne Scheidungsdatum.`);
      if (u.kind === 'verwitwet' && !dead(u.a) && !dead(u.b)) add('warnung', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: „verwitwet“, aber keiner der beiden ist als verstorben eingetragen.`);
      if (deep) {
        const anc = TL.relatedSet(doc, u.a, { siblings: true, partners: false, down: Infinity, up: Infinity });
        if (anc.has(u.b)) add('warnung', [u.a, u.b], `${nm(P[u.a])} & ${nm(P[u.b])}: sind direkt miteinander verwandt (Vorfahre, Nachkomme oder Geschwister).`);
      }
    }
    // Dubletten
    const seen = new Map();
    for (const id of Object.keys(P)) {
      const p = P[id]; const key = nm(p).toLowerCase() + '|' + (by(id) || '');
      if (nm(p) === 'Unbenannt') continue;
      if (seen.has(key)) add('hinweis', [seen.get(key), id], `Mögliche Dublette: ${nm(p)}${by(id) ? ' (* ' + by(id) + ')' : ''} kommt zweimal vor.`);
      else seen.set(key, id);
    }
    // Unverbundene Personen
    if (Object.keys(P).length > 1) {
      const linked = new Set();
      for (const u of Object.values(U)) { if (u.a) linked.add(u.a); if (u.b) linked.add(u.b); }
      for (const p of Object.values(P)) if (p.parentUnion) linked.add(p.id);
      for (const id of Object.keys(P)) if (!linked.has(id)) add('hinweis', [id], `${nm(P[id])} ist mit niemandem verbunden.`);
      for (const id of Object.keys(P)) if (nm(P[id]) === 'Unbenannt') add('hinweis', [id], 'Eine Person hat noch keinen Namen.');
    }
    const rank = { fehler: 0, warnung: 1, hinweis: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }
  return { run };
});
