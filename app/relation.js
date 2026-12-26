/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Verwandtschaftsrechner: bestimmt, was Person B für Person A ist (Blutsverwandtschaft, Halb-, Stief-, angeheiratet, Partner). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Relation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const I = typeof self !== 'undefined' && self.I18N;
  const tr = I ? I.tr : (de) => de;
  const isEn = !!I && I.lang === 'en';
  const gen = (p, m, f, n) => (p && p.gender === 'm' ? m : p && p.gender === 'f' ? f : n);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const isActive = (u) => ['ehe', 'partner', 'verlobt', undefined, null, ''].includes(u.kind);

  function anc(doc, id) {
    const res = new Map([[id, { d: 0, adopt: false }]]);
    let q = [id];
    while (q.length) {
      const nx = [];
      for (const x of q) {
        const p = doc.persons[x];
        const u = p && doc.unions[p.parentUnion];
        if (!u) continue;
        const ad = !!(p.parentType && p.parentType !== 'bio');
        for (const par of [u.a, u.b]) {
          if (par == null || !doc.persons[par]) continue;
          const d = res.get(x).d + 1;
          if (!res.has(par) || res.get(par).d > d) { res.set(par, { d, adopt: res.get(x).adopt || ad }); nx.push(par); }
        }
      }
      q = nx;
    }
    return res;
  }
  const unionsOf = (doc, id) => Object.values(doc.unions).filter((u) => u.a === id || u.b === id);
  const otherOf = (u, id) => (u.a === id ? u.b : u.a);
  const arePartners = (doc, x, y) => Object.values(doc.unions).some((u) => (u.a === x && u.b === y) || (u.a === y && u.b === x));

  const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  function labelEn(i, j, B, full) {
    const half = !full && i > 0 && j > 0 ? 'half-' : '';
    const greats = (n) => (n <= 3 ? 'great-'.repeat(n) : `${ordinal(n)} great-`);
    if (i === 0) return j === 1 ? gen(B, 'son', 'daughter', 'child') : greats(j - 2) + gen(B, 'grandson', 'granddaughter', 'grandchild');
    if (j === 0) return i === 1 ? gen(B, 'father', 'mother', 'parent') : greats(i - 2) + gen(B, 'grandfather', 'grandmother', 'grandparent');
    if (i === 1 && j === 1) return half + gen(B, 'brother', 'sister', 'sibling');
    if (i === 1) return (j === 2 ? half : greats(j - 2)) + gen(B, 'nephew', 'niece', 'nephew/niece');
    if (j === 1) return (i === 2 ? half : greats(i - 2)) + gen(B, 'uncle', 'aunt', 'uncle/aunt');
    const k = Math.min(i, j) - 1, r = Math.abs(i - j);
    return `${half}${ordinal(k)} cousin` + (r ? ` ${r === 1 ? 'once' : r === 2 ? 'twice' : r + ' times'} removed` : '');
  }

  function labelFor(i, j, B, full) {
    if (isEn) return labelEn(i, j, B, full);
    const half = !full && i > 0 && j > 0 ? 'Halb' : '';
    const hl = (s) => (half ? half + s.charAt(0).toLowerCase() + s.slice(1) : s);
    if (i === 0) {
      if (j === 1) return gen(B, 'Sohn', 'Tochter', 'Kind');
      if (j === 2) return gen(B, 'Enkel', 'Enkelin', 'Enkelkind');
      if (j <= 5) return cap('ur'.repeat(j - 2) + gen(B, 'enkel', 'enkelin', 'enkelkind'));
      return `Nachkomme (${j}. Generation)`;
    }
    if (j === 0) {
      if (i === 1) return gen(B, 'Vater', 'Mutter', 'Elternteil');
      if (i === 2) return gen(B, 'Großvater', 'Großmutter', 'Großelternteil');
      if (i <= 5) return cap('ur'.repeat(i - 2) + gen(B, 'großvater', 'großmutter', 'großelternteil'));
      return `Vorfahre (${i}. Generation)`;
    }
    if (i === 1 && j === 1) return hl(gen(B, 'Bruder', 'Schwester', 'Geschwister'));
    if (i === 1) {
      if (j === 2) return hl(gen(B, 'Neffe', 'Nichte', 'Neffe/Nichte'));
      if (j === 3) return gen(B, 'Großneffe', 'Großnichte', 'Großneffe/-nichte');
      return cap('ur'.repeat(j - 3) + gen(B, 'großneffe', 'großnichte', 'großneffe/-nichte'));
    }
    if (j === 1) {
      if (i === 2) return hl(gen(B, 'Onkel', 'Tante', 'Onkel/Tante'));
      if (i === 3) return gen(B, 'Großonkel', 'Großtante', 'Großonkel/-tante');
      return cap('ur'.repeat(i - 3) + gen(B, 'großonkel', 'großtante', 'großonkel/-tante'));
    }
    const k = Math.min(i, j) - 1, r = Math.abs(i - j);
    let s = hl(gen(B, 'Cousin', 'Cousine', 'Cousin/Cousine')) + ` ${k}. Grades`;
    if (r) s += ` (${r} Generation${r > 1 ? 'en' : ''} versetzt)`;
    return s;
  }

  /** Blutsverwandtschaft: Liste von {i,j,full,common,label,degree,line,adopt} */
  function blood(doc, a, b) {
    if (a === b) return [];
    const A = anc(doc, a), B = anc(doc, b);
    let cas = [];
    for (const [id, x] of A) if (B.has(id)) cas.push({ id, i: x.d, j: B.get(id).d, adopt: x.adopt || B.get(id).adopt });
    if (!cas.length) return [];
    const dominated = (c) => cas.some((o) => o !== c && anc(doc, o.id).has(c.id));
    cas = cas.filter((c) => !dominated(c));
    const groups = new Map();
    for (const c of cas) { const k = c.i + '-' + c.j; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    const out = [];
    for (const list of groups.values()) {
      const used = new Set();
      const pairs = [];
      for (const c of list) {
        if (used.has(c.id)) continue;
        const mate = list.find((o) => o !== c && !used.has(o.id) && arePartners(doc, c.id, o.id));
        used.add(c.id);
        if (mate) { used.add(mate.id); pairs.push({ ids: [c.id, mate.id], full: true, adopt: c.adopt || mate.adopt }); } else pairs.push({ ids: [c.id], full: false, adopt: c.adopt });
      }
      const { i, j } = list[0];
      const sameU = doc.persons[a].parentUnion && doc.persons[a].parentUnion === doc.persons[b].parentUnion;
      for (const g of pairs) {
        const full = g.full || i === 0 || j === 0 || (i === 1 && j === 1 && sameU);
        out.push({ i, j, full, common: g.ids, adopt: g.adopt, label: labelFor(i, j, doc.persons[b], full), degree: i + j, line: i === 0 || j === 0 ? tr('gerade Linie', 'direct line') : tr('Seitenlinie', 'collateral line') });
      }
    }
    // doppelte Beschriftungen zusammenfassen
    const seen = new Set();
    return out.sort((x, y) => x.degree - y.degree).filter((x) => (seen.has(x.label) ? false : seen.add(x.label)));
  }

  function partnerLabel(u, B) {
    const k = u.kind || 'ehe';
    if (k === 'ehe') return tr(gen(B, 'Ehemann', 'Ehefrau', 'Ehepartner'), gen(B, 'husband', 'wife', 'spouse'));
    if (k === 'verlobt') return tr(gen(B, 'Verlobter', 'Verlobte', 'Verlobte/r'), gen(B, 'fiancé', 'fiancée', 'fiancé(e)'));
    if (k === 'partner') return tr(gen(B, 'Partner', 'Partnerin', 'Partner/in'), gen(B, 'partner', 'partner', 'partner'));
    if (k === 'geschieden') return tr('Ex-', 'ex-') + tr(gen(B, 'Ehemann', 'Ehefrau', 'Ehepartner'), gen(B, 'husband', 'wife', 'spouse')) + tr(' (geschieden)', ' (divorced)');
    if (k === 'getrennt') return tr('Ex-', 'ex-') + tr(gen(B, 'Partner', 'Partnerin', 'Partner/in'), gen(B, 'partner', 'partner', 'partner')) + tr(' (getrennt)', ' (separated)');
    if (k === 'verwitwet') return tr(gen(B, 'Ehemann', 'Ehefrau', 'Ehepartner'), gen(B, 'husband', 'wife', 'spouse')) + tr(' (verwitwet)', ' (widowed)');
    return tr(gen(B, 'Partner', 'Partnerin', 'Partner/in'), gen(B, 'partner', 'partner', 'partner'));
  }

  /** Was ist B für A? → { items:[{group,label,degree?,line?,common?,note?}] } */
  function relate(doc, a, b) {
    const items = [];
    const A = doc.persons[a], B = doc.persons[b];
    if (!A || !B || a === b) return { items };
    for (const u of unionsOf(doc, a)) if (otherOf(u, a) === b) items.push({ group: 'Partner', label: partnerLabel(u, B), union: u.id });
    for (const r of blood(doc, a, b)) items.push({ group: 'Blutsverwandt', ...r, note: r.adopt ? tr('über Adoption/Pflege', 'through adoption/foster care') : '' });
    if (items.length) return { items };

    // Stiefgeschwister: Eltern von A und B sind (in anderer Verbindung) ein Paar
    const pa = A.parentUnion && doc.unions[A.parentUnion], pb = B.parentUnion && doc.unions[B.parentUnion];
    if (pa && pb && pa.id !== pb.id) {
      for (const x of [pa.a, pa.b]) for (const y of [pb.a, pb.b]) if (x != null && y != null && arePartners(doc, x, y)) { items.push({ group: 'Stief', label: tr(gen(B, 'Stiefbruder', 'Stiefschwester', 'Stiefgeschwister'), gen(B, 'stepbrother', 'stepsister', 'stepsibling')) }); break; }
    }
    // Eigener Partner ist mit B verwandt
    for (const u of unionsOf(doc, a)) {
      const P = otherOf(u, a); if (P == null) continue;
      const ex = ['geschieden', 'getrennt'].includes(u.kind) ? tr('Ex-', 'ex-') : '';
      for (const r of blood(doc, P, b)) {
        let label;
        if (r.i === 1 && r.j === 0) label = tr(gen(B, 'Schwiegervater', 'Schwiegermutter', 'Schwiegereltern'), gen(B, 'father-in-law', 'mother-in-law', 'parent-in-law'));
        else if (r.i === 1 && r.j === 1) label = tr(gen(B, 'Schwager', 'Schwägerin', 'Schwager/Schwägerin'), gen(B, 'brother-in-law', 'sister-in-law', 'sibling-in-law'));
        else if (r.i === 0 && r.j === 1) label = tr(gen(B, 'Stiefsohn', 'Stieftochter', 'Stiefkind'), gen(B, 'stepson', 'stepdaughter', 'stepchild'));
        else label = r.label + tr(' (angeheiratet)', ' (by marriage)');
        items.push({ group: 'Angeheiratet', label: ex ? ex + label : label });
      }
    }
    // Partner von B ist mit A verwandt
    for (const u of unionsOf(doc, b)) {
      const Q = otherOf(u, b); if (Q == null) continue;
      const ex = ['geschieden', 'getrennt'].includes(u.kind) ? tr('Ex-', 'ex-') : '';
      for (const r of blood(doc, a, Q)) {
        let label;
        if (r.i === 0 && r.j === 1) label = tr(gen(B, 'Schwiegersohn', 'Schwiegertochter', 'Schwiegerkind'), gen(B, 'son-in-law', 'daughter-in-law', 'child-in-law'));
        else if (r.i === 1 && r.j === 1) label = tr(gen(B, 'Schwager', 'Schwägerin', 'Schwager/Schwägerin'), gen(B, 'brother-in-law', 'sister-in-law', 'sibling-in-law'));
        else if (r.i === 1 && r.j === 0) label = tr(gen(B, 'Stiefvater', 'Stiefmutter', 'Stiefelternteil'), gen(B, 'stepfather', 'stepmother', 'step-parent'));
        else if ((r.i === 2 && r.j === 1) || (r.i === 1 && r.j === 2)) label = labelFor(r.i, r.j, B, r.full) + tr(' (angeheiratet)', ' (by marriage)');
        else label = tr(gen(B, 'Ehemann', 'Ehefrau', 'Partner/in'), gen(B, 'husband', 'wife', 'partner')) + tr(' von ', ' of the ') + labelFor(r.i, r.j, doc.persons[Q], r.full);
        items.push({ group: 'Angeheiratet', label: ex ? ex + label : label });
      }
    }
    const seen = new Set();
    return { items: items.filter((x) => (seen.has(x.label) ? false : seen.add(x.label))) };
  }

  const genitive = (n) => (/[sßxz]$/i.test(n) ? n + '’' : n + 's');
  function sentence(doc, a, b, label) {
    const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
    const A = doc.persons[a], B = doc.persons[b];
    return tr(`${nm(B)} ist ${genitive(nm(A))} ${label}.`, `${nm(B)} is ${nm(A)}’s ${label}.`);
  }
  function short(doc, a, b) { const r = relate(doc, a, b).items[0]; return r ? r.label.charAt(0).toUpperCase() + r.label.slice(1) : ''; }

  return { relate, blood, sentence, short, labelFor };
});
