/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Familienbuch: druckfertige A4-Seiten mit Titelblatt, Übersicht, Personen nach Generationen und Namensverzeichnis. */
(function (root) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const LANG = (typeof self !== 'undefined' && self.I18N) ? self.I18N.lang : 'de';
  const TL = root.TreeLayout;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
  const yr = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? m[1] : ''; };
  const CSS = `@page{size:A4 portrait;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#2a2823;font:9.5pt/1.42 -apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:210mm;height:297mm;padding:17mm 17mm 15mm;position:relative;overflow:hidden;break-after:page;background:var(--bg)}.page:last-child{break-after:auto}
body{--bg:#fbf7ec;--line:#d9cfb8;--card:#fffdf8;--mut:#746d5d;--acc:#2f6b5a}body.white{--bg:#fff;--line:#cfcabc;--card:#fff}
h1,h2,h3{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;margin:0;font-weight:600}
.cover{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.cover .in{border:.5mm solid var(--line);outline:.2mm solid var(--line);outline-offset:2mm;position:absolute;inset:14mm;border-radius:3mm}
.cover h1{font-size:38pt;line-height:1.12;max-width:150mm}.cover p{font:italic 14pt Georgia,serif;color:var(--mut);margin:5mm 0 0}.cover .st{display:flex;gap:12mm;margin-top:16mm}.cover .st b{display:block;font:600 24pt Georgia,serif;color:var(--acc)}.cover .st span{color:var(--mut)}.cover .dt{position:absolute;bottom:24mm;color:var(--mut)}
.area{height:254mm;overflow:hidden}.foot{position:absolute;left:17mm;right:17mm;bottom:9mm;display:flex;justify-content:space-between;color:var(--mut);font-size:8pt;border-top:.2mm solid var(--line);padding-top:1.6mm}
h2{font-size:18pt;color:var(--acc);padding:0 0 2.2mm;margin:0 0 4mm;border-bottom:.3mm solid var(--line)}h2 small{font:9pt sans-serif;color:var(--mut);margin-left:3mm}.row+h2{margin-top:6mm}
.row{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-bottom:4mm}.p{background:var(--card);border:.25mm solid var(--line);border-left:1.4mm solid var(--g);border-radius:2mm;padding:3mm;display:grid;grid-template-columns:17mm 1fr;gap:3mm;align-content:start}
.av{width:17mm;height:17mm;border-radius:50%;background:var(--g);color:#fff;display:grid;place-items:center;font:600 13pt Georgia,serif;overflow:hidden}.av img{width:100%;height:100%;object-fit:cover}
.p h3{font-size:12pt;line-height:1.2}.p h3 i{font:normal 8pt sans-serif;color:var(--mut)}.p .nr{float:right;color:var(--mut);font-size:8pt}.p dl{margin:1.2mm 0 0;display:grid;grid-template-columns:auto 1fr;gap:.4mm 2mm;font-size:8.6pt}.p dt{color:var(--mut)}.p dd{margin:0;overflow-wrap:anywhere}.p .no{font-style:italic;font-size:8.4pt;margin-top:1.4mm;white-space:pre-line;overflow-wrap:anywhere}
.ix{columns:3;column-gap:6mm;font-size:8.8pt}.ix div{break-inside:avoid;display:flex;gap:2mm}.ix div span{flex:1}.ix div b{font-weight:400;color:var(--mut)}.ov{text-align:center}.ov svg{max-width:100%;height:auto}`;

  function plan(doc, o) {
    const set = o.focus ? TL.relatedSet(doc, o.focus, { up: o.up, down: o.down, collateral: o.collateral, siblings: true, partners: true }) : null;
    const g = TL.visibleGraph(doc, set);
    const res = TL.layout(g.persons, g.unions);
    const list = g.persons.map((p) => ({ id: p.id, ...res.nodes[p.id] })).sort((a, b) => a.gen - b.gen || a.x - b.x);
    const nr = new Map(list.map((l, i) => [l.id, i + 1]));
    const gens = []; for (const l of list) (gens[l.gen] ??= []).push(l.id);
    return { list, nr, gens: gens.filter(Boolean) };
  }

  function entry(doc, id, nr, o) {
    const p = doc.persons[id], U = Object.values(doc.unions);
    const ref = (x) => (doc.persons[x] ? `${esc(nm(doc.persons[x]))}${nr.has(x) ? ` <span style="color:var(--mut)">(${nr.get(x)})</span>` : ''}` : '');
    const pu = doc.unions[p.parentUnion], mine = U.filter((u) => u.a === id || u.b === id);
    const at = (d, pl) => esc([d, pl].filter(Boolean).join(', '));
    const rows = [];
    const add = (k, v) => { if (v) rows.push(`<dt>${k}</dt><dd>${v}</dd>`); };
    add(tr('geboren', 'born'), at(p.birth, p.birthPlace)); add(tr('gestorben', 'died'), at(p.death, p.deathPlace) || (p.dead ? tr('verstorben', 'deceased') : '')); add(tr('Beruf', 'job'), esc(p.job));
    if (pu) add({ adopt: tr('Adoptiveltern', 'adoptive parents'), pflege: tr('Pflegeeltern', 'foster parents') }[p.parentType] || tr('Eltern', 'parents'), [pu.a, pu.b].filter(Boolean).map(ref).join(tr(' und ', ' and ')));
    for (const u of mine) if (u.b != null) add({ partner: tr('Partnerschaft', 'partner'), verlobt: tr('verlobt mit', 'engaged to') }[u.kind] || tr('verheiratet', 'married'), ref(u.a === id ? u.b : u.a) + (u.date ? `, ${esc(u.date)}` : '') + (u.kind === 'geschieden' ? `, ${tr('geschieden', 'divorced')}${u.endDate ? ' ' + esc(u.endDate) : ''}` : u.kind === 'getrennt' ? `, ${tr('getrennt', 'separated')}${u.endDate ? ' ' + esc(u.endDate) : ''}` : ''));
    const kids = Object.values(doc.persons).filter((c) => mine.some((u) => u.id === c.parentUnion)).sort((a, b) => (TL.dateNum(a.birth) || 0) - (TL.dateNum(b.birth) || 0));
    add(kids.length === 1 ? tr('Kind', 'child') : tr('Kinder', 'children'), kids.map((k) => ref(k.id)).join(', '));
    const img = p.photo && doc.photos[p.photo], c = { m: '#4f7fb0', f: '#b95f78', d: '#8a70b5' }[p.gender] || '#9c9686';
    const note = o.notes && p.notes ? (p.notes.length > 700 ? p.notes.slice(0, 700) + ' …' : p.notes) : '';
    return `<div class="p" style="--g:${c}"><div class="av">${img ? `<img src="${img}" alt="">` : esc((((p.first || '')[0] || '') + ((p.last || '')[0] || '')).toUpperCase() || '?')}</div><div><span class="nr">${nr.get(id)}</span><h3>${esc(nm(p))}${p.maiden && p.maiden !== p.last ? ` <i>${tr('geb.', 'née')} ${esc(p.maiden)}</i>` : ''}</h3><dl>${rows.join('')}</dl>${note ? `<div class="no">${esc(note)}</div>` : ''}</div></div>`;
  }

  /** Baut die Seiten im übergebenen Dokument auf (misst dabei echte Höhen). Liefert {pages, persons}. */
  function render(d, doc, o) {
    const { nr, gens, list } = plan(doc, o);
    d.open(); d.write(`<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>${CSS}</style></head><body class="${o.theme === 'white' ? 'white' : ''}"></body></html>`); d.close();
    const body = d.body; let no = 0;
    const page = (cls) => { const e = d.createElement('div'); e.className = 'page ' + (cls || ''); body.appendChild(e); no++; if (cls === 'cover') return e; e.innerHTML = `<div class="area"></div><div class="foot"><span>${esc(o.title)}</span><span>${tr('Seite', 'Page')} ${no}</span></div>`; return e.firstChild; };
    const years = list.map((l) => +yr(doc.persons[l.id].birth)).filter(Boolean);
    page('cover').innerHTML = `<div class="in"></div><h1>${esc(o.title)}</h1>${o.sub ? `<p>${esc(o.sub)}</p>` : ''}<div class="st"><div><b>${list.length}</b><span>${tr('Personen', 'people')}</span></div><div><b>${gens.length}</b><span>${tr('Generationen', 'generations')}</span></div>${years.length ? `<div><b>${Math.min(...years)}</b><span>${tr('frühestes Geburtsjahr', 'earliest birth year')}</span></div>` : ''}</div><div class="dt">${tr('Stand', 'As of')} ${new Date().toLocaleDateString(tr('de-DE', 'en-GB'))}</div>`;
    let overview = false;
    try {
      const pic = root.Poster.build(doc, o.focus || null, { up: o.up ?? 99, down: o.down ?? 99, siblings: true, collateral: o.collateral, size: 'A4', orient: 'auto', theme: o.theme === 'white' ? 'white' : 'paper', bare: true });
      if (pic.minPt >= 4) { overview = true; const a = page(); a.innerHTML = `<h2>${tr('Übersicht', 'Overview')}</h2><div class="ov">${pic.svg}</div>`; const s = a.querySelector('svg'), vb = s.viewBox.baseVal, k = Math.min(176 / vb.width, 232 / vb.height); s.setAttribute('width', vb.width * k + 'mm'); s.setAttribute('height', vb.height * k + 'mm'); }
    } catch { /* ohne Übersicht */ }
    const where = new Map(); let area = page(); const full = () => area.scrollHeight > area.clientHeight + 1;
    gens.forEach((ids, gi) => {
      const mk = () => { const h = d.createElement('h2'); h.innerHTML = `${tr(`${gi + 1}. Generation`, `Generation ${gi + 1}`)} <small>${ids.length} ${ids.length === 1 ? tr('Person', 'person') : tr('Personen', 'people')}</small>`; return h; };
      let head = mk(); area.appendChild(head);
      for (let i = 0; i < ids.length; i += 2) {
        const r = d.createElement('div'); r.className = 'row'; r.innerHTML = ids.slice(i, i + 2).map((id) => entry(doc, id, nr, o)).join('');
        area.appendChild(r);
        if (full() && area.children.length > (head ? 2 : 1)) { r.remove(); if (head) head.remove(); area = page(); if (head) area.appendChild(mk()); area.appendChild(r); }
        head = null; for (const id of ids.slice(i, i + 2)) where.set(id, no);
      }
    });
    const names = list.map((l) => l.id).sort((a, b) => { const x = doc.persons[a], y = doc.persons[b]; return (x.last || '').localeCompare(y.last || '', LANG) || (x.first || '').localeCompare(y.first || '', LANG); });
    const PER = 150;
    for (let i = 0; i < names.length; i += PER) { const a = page(); a.innerHTML = `<h2>${tr('Namensverzeichnis', 'Index of names')}</h2><div class="ix">${names.slice(i, i + PER).map((id) => { const p = doc.persons[id]; return `<div><span>${esc([p.last, p.first].filter(Boolean).join(', ') || tr('Unbenannt', 'Unnamed'))}${yr(p.birth) ? ' <b>* ' + yr(p.birth) + '</b>' : ''}</span>${where.get(id)}</div>`; }).join('')}</div>`; }
    return { pages: no, persons: list.length, overview };
  }
  root.Book = { render };
})(self);
