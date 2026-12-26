/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* CSV-Export und -Import: eine Zeile je Person, öffnet direkt in Excel. Ohne DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Csv = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const LANG = (typeof self !== 'undefined' && self.I18N) ? self.I18N.lang : 'de';
  const COLS = [['ID', 'id'], ['Vorname', 'first'], ['Nachname', 'last'], ['Geburtsname', 'maiden'], ['Geschlecht', 'gender'], ['Geboren', 'birth'], ['Geburtsort', 'birthPlace'], ['Gestorben', 'death'], ['Sterbeort', 'deathPlace'], ['Verstorben', 'dead'], ['Beruf', 'job'], ['Notizen', 'notes']];
  const REL = ['Elternteil 1', 'Elternteil 2', 'Abstammung', 'Partner', 'Kinder', 'Elternteil 1 ID', 'Elternteil 2 ID', 'Verbindungen (technisch)'];
  // Englische Spaltennamen; beim Einlesen werden beide Sprachen akzeptiert.
  const EN = { Vorname: 'First name', Nachname: 'Last name', Geburtsname: 'Birth name', Geschlecht: 'Gender', Geboren: 'Born', Geburtsort: 'Place of birth', Gestorben: 'Died', Sterbeort: 'Place of death', Verstorben: 'Deceased', Beruf: 'Job', Notizen: 'Notes', 'Elternteil 1': 'Parent 1', 'Elternteil 2': 'Parent 2', Abstammung: 'Parentage', Partner: 'Partners', Kinder: 'Children', 'Elternteil 1 ID': 'Parent 1 ID', 'Elternteil 2 ID': 'Parent 2 ID', 'Verbindungen (technisch)': 'Links (technical)' };
  const DE = Object.fromEntries(Object.entries(EN).map(([de, en]) => [en, de]));
  const nm = (p) => (p ? [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed') : '');
  const q = (v) => { const s = String(v ?? ''); return /[";\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const clean = (s) => String(s || '').replace(/[|/]/g, (c) => (c === '|' ? '%7C' : '%2F'));
  const un = (s) => s.replace(/%7C/g, '|').replace(/%2F/g, '/');

  function toCsv(doc) {
    const P = doc.persons, U = Object.values(doc.unions);
    const rows = [[...COLS.map((c) => c[0]), ...REL].map((h) => tr(h, EN[h] || h))];
    for (const p of Object.values(P).sort((a, b) => nm(a).localeCompare(nm(b), LANG))) {
      const pu = doc.unions[p.parentUnion];
      const mine = U.filter((u) => u.a === p.id || u.b === p.id);
      const pairs = mine.filter((u) => u.b != null);
      const o = (u) => (u.a === p.id ? u.b : u.a);
      const g = { m: tr('männlich', 'male'), f: tr('weiblich', 'female'), d: tr('divers', 'diverse') }[p.gender] || '';
      rows.push([
        ...COLS.map(([, k]) => (k === 'gender' ? g : k === 'dead' ? (p.dead || p.death ? tr('ja', 'yes') : '') : p[k])),
        pu ? nm(P[pu.a]) : '', pu && pu.b != null ? nm(P[pu.b]) : '', pu ? { adopt: tr('adoptiert', 'adopted'), pflege: tr('Pflegekind', 'foster child') }[p.parentType] || tr('leiblich', 'biological') : '',
        pairs.map((u) => nm(P[o(u)]) + (u.date ? ` (${u.date})` : '')).join(', '),
        Object.values(P).filter((c) => mine.some((u) => u.id === c.parentUnion)).map(nm).join(', '),
        pu ? pu.a : '', pu && pu.b != null ? pu.b : '',
        pairs.map((u) => [o(u), u.kind || 'ehe', clean(u.date), clean(u.endDate)].join('|')).join(' / '),
      ]);
    }
    return '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n') + '\r\n';
  }

  function parse(text) {
    text = text.replace(/^\ufeff/, '');
    const head = text.slice(0, text.search(/[\r\n]|$/));
    const sep = [';', ',', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
      else if (c === '"' && !cell) quoted = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function fromCsv(text) {
    const rows = parse(text);
    const h = (rows.shift() || []).map((s) => DE[s.trim()] || s.trim());
    if (!h.includes('Vorname') && !h.includes('Nachname')) throw new Error(tr('Die Spalten Vorname oder Nachname fehlen', 'The columns First name or Last name are missing'));
    const doc = { persons: {}, unions: {}, photos: {}, meta: {} };
    const recs = rows.map((r, i) => { const o = {}; h.forEach((k, j) => (o[k] = r[j] || '')); o.ID = o.ID || 'z' + (i + 1); return o; });
    for (const r of recs) {
      if (doc.persons[r.ID]) throw new Error(tr(`Die ID ${r.ID} kommt doppelt vor`, `The ID ${r.ID} appears twice`));
      const p = { parentUnion: null, photo: null };
      for (const [name, k] of COLS) p[k] = r[name] || '';
      p.gender = { m: 'm', w: 'f', f: 'f', d: 'd' }[(p.gender[0] || '').toLowerCase()] || '';
      p.dead = /^(ja|yes|y|x|1|true)$/i.test(p.dead);
      const t = { a: 'adopt', p: 'pflege', f: 'pflege' }[(r['Abstammung'] || '')[0]?.toLowerCase()]; if (t) p.parentType = t;
      doc.persons[p.id] = p;
    }
    let n = 0;
    const pair = (a, b) => {
      let u = Object.values(doc.unions).find((x) => (x.a === a && x.b === b) || (b != null && x.a === b && x.b === a));
      if (!u) { u = { id: 'u' + (++n), a, b, kind: 'ehe', date: '' }; doc.unions[u.id] = u; }
      return u;
    };
    for (const r of recs) for (const v of (r['Verbindungen (technisch)'] || '').split(' / ').filter(Boolean)) {
      const [o, kind, date, end] = v.split('|');
      if (!doc.persons[o] || o === r.ID) continue;
      const u = pair(r.ID, o); u.kind = kind || 'ehe'; u.date = un(date || ''); if (end) u.endDate = un(end);
    }
    for (const r of recs) {
      const ps = [r['Elternteil 1 ID'], r['Elternteil 2 ID']].filter((x) => x && doc.persons[x] && x !== r.ID);
      if (ps.length) doc.persons[r.ID].parentUnion = pair(ps[0], ps[1] || null).id;
    }
    return doc;
  }
  return { toCsv, fromCsv, parse };
});
