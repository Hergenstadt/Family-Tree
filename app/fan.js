/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Ahnenfächer: Halbkreis mit einer Person in der Mitte und ihren Vorfahren in Ringen. */
(function (root) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const LANG = (typeof self !== 'undefined' && self.I18N) ? self.I18N.lang : 'de';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yr = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? m[1] : ''; };
  const nm = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
  const FILL = { m: '#4f7fb0', f: '#b95f78', d: '#8a70b5', '': '#9c9686' };
  const cut = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s);
  function span(p) { const b = yr(p.birth), d = yr(p.death); return b && d ? `${b} – ${d}` : b ? `* ${b}${p.dead ? ' †' : ''}` : d ? `† ${d}` : p.dead ? '†' : ''; }

  function parentsOf(doc, id) {
    const u = id && doc.unions[(doc.persons[id] || {}).parentUnion];
    if (!u) return [null, null];
    const [a, b] = [u.a, u.b ?? null], g = (x) => (x && doc.persons[x] ? doc.persons[x].gender : '');
    if (g(a) === 'f' && g(b) !== 'f') return [b, a];
    if (g(b) === 'm' && g(a) !== 'm') return [b, a];
    return [a, b];
  }
  function depth(doc, id) {
    let d = 0, row = [id], seen = new Set(row);
    while (d < 12) { const n = []; for (const x of row) for (const p of parentsOf(doc, x)) if (p && !seen.has(p)) { seen.add(p); n.push(p); } if (!n.length) break; row = n; d++; }
    return d;
  }

  /** T: {ink, muted, line, card, bg}; liefert {inner, w, h, minFont, persons, gens} */
  function draw(doc, focus, gens, T, serif, sans) {
    gens = Math.max(1, Math.min(gens, Math.max(1, depth(doc, focus)), 8));
    const R0 = 105, sweep = 200, start = 270 - sweep / 2;
    const rw = (g) => (g <= 3 ? 104 : 150);
    const radii = [R0]; for (let g = 1; g <= gens; g++) radii.push(radii[g - 1] + rw(g));
    const R = radii[gens], cx = R + 12, cy = R + 12;
    const pt = (r, a) => { const t = (a * Math.PI) / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; };
    const f = (n) => Math.round(n * 10) / 10;
    let s = '', defs = '', minFont = 99, count = 1, row = [focus];
    for (let g = 1; g <= gens; g++) {
      const next = []; for (const x of row) next.push(...(x ? parentsOf(doc, x) : [null, null]));
      row = next;
      const step = sweep / row.length, r0 = radii[g - 1], r1 = radii[g], rm = (r0 + r1) / 2;
      row.forEach((id, i) => {
        const a0 = start + i * step, a1 = a0 + step, [x0, y0] = pt(r0, a0), [x1, y1] = pt(r1, a0), [x2, y2] = pt(r1, a1), [x3, y3] = pt(r0, a1);
        const p = id && doc.persons[id], c = p ? FILL[p.gender || ''] || FILL[''] : T.line;
        s += `<path ${p ? `data-id="${id}" class="fan"` : ''} d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}A${f(r1)} ${f(r1)} 0 ${step > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${f(r0)} ${f(r0)} 0 ${step > 180 ? 1 : 0} 0 ${f(x0)} ${f(y0)}Z" fill="${c}" fill-opacity="${p ? 0.2 - g * 0.012 : 0.05}" stroke="${T.line}" stroke-width="1.4"/>`;
        if (!p) return;
        count++;
        const mid = (a0 + a1) / 2, arc = (step * Math.PI * rm) / 180;
        const along = g <= 3 && arc > 120;
        if (along) {
          const line = (txt, r, size, w, col) => {
            const k = `fp${g}_${i}_${Math.round(r)}`, [px, py] = pt(r, a0 + 1), [qx, qy] = pt(r, a1 - 1);
            defs += `<path id="${k}" d="M${f(px)} ${f(py)}A${f(r)} ${f(r)} 0 ${step > 180 ? 1 : 0} 1 ${f(qx)} ${f(qy)}"/>`;
            const n = Math.floor(((step * Math.PI * r) / 180 - 12) / (size * 0.53));
            minFont = Math.min(minFont, size);
            s += `<text pointer-events="none" font-family="${size > 14 ? serif : sans}" font-size="${size}" font-weight="${w}" fill="${col}" text-anchor="middle"><textPath href="#${k}" startOffset="50%">${esc(cut(txt, n))}</textPath></text>`;
          };
          line(p.first || nm(p), rm + 16, 18, 700, T.ink); if (p.first && p.last) line(p.last, rm - 5, 17, 400, T.ink); if (span(p)) line(span(p), rm - 26, 12.5, 400, T.muted);
        } else {
          const [tx, ty] = pt(rm, mid); let rot = mid; const m = ((mid % 360) + 360) % 360; if (m > 90 && m < 270) rot += 180;
          const size = Math.max(5, Math.min(15, arc / 2.7)); minFont = Math.min(minFont, size * 0.86);
          const n = Math.floor((r1 - r0 - 10) / (size * 0.53)), two = arc > size * 2.3 && span(p);
          s += `<g pointer-events="none" transform="translate(${f(tx)} ${f(ty)}) rotate(${f(rot)})" text-anchor="middle"><text y="${two ? -1 : size * 0.35}" font-family="${serif}" font-size="${f(size)}" font-weight="600" fill="${T.ink}">${esc(cut(nm(p), n))}</text>${two ? `<text y="${f(size * 1.02)}" font-family="${sans}" font-size="${f(size * 0.86)}" fill="${T.muted}">${esc(span(p))}</text>` : ''}</g>`;
        }
      });
    }
    const p = doc.persons[focus], col = FILL[p.gender || ''] || FILL[''], img = p.photo && doc.photos[p.photo];
    defs += `<clipPath id="fanav"><circle cx="${cx}" cy="${cy - 34}" r="36"/></clipPath>`;
    s += `<circle data-id="${focus}" class="fan" cx="${cx}" cy="${cy}" r="${R0 - 5}" fill="${T.card}" stroke="${col}" stroke-width="4"/>`;
    s += img ? `<image pointer-events="none" href="${img}" x="${cx - 36}" y="${cy - 70}" width="72" height="72" preserveAspectRatio="xMidYMid slice" clip-path="url(#fanav)"/>` : '';
    const y = img ? cy + 26 : cy - 4;
    s += `<g pointer-events="none" text-anchor="middle"><text x="${cx}" y="${y}" font-family="${serif}" font-size="21" font-weight="700" fill="${T.ink}">${esc(cut(p.first || nm(p), 15))}</text><text x="${cx}" y="${y + 21}" font-family="${serif}" font-size="18" fill="${T.ink}">${esc(cut(p.last || '', 17))}</text><text x="${cx}" y="${y + 40}" font-family="${sans}" font-size="13" fill="${T.muted}">${esc(span(p))}</text></g>`;
    return { inner: `<defs>${defs}</defs>${s}`, w: 2 * cx, h: cy + Math.max(R0 + 4, R * Math.sin(((sweep / 2 - 90) * Math.PI) / 180) + 12), minFont, persons: count, gens };
  }
  root.Fan = { draw, depth, parentsOf };
})(self);
