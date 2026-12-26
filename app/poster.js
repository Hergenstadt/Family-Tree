/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Poster-Export: baut aus dem Stammbaum einer Person eine druckfertige Grafik (SVG) für A4/A3. */
(function (root) {
  'use strict';
  const tr = (typeof self !== 'undefined' && self.I18N) ? self.I18N.tr : (de) => de;
  const LANG = (typeof self !== 'undefined' && self.I18N) ? self.I18N.lang : 'de';
  const TL = root.TreeLayout;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif";
  const SANS = "-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif";
  const THEMES = {
    paper: { bg: '#f6f0e2', ink: '#2a2823', muted: '#7b7566', line: '#8c8068', card: '#fffdf8', cardStroke: '#d9cfb8', frame: '#b9a982', accent: '#2f6b5a' },
    white: { bg: '#ffffff', ink: '#1c1c1a', muted: '#6e6a5e', line: '#777164', card: '#ffffff', cardStroke: '#c9c3b2', frame: '#bdb6a2', accent: '#2f6b5a' },
  };
  const GC = { m: '#4f7fb0', f: '#b95f78', d: '#8a70b5', '': '#9c9686' };
  const yr = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? m[1] : (s || '').trim(); };
  const nameOf = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  function span(p) {
    const b = yr(p.birth), d = yr(p.death), dead = !!(p.death || p.dead);
    if (b && d) return `${b} – ${d}`;
    if (b) return dead ? `${b} – †` : `* ${b}`;
    if (d) return `† ${d}`;
    return dead ? '†' : '';
  }

  /** o: {up, down, siblings, collateral, size:'A4'|'A3', orient:'auto'|'land'|'port', theme, title, sub} */
  function build(doc, focus, o) {
    const T = THEMES[o.theme] || THEMES.paper;
    const fan = o.kind === 'fan' && focus ? root.Fan.draw(doc, focus, o.up || 1, { ink: T.ink, muted: T.muted, line: T.line, card: T.card, bg: T.bg }, SERIF, SANS) : null;
    const set = !focus ? null : fan ? new Set() : TL.relatedSet(doc, focus, { up: o.up, down: o.down, siblings: o.siblings, collateral: o.collateral, partners: true });
    const g = TL.visibleGraph(doc, set);
    const res = TL.layout(g.persons, g.unions);
    const nodes = res.nodes;
    const edges = TL.routeEdges(nodes, g.persons, g.unions, { vias: res.vias });
    const W = TL.DEFAULTS.cardW, H = TL.DEFAULTS.cardH;
    let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0;
    for (const n of Object.values(nodes)) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + W); maxY = Math.max(maxY, n.y + H); }
    if (!isFinite(minX)) { minX = minY = 0; }
    minY -= fan ? 0 : 30; // Platz für Partnerbögen
    if (fan) { minX = minY = 0; maxX = fan.w; maxY = fan.h; }
    const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
    const dims = o.size === 'A3' ? [297, 420] : [210, 297];
    const M = 56, TH = 190, FH = 70; // Einheiten = 0,25 mm
    const layoutFor = (land) => {
      const PW = (land ? dims[1] : dims[0]) * 4, PH = (land ? dims[0] : dims[1]) * 4;
      const aw = PW - 2 * (M + 24), ah = PH - 2 * M - TH - FH - 30;
      return { PW, PH, aw, ah, s: Math.min(aw / bw, ah / bh, 1.5), land };
    };
    const a = layoutFor(true), b = layoutFor(false);
    const L = o.orient === 'land' ? a : o.orient === 'port' ? b : a.s >= b.s ? a : b;
    const { PW, PH, s } = L;
    const tx = (PW - bw * s) / 2, ty = M + TH + 15 + Math.max(0, (L.ah - bh * s) / 2);
    const minPt = (fan ? fan.minFont : 11) * s * 0.7087;

    let defs = `<clipPath id="cc"><rect x="0" y="0" width="${W}" height="${H}" rx="14"/></clipPath><clipPath id="av"><circle cx="43" cy="46" r="29"/></clipPath><clipPath id="tx"><rect x="82" y="0" width="${W - 86}" height="${H}"/></clipPath>`;
    let lines = '';
    for (const e of edges.paths) {
      const u = doc.unions[e.unionId];
      if (e.kind === 'partner') {
        const k = u.kind || 'ehe';
        const dash = k === 'partner' || k === 'verlobt' ? ' stroke-dasharray="3 7"' : k === 'geschieden' || k === 'getrennt' ? ' stroke-dasharray="11 8"' : '';
        lines += `<path d="${e.d}" fill="none" stroke="${T.line}" stroke-width="3" stroke-linecap="round"${dash}/>`;
      } else {
        const pt = doc.persons[e.childId] && doc.persons[e.childId].parentType;
        lines += `<path d="${e.d}" fill="none" stroke="${T.line}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${pt && pt !== 'bio' ? ' stroke-dasharray="2 7"' : ''}/>`;
      }
    }
    for (const d of edges.dots) { const u = doc.unions[d.unionId]; const sy = !u.kind || u.kind === 'ehe' || u.kind === 'geschieden' || u.kind === 'verwitwet' ? '⚭' : u.kind === 'verlobt' ? '○' : '♡'; if (u.date) lines += `<text x="${d.x}" y="${d.y - 11}" text-anchor="middle" font-family="${SANS}" font-size="11" font-weight="600" fill="${T.muted}">${sy} ${esc(yr(u.date))}</text>`; if (u.endDate) lines += `<text x="${d.x}" y="${d.y + 21}" text-anchor="middle" font-family="${SANS}" font-size="11" font-weight="600" fill="${T.muted}">${u.kind === 'verwitwet' ? '†' : '⚮'} ${esc(yr(u.endDate))}</text>`; lines += `<circle cx="${d.x}" cy="${d.y}" r="${!u.kind || u.kind === 'ehe' || u.kind === 'verwitwet' ? 6.5 : 5}" fill="${T.bg}" stroke="${T.line}" stroke-width="2.4"/>`; }

    let cards = '';
    for (const gp of g.persons) {
      const p = doc.persons[gp.id], n = nodes[gp.id];
      const gc = GC[p.gender || ''] || GC[''];
      const img = p.photo && doc.photos[p.photo];
      const dead = !!(p.death || p.dead);
      const ini = (((p.first || '')[0] || '') + ((p.last || '')[0] || '')).toUpperCase() || '?';
      const isF = gp.id === focus;
      cards += `<g transform="translate(${n.x},${n.y})"><rect width="${W}" height="${H}" rx="14" fill="${T.card}" stroke="${isF ? T.accent : T.cardStroke}" stroke-width="${isF ? 3.5 : 1.4}"/><g clip-path="url(#cc)"><rect width="6" height="${H}" fill="${gc}"/></g>`;
      cards += `<circle cx="43" cy="46" r="31" fill="none" stroke="${gc}" stroke-width="2.4"/>`;
      cards += img ? `<image href="${img}" x="14" y="17" width="58" height="58" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"${dead ? ' style="filter:grayscale(.6)"' : ''}/>` : `<circle cx="43" cy="46" r="29" fill="${gc}" opacity="${dead ? 0.7 : 1}"/><text x="43" y="55" text-anchor="middle" font-family="${SERIF}" font-size="22" font-weight="600" fill="#fff">${esc(ini)}</text>`;
      cards += `<g clip-path="url(#tx)" font-family="${SERIF}" fill="${T.ink}">`;
      cards += `<text x="84" y="32" font-size="15" font-weight="700">${esc(cut(p.first || (p.last ? '' : tr('Unbenannt', 'Unnamed')), 13))}</text>`;
      cards += `<text x="84" y="49" font-size="15">${esc(cut(p.last || '', 14))}</text>`;
      cards += `<text x="84" y="67" font-size="12" font-family="${SANS}" fill="${T.muted}">${esc(span(p))}</text>`;
      const place = p.birthPlace || p.job || '';
      if (place) cards += `<text x="84" y="82" font-size="11" font-family="${SANS}" fill="${T.muted}" opacity=".85">${esc(cut(place, 17))}</text>`;
      cards += `</g></g>`;
    }

    if (fan) { lines = fan.inner; cards = ''; }
    if (o.bare) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX - 6} ${minY} ${bw + 12} ${bh + 36}"><defs>${defs}</defs>${lines}${cards}</svg>`, minPt: 11 * Math.min((176 * 2.8346) / (bw + 12), (232 * 2.8346) / (bh + 36)), persons: g.persons.length };

    // Kopf, Rahmen, Fuß
    const frame = `<rect x="${M - 18}" y="${M - 18}" width="${PW - 2 * (M - 18)}" height="${PH - 2 * (M - 18)}" rx="10" fill="none" stroke="${T.frame}" stroke-width="2"/><rect x="${M - 8}" y="${M - 8}" width="${PW - 2 * (M - 8)}" height="${PH - 2 * (M - 8)}" rx="6" fill="none" stroke="${T.frame}" stroke-width="0.8"/>`;
    const tsize = Math.min(78, Math.max(40, (PW - 2 * M) / Math.max(10, o.title.length) * 1.5));
    const head = `<text x="${PW / 2}" y="${M + 72}" text-anchor="middle" font-family="${SERIF}" font-size="${tsize}" font-weight="600" fill="${T.ink}">${esc(o.title)}</text>` +
      (o.sub ? `<text x="${PW / 2}" y="${M + 72 + 40}" text-anchor="middle" font-family="${SERIF}" font-size="26" font-style="italic" fill="${T.muted}">${esc(o.sub)}</text>` : '') +
      `<g stroke="${T.frame}" stroke-width="1.6"><line x1="${PW / 2 - 150}" y1="${M + TH - 20}" x2="${PW / 2 - 14}" y2="${M + TH - 20}"/><line x1="${PW / 2 + 14}" y1="${M + TH - 20}" x2="${PW / 2 + 150}" y2="${M + TH - 20}"/></g><circle cx="${PW / 2}" cy="${M + TH - 20}" r="5" fill="${T.accent}"/>`;
    const fy = PH - M - 40;
    const leg = (x, dash, sw, label) => `<line x1="${x}" y1="${fy - 5}" x2="${x + 46}" y2="${fy - 5}" stroke="${T.line}" stroke-width="${sw}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/><text x="${x + 54}" y="${fy}" font-family="${SANS}" font-size="15" fill="${T.muted}">${label}</text>`;
    const dot = (x, c, label) => `<circle cx="${x}" cy="${fy - 5}" r="6" fill="${c}"/><text x="${x + 12}" y="${fy}" font-family="${SANS}" font-size="15" fill="${T.muted}">${label}</text>`;
    const today = new Date().toLocaleDateString(tr('de-DE', 'en-GB'));
    const foot = (fan ? '' : leg(M + 10, '', 3, tr('Ehe', 'Marriage')) + leg(M + 120, '3 7', 3, tr('Partnerschaft', 'Partnership')) + leg(M + 290, '11 8', 3, tr('geschieden/getrennt', 'divorced/separated')) + leg(M + 520, '2 7', 2.2, tr('Adoption/Pflege', 'Adoption/foster'))) +
      `<text x="${PW / 2}" y="${fy + 20}" text-anchor="middle" font-family="${SANS}" font-size="14" fill="${T.muted}">${esc(doc.meta.name || tr('Stammbaum', 'Family tree'))} · ${tr('erstellt am', 'created')} ${today}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${PW / 4}mm" height="${PH / 4}mm" viewBox="0 0 ${PW} ${PH}"><defs>${defs}</defs><rect width="${PW}" height="${PH}" fill="${T.bg}"/>${frame}${head}<g transform="translate(${tx},${ty}) scale(${s}) translate(${-minX},${-minY})">${lines}${cards}</g>${foot}</svg>`;
    return { svg, PW, PH, land: L.land, persons: fan ? fan.persons : g.persons.length, minPt, rows: fan ? fan.gens + 1 : res.rows, mm: [PW / 4, PH / 4] };
  }
  root.Poster = { build, THEMES };
})(typeof self !== 'undefined' ? self : this);
