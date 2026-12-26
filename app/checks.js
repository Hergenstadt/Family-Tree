/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Plausibilitätsprüfung für Stammbaum-Daten. Liefert [{level:'fehler'|'warnung'|'hinweis', ids:[personIds], text}] */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./layout.js'));
  else root.Checks = factory(root.TreeLayout);
})(typeof self !== 'undefined' ? self : this, function (TL) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const Y = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? parseInt(m[1], 10) : null; };
  const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
  const NOW = new Date().getFullYear();

  function run(doc, deep) {
    const out = [];
    const add = (level, ids, text) => out.push({ level, ids: ids.filter((x) => x != null), text });
    const P = doc.persons, U = doc.unions;
    const by = (id) => Y(P[id].birth), dy = (id) => Y(P[id].death);
    const dead = (id) => !!(P[id].death || P[id].dead);

    for (const id of Object.keys(P)) {
      const p = P[id], b = by(id), d = dy(id);
      if (b && d && d < b) add('fehler', [id], tr(`${nm(p)}: gestorben (${d}) vor der Geburt (${b}).`, `${nm(p)}: died (${d}) before being born (${b}).`));
      if (b && d && d - b > 115) add('warnung', [id], tr(`${nm(p)}: wäre bei Tod ${d - b} Jahre alt geworden – stimmt das?`, `${nm(p)}: would have been ${d - b} years old at death – is that right?`));
      if (b && !d && !p.dead && NOW - b > 110) add('warnung', [id], tr(`${nm(p)}: geboren ${b}, aber kein Sterbedatum – lebt die Person noch?`, `${nm(p)}: born ${b} but no date of death – still alive?`));
      if (b && b > NOW) add('fehler', [id], tr(`${nm(p)}: Geburtsjahr ${b} liegt in der Zukunft.`, `${nm(p)}: birth year ${b} is in the future.`));
      // Eltern
      const u = p.parentUnion && U[p.parentUnion];
      if (u) {
        for (const par of [u.a, u.b]) {
          if (par == null || !P[par]) continue;
          const pb = by(par), pd = dy(par), isM = P[par].gender === 'f';
          if (b && pb) {
            const age = b - pb;
            if (age < 12) add('fehler', [id, par], tr(`${nm(P[par])} wäre bei der Geburt von ${nm(p)} erst ${age} Jahre alt (${pb} → ${b}).`, `${nm(P[par])} would have been only ${age} when ${nm(p)} was born (${pb} → ${b}).`));
            else if (age < 16) add('warnung', [id, par], tr(`${nm(P[par])} wäre bei der Geburt von ${nm(p)} erst ${age} Jahre alt.`, `${nm(P[par])} would have been only ${age} when ${nm(p)} was born.`));
            else if (isM && age > 50) add(age > 55 ? 'fehler' : 'warnung', [id, par], tr(`${nm(P[par])} wäre bei der Geburt von ${nm(p)} ${age} Jahre alt.`, `${nm(P[par])} would have been ${age} when ${nm(p)} was born.`));
            else if (!isM && age > 75) add('warnung', [id, par], tr(`${nm(P[par])} wäre bei der Geburt von ${nm(p)} ${age} Jahre alt.`, `${nm(P[par])} would have been ${age} when ${nm(p)} was born.`));
          }
          if (b && pd) {
            if (isM && b > pd) add('fehler', [id, par], tr(`${nm(p)} (${b}) wurde nach dem Tod der Mutter ${nm(P[par])} (${pd}) geboren.`, `${nm(p)} (${b}) was born after the death of the mother ${nm(P[par])} (${pd}).`));
            else if (!isM && b > pd + 1) add('fehler', [id, par], tr(`${nm(p)} (${b}) wurde mehr als ein Jahr nach dem Tod des Vaters ${nm(P[par])} (${pd}) geboren.`, `${nm(p)} (${b}) was born more than a year after the death of the father ${nm(P[par])} (${pd}).`));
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
        if (my && b && my < b + 16) add(my < b ? 'fehler' : 'warnung', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: Verbindung ${my}, aber ${nm(P[id])} ist erst ${b} geboren (Alter ${my - b}).`, `${nm(P[u.a])} & ${nm(P[u.b])}: connection in ${my}, but ${nm(P[id])} was born in ${b} (age ${my - b}).`));
        if (my && d && my > d) add('fehler', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: Verbindung ${my} nach dem Tod von ${nm(P[id])} (${d}).`, `${nm(P[u.a])} & ${nm(P[u.b])}: connection in ${my}, after the death of ${nm(P[id])} (${d}).`));
      }
      if (my && ey && ey < my) add('fehler', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: Ende (${ey}) vor Beginn (${my}).`, `${nm(P[u.a])} & ${nm(P[u.b])}: ended (${ey}) before it began (${my}).`));
      if (u.kind === 'geschieden' && !u.endDate) add('hinweis', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: geschieden, aber ohne Scheidungsdatum.`, `${nm(P[u.a])} & ${nm(P[u.b])}: divorced but no date of divorce.`));
      if (u.kind === 'verwitwet' && !dead(u.a) && !dead(u.b)) add('warnung', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: „verwitwet“, aber keiner der beiden ist als verstorben eingetragen.`, `${nm(P[u.a])} & ${nm(P[u.b])}: “widowed”, but neither is marked as deceased.`));
      if (deep) {
        const anc = TL.relatedSet(doc, u.a, { siblings: true, partners: false, down: Infinity, up: Infinity });
        if (anc.has(u.b)) add('warnung', [u.a, u.b], tr(`${nm(P[u.a])} & ${nm(P[u.b])}: sind direkt miteinander verwandt (Vorfahre, Nachkomme oder Geschwister).`, `${nm(P[u.a])} & ${nm(P[u.b])}: are directly related (ancestor, descendant or sibling).`));
      }
    }
    // Dubletten
    const seen = new Map();
    for (const id of Object.keys(P)) {
      const p = P[id]; const key = nm(p).toLowerCase() + '|' + (by(id) || '');
      if (nm(p) === tr('Unbenannt', 'Unnamed')) continue;
      if (seen.has(key)) add('hinweis', [seen.get(key), id], tr(`Mögliche Dublette: ${nm(p)}${by(id) ? ' (* ' + by(id) + ')' : ''} kommt zweimal vor.`, `Possible duplicate: ${nm(p)}${by(id) ? ' (* ' + by(id) + ')' : ''} appears twice.`));
      else seen.set(key, id);
    }
    // Unverbundene Personen
    if (Object.keys(P).length > 1) {
      const linked = new Set();
      for (const u of Object.values(U)) { if (u.a) linked.add(u.a); if (u.b) linked.add(u.b); }
      for (const p of Object.values(P)) if (p.parentUnion) linked.add(p.id);
      for (const id of Object.keys(P)) if (!linked.has(id)) add('hinweis', [id], tr(`${nm(P[id])} ist mit niemandem verbunden.`, `${nm(P[id])} is not connected to anyone.`));
      for (const id of Object.keys(P)) if (nm(P[id]) === tr('Unbenannt', 'Unnamed')) add('hinweis', [id], tr('Eine Person hat noch keinen Namen.', 'One person has no name yet.'));
    }
    const rank = { fehler: 0, warnung: 1, hinweis: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }
  return { run };
});
