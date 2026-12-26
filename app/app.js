/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
(() => {
'use strict';
const TL = TreeLayout;
const { tr, locale: LOC, lang: LANG } = I18N;
const CW = TL.DEFAULTS.cardW, CH = TL.DEFAULTS.cardH;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

/* ================= Daten ================= */
let doc = emptyDoc();
function emptyDoc() { return { persons: {}, unions: {}, photos: {}, meta: { name: tr('Unser Stammbaum', 'Our family tree') } }; }
const view = { showRel: false, mode: 'all', kind: 'family', focus: null, up: 99, down: 99, collateral: false, layout: 'auto', list: false, folds: [], sort: 'last', desc: false, q: '' };
let selected = null;
let current = { g: { persons: [], unions: [] }, nodes: {}, edges: { paths: [], dots: [] } };
const cam = { x: 0, y: 0, k: 1 };

const yr = (s) => { const m = /(\d{4})/.exec(s || ''); return m ? m[1] : (s || '').trim(); };
const isDead = (p) => !!(p.death || p.dead);
const fullName = (p) => [p.first, p.last].filter(Boolean).join(' ') || tr('Unbenannt', 'Unnamed');
const initials = (p) => (((p.first || '')[0] || '') + ((p.last || '')[0] || '')).toUpperCase() || '?';
const gcls = (p) => ({ m: 'g-m', f: 'g-f', d: 'g-d' }[p.gender] || '');
function lifeSpan(p) {
  const b = yr(p.birth), d = yr(p.death);
  if (b && d) return `${b} – ${d}`;
  if (b) return isDead(p) ? `${b} – †` : `* ${b}`;
  if (d) return `† ${d}`;
  return isDead(p) ? '†' : '';
}
function ageText(p) {
  const b = parseInt(yr(p.birth), 10);
  if (!b) return '';
  const d = parseInt(yr(p.death), 10);
  if (d) return `${d - b} ${tr('Jahre', 'years')}`;
  if (isDead(p)) return '';
  return `${new Date().getFullYear() - b} ${tr('Jahre', 'years')}`;
}
const byName = (a, b) => fullName(doc.persons[a]).localeCompare(fullName(doc.persons[b]), LANG);
const personList = () => Object.keys(doc.persons).sort(byName);
const unionsOf = (pid) => Object.values(doc.unions).filter((u) => u.a === pid || u.b === pid);
const otherOf = (u, pid) => (u.a === pid ? u.b : u.a);
const childrenOf = (uid_) => Object.values(doc.persons).filter((p) => p.parentUnion === uid_).map((p) => p.id);

function normalize(d) {
  const out = emptyDoc();
  out.persons = d.persons || {};
  out.unions = d.unions || {};
  out.photos = d.photos || {};
  out.meta = Object.assign(out.meta, d.meta || {});
  for (const [id, p] of Object.entries(out.persons)) { p.id = id; if (p.parentUnion && !out.unions[p.parentUnion]) p.parentUnion = null; }
  for (const [id, u] of Object.entries(out.unions)) { u.id = id; if (!out.persons[u.a]) { u.a = u.b; u.b = null; } if (u.b != null && !out.persons[u.b]) u.b = null; if (u.a == null || !out.persons[u.a]) delete out.unions[id]; }
  for (const p of Object.values(out.persons)) {
    if (p.parentUnion && !out.unions[p.parentUnion]) p.parentUnion = null;
    for (const k of ['first', 'last', 'maiden', 'gender', 'birth', 'birthPlace', 'death', 'deathPlace', 'job', 'notes']) p[k] = p[k] == null ? '' : String(p[k]);
    if (p.parentUnion && Link.ancestors(out, p.id).has(p.id)) p.parentUnion = null;
  }
  for (const [id, v] of Object.entries(out.photos)) if (!/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) delete out.photos[id];
  return out;
}

/* ================= Undo ================= */
const undoStack = [], redoStack = [];
let lastKey = null, lastT = 0;
const snap = () => JSON.stringify({ persons: doc.persons, unions: doc.unions });
function pushUndo(key) {
  const now = Date.now();
  if (key && key === lastKey && now - lastT < 1500) { lastT = now; return; }
  undoStack.push(snap());
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  lastKey = key || null; lastT = now;
  updateUndoButtons();
}
function restore(s) {
  const o = JSON.parse(s);
  doc.persons = o.persons; doc.unions = o.unions;
  if (selected && !doc.persons[selected]) selected = null;
  lastKey = null;
  changed({ panel: true });
}
function undo() { if (!undoStack.length) return; redoStack.push(snap()); restore(undoStack.pop()); updateUndoButtons(); }
function redo() { if (!redoStack.length) return; undoStack.push(snap()); restore(redoStack.pop()); updateUndoButtons(); }
function updateUndoButtons() { $('#btnUndo').disabled = !undoStack.length; $('#btnRedo').disabled = !redoStack.length; }

/* ================= Speichern (Server + Datei) ================= */
const scheduleSave = () => Store.touch();
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const fileBase = () => `${(doc.meta.name || tr('Stammbaum', 'Family-tree')).replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '-') || tr('Stammbaum', 'Family-tree')}-${new Date().toLocaleDateString('sv-SE')}`;
function saveFile() {
  const used = new Set(Object.values(doc.persons).map((p) => p.photo));
  const photos = Object.fromEntries(Object.entries(doc.photos).filter(([k]) => used.has(k)));
  download(new Blob([JSON.stringify({ format: 'stammbaum', version: 2, ...doc, photos })], { type: 'application/json' }), fileBase() + '.json');
  toast(tr('Sicherungsdatei heruntergeladen', 'Backup file downloaded'));
}
function saveCsv() { download(new Blob([Csv.toCsv(doc)], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv'); toast(tr('CSV heruntergeladen (ohne Fotos)', 'CSV downloaded (without photos)')); }

/** Ersetzt den ganzen Stammbaum; vorher wird auf dem Server gesichert. */
async function replaceDoc(next, label, msg) {
  if (Object.keys(doc.persons).length) {
    try { await Store.backup(label); } catch (e) { alert(tr(`Abgebrochen: Vorher konnte keine Sicherung angelegt werden (${e.message}).`, `Cancelled: no backup could be created first (${e.message}).`)); return false; }
  }
  pushUndo(); doc = next; selected = null; view.mode = 'all'; view.focus = null; view.folds = []; view.list = false; saveFolds();
  $('#treeName').value = doc.meta.name;
  changed({ panel: true }); setTimeout(() => fit(false), 20);
  if (msg) toast(msg);
  return true;
}
async function openFile(file) {
  let d;
  try {
    const text = await file.text();
    if (/\.csv$/i.test(file.name)) d = Csv.fromCsv(text); else d = JSON.parse(text);
    if (!d.persons) throw new Error(tr('Kein Stammbaum', 'Not a family tree'));
  } catch (e) { alert(tr(`Diese Datei konnte nicht gelesen werden: ${e.message}`, `This file could not be read: ${e.message}`)); return; }
  const n = Object.keys(doc.persons).length;
  if (n && !confirm(tr(`Den aktuellen Stammbaum (${n} Personen) durch „${file.name}“ (${Object.keys(d.persons).length} Personen) ersetzen? Der jetzige Stand wird vorher gesichert.`, `Replace the current family tree (${n} people) with “${file.name}” (${Object.keys(d.persons).length} people)? The current state is backed up first.`))) return;
  if (!d.meta || !d.meta.name) d.meta = { ...(d.meta || {}), name: doc.meta.name };
  await replaceDoc(normalize(d), 'vor Datei öffnen', tr(`${Object.keys(d.persons).length} Personen geladen`, `${Object.keys(d.persons).length} people loaded`));
}

/* ================= Layout & Rendern ================= */
function compute() {
  let set = null;
  if (view.mode === 'person' && !doc.persons[view.focus]) { view.mode = 'all'; view.focus = null; }
  if (view.mode === 'person') {
    const k = view.kind;
    set = TL.relatedSet(doc, view.focus, { up: k === 'desc' ? 0 : view.up, down: k === 'anc' ? 0 : view.down, collateral: k === 'family' && view.collateral, siblings: k === 'family', partners: k !== 'anc' });
  }
  view.folds = view.folds.filter((f) => doc.persons[f.id]);
  const fold = TL.foldSet(doc, set, view.folds);
  if (view.folds.length || set) set = fold.set;
  const g = TL.visibleGraph(doc, set);
  // Beim Tippen eines Geburtsdatums nicht bei jedem Zeichen umsortieren
  const key = JSON.stringify(g, compute.hold ? (k, v) => (k === 'sort' ? undefined : v) : undefined), loose = JSON.stringify(g, (k, v) => (k === 'sort' ? undefined : v));
  if (compute.hold ? compute.loose !== loose : compute.key !== key) { compute.key = key; compute.loose = loose; compute.res = TL.layout(g.persons, g.unions); }
  const res = compute.res;
  let nodes = res.nodes;
  if (view.layout === 'free' && view.mode === 'all') {
    nodes = {};
    const placed = [];
    for (const p of g.persons) if (doc.persons[p.id].pos) { nodes[p.id] = { x: doc.persons[p.id].pos.x, y: doc.persons[p.id].pos.y }; placed.push(nodes[p.id]); }
    for (const p of g.persons) {
      if (nodes[p.id]) continue;
      let { x, y } = res.nodes[p.id];
      const hit = () => placed.some((n) => Math.abs(n.x - x) < CW + 16 && Math.abs(n.y - y) < CH + 16);
      let guard = 0;
      while (hit() && guard++ < 200) x += CW + 24;
      nodes[p.id] = { x, y }; placed.push(nodes[p.id]);
      doc.persons[p.id].pos = { x, y };
    }
  }
  const edges = TL.routeEdges(nodes, g.persons, g.unions, { vias: nodes === res.nodes ? res.vias : null });
  let maxX = 0, maxY = 0;
  for (const n of Object.values(nodes)) { maxX = Math.max(maxX, n.x + CW); maxY = Math.max(maxY, n.y + CH); }
  current = { g, nodes, edges, bounds: { w: maxX + 80, h: maxY + 80 }, set, hidden: fold.hidden };
}

const cardEls = new Map();
function warnIndex() {
  const m = new Map();
  const all = Checks.run(doc, false);
  for (const w of all) { if (w.level === 'hinweis') continue; for (const id of w.ids) if (m.get(id) !== 'fehler') m.set(id, w.level); }
  warnIndex.n = all.filter((w) => w.level !== 'hinweis').length;
  $('#btnTools').dataset.n = warnIndex.n || ''; $('#btnCheck').dataset.n = warnIndex.n || '';
  return m;
}
/** Knöpfe zum Auf- und Zuklappen von Vorfahren (oben) und Nachkommen (unten). */
function foldHTML(id, kids) {
  let s = '';
  for (const [dir, has, what] of [['up', doc.persons[id].parentUnion, tr('Vorfahren', 'ancestors')], ['down', kids.has(id), tr('Nachkommen', 'descendants')]]) {
    const n = current.hidden.get(id + ':' + dir);
    if (n) s += `<button class="fold ${dir} on" data-fold="${dir}" title="${tr(`${what} aufklappen (${n} ausgeblendet)`, `Expand ${what} (${n} hidden)`)}" aria-label="${tr(`${what} aufklappen`, `Expand ${what}`)}">+${n}</button>`;
    else if (has) s += `<button class="fold ${dir}" data-fold="${dir}" title="${tr(`${what} einklappen`, `Collapse ${what}`)}" aria-label="${tr(`${what} einklappen`, `Collapse ${what}`)}">−</button>`;
  }
  return s;
}
function saveFolds() { try { localStorage.setItem('stb-folds', JSON.stringify(view.folds)); } catch {} }
function toggleFold(id, dir) {
  const i = view.folds.findIndex((f) => f.id === id && f.dir === dir);
  if (i >= 0) view.folds.splice(i, 1); else view.folds.push({ id, dir });
  const n0 = current.nodes[id]; saveFolds(); render({ animate: true });
  const n1 = current.nodes[id]; if (n0 && n1) { cam.x += (n0.x - n1.x) * cam.k; cam.y += (n0.y - n1.y) * cam.k; applyCam(); }
}
/** Klappt so weit auf, dass die Person sichtbar ist. */
function reveal(id) {
  if (view.mode === 'person') { view.mode = 'all'; view.focus = null; }
  view.list = false; compute();
  while (!current.nodes[id] && view.folds.length) { view.folds.pop(); compute(); }
  saveFolds();
}
function cardHTML(p, badge) {
  const img = p.photo && doc.photos[p.photo];
  const place = p.birthPlace || p.job || '';
  return `<div class="av">${img ? `<img src="${img}" alt="" draggable="false">` : esc(initials(p))}</div>
<div class="tx"><span class="fn">${esc(p.first || (p.last ? '' : tr('Unbenannt', 'Unnamed')))}</span><span class="ln2">${esc(p.last || ' ')}</span><span class="dt">${esc(lifeSpan(p)) || ' '}</span>${place ? `<span class="pl">${esc(place)}</span>` : ''}</div>${badge ? `<i class="rb">${esc(badge)}</i>` : ''}`;
}
function render(opts = {}) {
  compute();
  const flat = view.list || (view.mode === 'person' && view.kind === 'fan');
  document.body.classList.toggle('flat', flat); document.body.classList.toggle('listing', view.list);
  if (view.list) renderList(); else if (flat) renderFan();
  const kidSet = new Set(); for (const p of Object.values(doc.persons)) { const u = doc.unions[p.parentUnion]; if (u) { kidSet.add(u.a); if (u.b != null) kidSet.add(u.b); } }
  const hl = selected && doc.persons[selected] ? TL.relatedSet(doc, selected, { siblings: true, partners: true }) : null;
  const cards = $('#cards');
  const showRel = view.showRel && selected && doc.persons[selected];
  const warnMap = warnIndex();
  if (opts.animate) { cards.classList.add('anim'); clearTimeout(render.t); render.t = setTimeout(() => cards.classList.remove('anim'), 520); }
  const seen = new Set();
  for (const gp of current.g.persons) {
    const p = doc.persons[gp.id]; const n = current.nodes[gp.id];
    let el = cardEls.get(p.id);
    if (!el) { el = document.createElement('div'); el.dataset.id = p.id; cardEls.set(p.id, el); cards.appendChild(el); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
    const cls = `card ${gcls(p)}${isDead(p) ? ' dead' : ''}${selected === p.id ? ' sel' : ''}${view.mode === 'person' && view.focus === p.id ? ' focus' : ''}${hl && view.mode === 'all' && !hl.has(p.id) ? ' dim' : ''}`;
    if (el.className !== cls) el.className = cls;
    const html = cardHTML(p, showRel && p.id !== selected ? Relation.short(doc, selected, p.id).replace(' Grades', ' Gr.').replace(/ \((angeheiratet|by marriage)\)/, '*') : (showRel && p.id === selected ? tr('Ausgang', 'Start') : '')) + foldHTML(p.id, kidSet);
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
    el.dataset.warn = warnMap.get(p.id) || '';
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    seen.add(p.id);
  }
  for (const [id, el] of cardEls) if (!seen.has(id)) { el.remove(); cardEls.delete(id); }
  // Linien
  const svg = $('#lines');
  svg.setAttribute('width', current.bounds.w); svg.setAttribute('height', current.bounds.h);
  const uDoc = doc.unions;
  const inHl = (id) => hl && hl.has(id);
  let s = '';
  for (const e of current.edges.paths) {
    const u = uDoc[e.unionId];
    let c = '';
    if (e.kind === 'partner') {
      c = ' partner' + (u && u.kind && u.kind !== 'ehe' && u.kind !== 'verwitwet' ? ' ' + (u.kind === 'partner' || u.kind === 'verlobt' ? 'partner-kind' : u.kind) : '');
      if (hl) c += inHl(u.a) && inHl(u.b) ? ' hl' : (view.mode === 'all' ? ' dim' : '');
    } else {
      const pt = doc.persons[e.childId] && doc.persons[e.childId].parentType;
      if (pt && pt !== 'bio') c += ' adopt';
      if (hl) c += inHl(e.childId) && (inHl(u.a) || inHl(u.b)) ? ' hl' : (view.mode === 'all' ? ' dim' : '');
    }
    s += `<path class="ln${c}" d="${e.d}"/>`;
  }
  for (const d of current.edges.dots) {
    const u = uDoc[d.unionId];
    const h = hl ? (inHl(u.a) && inHl(u.b) ? ' hl' : (view.mode === 'all' ? ' dim' : '')) : '';
    s += `<circle class="dot${h}" cx="${d.x}" cy="${d.y}" r="${u.kind === 'ehe' || !u.kind ? 6 : 4.5}"/>`;
    const sym = (!u.kind || u.kind === 'ehe' || u.kind === 'geschieden' || u.kind === 'verwitwet') ? '⚭' : u.kind === 'verlobt' ? '○' : '♡';
    if (u.date) s += `<text class="ul${h}" x="${d.x}" y="${d.y - 11}"><title>${esc((u.kind === 'ehe' || !u.kind ? tr('Heirat ', 'Married ') : tr('Seit ', 'Since ')) + u.date)}</title>${sym} ${esc(yr(u.date))}</text>`;
    if (u.endDate) s += `<text class="ul${h}" x="${d.x}" y="${d.y + 20}"><title>${esc((u.kind === 'geschieden' ? tr('Scheidung ', 'Divorced ') : u.kind === 'verwitwet' ? tr('Tod des Partners ', 'Partner died ') : tr('Trennung ', 'Separated ')) + u.endDate)}</title>${u.kind === 'verwitwet' ? '†' : '⚮'} ${esc(yr(u.endDate))}</text>`;
  }
  svg.innerHTML = s;
  if (opts.animate) { svg.style.opacity = 0; clearTimeout(render.t2); render.t2 = setTimeout(() => (svg.style.opacity = 1), 420); }
  const n = current.g.persons.length;
  $('#empty').hidden = Object.keys(doc.persons).length > 0 || !$('#modal').hidden;
  if (!Object.keys(doc.persons).length) renderEmpty();
  document.body.classList.toggle('pmode', view.mode === 'person');
  updateStatus(); renderViewbar(); updateLayoutSeg();
  applyCam();
}

function renderEmpty() {
  $('#empty').innerHTML = `<div class="box"><h2>${tr('Dein Stammbaum ist noch leer', 'Your family tree is still empty')}</h2><p>${tr('Lege die erste Person an – von dort aus fügst du Eltern, Partner und Kinder hinzu. Die Anordnung übernimmt das Programm.', 'Create the first person, then add parents, partners and children from there. The program takes care of the layout.')}</p><div class="row"><button class="btn primary" data-e="first">${tr('Erste Person anlegen', 'Create first person')}</button><button class="btn" data-e="demo">${tr('Beispiel ansehen', 'View example')}</button><button class="btn" data-e="open">${tr('Datei öffnen', 'Open file')}</button></div></div>`;
}

function updateStatus() {
  const total = Object.keys(doc.persons).length;
  const S = Store.S;
  const st = S.state === 'fail' ? `<span class="warn">${tr('Nicht gespeichert', 'Not saved')}: ${esc(S.error)}. ${tr('Änderungen bleiben hier im Browser und werden nachgeholt.', 'Changes stay in this browser and will be sent later.')}</span>` : S.state === 'dirty' ? tr('Speichert …', 'Saving …') : tr('Gespeichert ✓', 'Saved ✓');
  $('#status').innerHTML = `<b>${total}</b> ${tr('Personen', 'people')} · ${!view.list && current.g.persons.length !== total ? `<b>${view.mode === 'person' && view.kind === 'fan' ? fanCount : current.g.persons.length}</b> ${tr('sichtbar', 'visible')} · ` : ''}${st}`;
}
function renderViewbar() {
  const vb = $('#viewbar'), person = view.mode === 'person' && !view.list;
  const cur = view.list ? 'list' : person ? view.kind : 'all';
  for (const b of document.querySelectorAll('#viewSeg button')) { b.classList.toggle('on', b.dataset.v === cur); b.setAttribute('aria-pressed', b.dataset.v === cur); }
  const sel = (id, v) => `<select id="${id}">${[[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6'], [99, tr('alle', 'all')]].map(([a, b]) => `<option value="${a}"${v === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  let h = '';
  if (person) {
    const k = view.kind, title = { family: tr('Stammbaum von', 'Family tree of'), anc: tr('Vorfahren von', 'Ancestors of'), desc: tr('Nachkommen von', 'Descendants of'), fan: tr('Ahnenfächer von', 'Fan chart of') }[k];
    h += `<button class="chipview" id="vbPick" title="${tr('Andere Person wählen', 'Choose another person')}">${title} <b>${esc(fullName(doc.persons[view.focus]))}</b> ▾</button>`;
    h += `<div class="opts">${k !== 'desc' ? `<label>${tr('Vorfahren', 'Ancestors')} ${sel('vbUp', view.up)}</label>` : ''}${k === 'family' || k === 'desc' ? `<label>${tr('Nachkommen', 'Descendants')} ${sel('vbDown', view.down)}</label>` : ''}${k === 'family' ? `<label><input type="checkbox" id="vbCol"${view.collateral ? ' checked' : ''}> ${tr('Onkel, Tanten, Cousins', 'Uncles, aunts, cousins')}</label>` : ''}</div>`;
  }
  if (!view.list && view.kind !== 'fan' && current.hidden.size) h += `<button class="btn" id="vbUnfold">${tr('Alles aufklappen', 'Expand all')}</button>`;
  if (vb._h !== h) { vb.innerHTML = h; vb._h = h; }
  vb.hidden = !h;
}
/* ---------- Ahnenfächer ---------- */
let fanCount = 0;
function renderFan() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const T = dark ? { ink: '#ece8dc', muted: '#a9a594', line: '#5b594d', card: '#232624', bg: '#171918' } : { ink: '#2a2823', muted: '#6f6959', line: '#a79c84', card: '#fffdf8', bg: '#f4efe4' };
  const f = Fan.draw(doc, view.focus, view.up, T, 'var(--serif)', 'var(--sans)');
  fanCount = f.persons;
  const none = f.persons === 1 ? `<p class="mini">${tr('Für diese Person sind noch keine Eltern eingetragen.', 'No parents have been entered for this person yet.')}</p>` : '';
  $('#flat').innerHTML = `<div class="fanbox"><svg viewBox="0 0 ${f.w} ${f.h}" role="img" aria-label="${tr('Ahnenfächer', 'Fan chart')}">${f.inner}</svg>${none}</div>`;
  const e = selected && $(`#flat [data-id="${CSS.escape(selected)}"]`); if (e) e.classList.add('sel');
}
/* ---------- Personenliste ---------- */
const parentsText = (p) => { const u = doc.unions[p.parentUnion]; return u ? [u.a, u.b].filter(Boolean).map((x) => fullName(doc.persons[x])).join(' & ') : ''; };
const COLS = [
  ['last', tr('Nachname', 'Last name'), (p) => p.last], ['first', tr('Vorname', 'First name'), (p) => p.first], ['maiden', tr('Geburtsname', 'Birth name'), (p) => p.maiden],
  ['birth', tr('Geboren', 'Born'), (p) => p.birth, (p) => TL.dateNum(p.birth) || 0], ['birthPlace', tr('Ort', 'Place'), (p) => p.birthPlace], ['death', tr('Gestorben', 'Died'), (p) => p.death || (p.dead ? '†' : ''), (p) => TL.dateNum(p.death) || (p.dead ? 1 : 0)],
  ['parents', tr('Eltern', 'Parents'), parentsText], ['partner', 'Partner', (p) => unionsOf(p.id).map((u) => otherOf(u, p.id)).filter(Boolean).map((x) => fullName(doc.persons[x])).join(', ')],
  ['kids', tr('Kinder', 'Children'), (p) => unionsOf(p.id).reduce((n, u) => n + childrenOf(u.id).length, 0) || '', (p) => unionsOf(p.id).reduce((n, u) => n + childrenOf(u.id).length, 0)],
];
function renderList() {
  const box = $('#flat');
  if (!$('#lq', box)) box.innerHTML = `<div class="listbox"><div class="lhead"><input id="lq" type="search" placeholder="${tr('Liste filtern: Name, Ort, Jahr, Beruf …', 'Filter list: name, place, year, job …')}" autocomplete="off"><span id="ln" class="mini"></span></div><div class="ltab"><table><thead></thead><tbody></tbody></table></div></div>`;
  const q = view.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = Object.values(doc.persons).map((p) => ({ p, c: COLS.map((c) => String(c[2](p) ?? '')) })).filter((x) => { const t = (x.c.join(' ') + ' ' + x.p.job + ' ' + x.p.notes).toLowerCase(); return q.every((w) => t.includes(w)); });
  const i = COLS.findIndex((c) => c[0] === view.sort), num = COLS[i][3];
  rows.sort((a, b) => (num ? num(a.p) - num(b.p) : (a.c[i] === '') - (b.c[i] === '') || a.c[i].localeCompare(b.c[i], LANG)) * (view.desc ? -1 : 1) || byName(a.p.id, b.p.id));
  $('thead', box).innerHTML = `<tr>${COLS.map((c) => `<th aria-sort="${c[0] === view.sort ? (view.desc ? 'descending' : 'ascending') : 'none'}"><button data-sort="${c[0]}">${c[1]}${c[0] === view.sort ? (view.desc ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr>`;
  $('tbody', box).innerHTML = rows.map((x) => `<tr data-id="${esc(x.p.id)}" tabindex="0"${x.p.id === selected ? ' class="on"' : ''}>${x.c.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${COLS.length}">${tr('Keine Person gefunden.', 'No person found.')}</td></tr>`;
  $('#ln', box).textContent = `${rows.length} ${tr('von', 'of')} ${Object.keys(doc.persons).length}`;
}
function updateLayoutSeg() { $('#btnFree').textContent = view.layout === 'free' ? tr('Automatisch anordnen lassen', 'Arrange automatically') : tr('Karten frei verschieben', 'Move cards freely'); }

/* ================= Kamera ================= */
function applyCam() {
  $('#stage').style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
  const c = $('#canvas');
  c.classList.toggle('far', cam.k < 0.35);
  c.style.backgroundSize = `${28 * cam.k}px ${28 * cam.k}px`;
  c.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
}
function viewport() { const r = $('#canvas').getBoundingClientRect(); const small = r.width < 760; return { w: r.width - (panelOpen() && !small ? 352 : 0), h: r.height * (panelOpen() && small ? 0.45 : 1) }; }
const panelOpen = () => !$('#panel').hidden;
function camAnim(fn) { const st = $('#stage'); st.classList.add('cam'); fn(); clearTimeout(camAnim.t); camAnim.t = setTimeout(() => st.classList.remove('cam'), 500); }
function fit(animate = true) {
  const run = () => {
    const v = viewport(); const b = current.bounds;
    if (!current.g.persons.length) { cam.x = cam.y = 0; cam.k = 1; applyCam(); return; }
    cam.k = Math.max(0.08, Math.min(1.05, v.w / b.w, (v.h - 40) / b.h));
    cam.x = (v.w - b.w * cam.k) / 2; cam.y = Math.max(10, (v.h - b.h * cam.k) / 2);
    applyCam();
  };
  animate ? camAnim(run) : run();
}
function zoomAt(f, cx, cy) {
  const k2 = Math.max(0.08, Math.min(2.5, cam.k * f));
  const px = (cx - cam.x) / cam.k, py = (cy - cam.y) / cam.k;
  cam.k = k2; cam.x = cx - px * k2; cam.y = cy - py * k2; applyCam();
}
function centerOn(id, minK = 0.7) {
  const n = current.nodes[id]; if (!n) return;
  const v = viewport();
  camAnim(() => {
    cam.k = Math.max(cam.k, minK);
    cam.x = v.w / 2 - (n.x + CW / 2) * cam.k; cam.y = v.h / 2 - (n.y + CH / 2) * cam.k; applyCam();
  });
}
function ensureVisible(id) {
  const n = current.nodes[id]; if (!n) return;
  const v = viewport();
  const sx = n.x * cam.k + cam.x, sy = n.y * cam.k + cam.y;
  if (sx < 20 || sy < 20 || sx + CW * cam.k > v.w - 20 || sy + CH * cam.k > v.h - 20) centerOn(id, cam.k);
}

/* ================= Änderungen ================= */
function changed(o = {}) {
  render(o);
  if (o.panel) renderPanel();
  if (o.fit) setTimeout(() => fit(!!o.animate), o.animate ? 30 : 0);
  scheduleSave();
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }

function select(id, o = {}) {
  selected = id && doc.persons[id] ? id : null;
  render(); renderPanel();
  if (selected && o.center) centerOn(selected, 0.8);
  else if (selected && innerWidth < 760) ensureVisible(selected);
}

/* ================= Dialoge ================= */
function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="dlg">${html}</div>`; m.hidden = false; return m; }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; render(); }
function pickPerson({ title, exclude = new Set(), newLabel = tr('＋ Neue Person anlegen', '＋ Create new person'), allowNew = true }) {
  return new Promise((res) => {
    const m = modal(`<h3>${esc(title)}</h3><input id="mq" placeholder="${tr('Vorhandene Person suchen …', 'Search existing person …')}" autocomplete="off"><div class="list" id="ml"></div><div class="foot"><button class="btn" id="mc">${tr('Abbrechen', 'Cancel')}</button>${allowNew === false ? '' : `<button class="btn primary" id="mn">${esc(newLabel)}</button>`}</div>`);
    const done = (v) => { m.onclick = null; document.removeEventListener('keydown', key, true); closeModal(); res(v); };
    const fill = () => {
      const q = $('#mq').value.trim().toLowerCase();
      const ids = personList().filter((id) => !exclude.has(id) && (!q || fullName(doc.persons[id]).toLowerCase().includes(q) || (doc.persons[id].birthPlace || '').toLowerCase().includes(q))).slice(0, 60);
      $('#ml').innerHTML = ids.length ? ids.map((id) => { const p = doc.persons[id]; return `<button data-id="${id}">${esc(fullName(p))} <small>${esc(lifeSpan(p))} ${esc(p.birthPlace || '')}</small></button>`; }).join('') : '<p class="mini" style="padding:8px">' + tr('Keine passende Person gefunden.', 'No matching person found.') + '</p>';
    };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter') { const b = $('#ml button'); if (b) done({ id: b.dataset.id }); } };
    document.addEventListener('keydown', key, true);
    $('#mq').addEventListener('input', fill); fill(); $('#mq').focus();
    $('#ml').onclick = (e) => { const b = e.target.closest('button'); if (b) done({ id: b.dataset.id }); };
    $('#mc').onclick = () => done(null); if ($('#mn')) $('#mn').onclick = () => done({ create: true });
    m.onclick = (e) => { if (e.target === m) done(null); };
  });
}
function chooseOption(title, options) {
  return new Promise((res) => {
    const m = modal(`<h3>${esc(title)}</h3><div class="list">${options.map((o, i) => `<button data-i="${i}">${esc(o.label)}</button>`).join('')}</div><div class="foot"><button class="btn" id="mc">${tr('Abbrechen', 'Cancel')}</button></div>`);
    const done = (v) => { document.removeEventListener('keydown', key, true); closeModal(); res(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    document.addEventListener('keydown', key, true);
    m.querySelector('.list').onclick = (e) => { const b = e.target.closest('button'); if (b) done(options[+b.dataset.i].value); };
    $('#mc').onclick = () => done(null); m.onclick = (e) => { if (e.target === m) done(null); };
  });
}

/* ================= Personen & Beziehungen ================= */
function newPerson(init) {
  const id = uid();
  doc.persons[id] = Object.assign({ id, first: '', last: '', maiden: '', gender: '', birth: '', birthPlace: '', death: '', deathPlace: '', dead: false, job: '', notes: '', photo: null, parentUnion: null }, init || {});
  return id;
}
const sameGen = (g) => (g === 'm' ? 'f' : g === 'f' ? 'm' : '');
function fatherName(unionId) {
  const u = doc.unions[unionId]; if (!u) return '';
  for (const id of [u.a, u.b]) if (id && doc.persons[id] && doc.persons[id].gender !== 'f' && doc.persons[id].last) return doc.persons[id].last;
  return '';
}
function blockedFor(pid, kind) {
  // Nur wirklich unmögliche Verknüpfungen ausblenden (Kreise, bereits bestehende); den Rest prüft Link.
  const ex = new Set([pid]);
  const anc = Link.ancestors(doc, pid);
  const desc = Object.keys(doc.persons).filter((x) => Link.ancestors(doc, x).has(pid));
  const pu = doc.unions[doc.persons[pid].parentUnion];
  if (kind === 'parent') { desc.forEach((x) => ex.add(x)); if (pu) [pu.a, pu.b].forEach((x) => x && ex.add(x)); } else {
    anc.forEach((x) => ex.add(x));
    if (kind === 'child') for (const u of unionsOf(pid)) childrenOf(u.id).forEach((x) => ex.add(x)); else desc.forEach((x) => ex.add(x));
  }
  const full = (p) => { const u = doc.unions[p.parentUnion]; return u && u.b != null && ![u.a, u.b].some((x) => Link.isPlaceholder(doc.persons[x])); };
  if (kind === 'child') for (const p of Object.values(doc.persons)) if (full(p)) ex.add(p.id);
  if (kind === 'partner') for (const u of unionsOf(pid)) { const o = otherOf(u, pid); if (o) ex.add(o); }
  if (kind === 'sibling' && pu) for (const c of childrenOf(pu.id)) ex.add(c);
  if (kind === 'sibling' && pu && full(doc.persons[pid])) for (const p of Object.values(doc.persons)) if (full(p)) ex.add(p.id);
  return ex;
}
async function askEnded(pid, partnerId) {
  const open = unionsOf(pid).filter((u) => otherOf(u, pid) != null && otherOf(u, pid) !== partnerId && ['ehe', 'partner', 'verlobt', undefined, ''].includes(u.kind) && !isDead(doc.persons[otherOf(u, pid)]) && !isDead(doc.persons[pid]));
  const res = [];
  for (const u of open) {
    const o = otherOf(u, pid), n = fullName(doc.persons[o]);
    const v = await chooseOption(tr(`Was ist mit der Beziehung zu ${n}?`, `What about the relationship with ${n}?`), [{ label: tr('Geschieden', 'Divorced'), value: 'geschieden' }, { label: tr('Getrennt', 'Separated'), value: 'getrennt' }, { label: tr(`${n} ist verstorben`, `${n} has died`), value: 'verwitwet' }, { label: tr('Nichts ändern', 'Change nothing'), value: 'keep' }]);
    if (!v) return null;
    if (v !== 'keep') res.push([u.id, v, o]);
  }
  return res;
}
/** Fragt bei mehreren Möglichkeiten nach dem Elternpaar. Liefert Verbindungs-Id, 'single' oder null (Abbruch). */
async function askCouple(parentId, childName) {
  const pairs = unionsOf(parentId).filter((u) => u.b != null);
  if (!pairs.length) return 'single';
  const n = fullName(doc.persons[parentId]);
  return chooseOption(tr(`Eltern von ${childName}`, `Parents of ${childName}`), [...pairs.map((u) => ({ label: `${n} & ${fullName(doc.persons[otherOf(u, parentId)])}`, value: u.id })), { label: tr(`Nur ${n} (anderer Elternteil unbekannt oder folgt noch)`, `Only ${n} (other parent unknown or to be added)`), value: 'single' }]);
}
async function addRelation(kind, pid) {
  const me = doc.persons[pid];
  const titles = { parent: tr('Elternteil hinzufügen', 'Add parent'), partner: tr('Partner/in hinzufügen', 'Add partner'), child: tr('Kind hinzufügen', 'Add child'), sibling: tr('Geschwister hinzufügen', 'Add sibling') };
  const pu = me.parentUnion && doc.unions[me.parentUnion];
  if (kind === 'parent' && pu && pu.a && pu.b && ![pu.a, pu.b].some((x) => Link.isPlaceholder(doc.persons[x]))) { toast(tr('Diese Person hat bereits zwei Eltern eingetragen', 'This person already has two parents')); return; }
  const pick = await pickPerson({ title: titles[kind], exclude: blockedFor(pid, kind) });
  if (!pick) return;
  let id = pick.id; const fresh = !!pick.create;
  const known = fresh ? tr('der neuen Person', 'the new person') : fullName(doc.persons[id]);
  // alle Fragen vorab, damit ein Abbruch nichts halb verändert
  let couple, ended = [], share = [];
  if (kind === 'child') {
    const c = !fresh && doc.unions[doc.persons[id].parentUnion];
    couple = c && !Link.isPlaceholder(doc.persons[c.a]) ? 'single' : await askCouple(pid, known);
    if (!couple) return;
  }
  if (kind === 'parent' && !fresh) {
    const real = pu && [pu.a, pu.b].some((x) => x && !Link.isPlaceholder(doc.persons[x]));
    couple = real ? undefined : await askCouple(id, fullName(me));
    if (couple === null) return;
  }
  if (kind === 'partner') {
    ended = await askEnded(pid, id); if (!ended) return;
    for (const [who, o] of [[pid, known], ...(fresh ? [] : [[id, fullName(me)]])]) {
      for (const u of unionsOf(who).filter((x) => x.b == null)) {
        const kids = childrenOf(u.id); if (!kids.length) continue;
        const v = await chooseOption(tr(`Ist ${fresh ? 'die neue Person' : o} auch Elternteil von ${kids.map((k) => fullName(doc.persons[k])).join(', ')}?`, `Is ${fresh ? 'the new person' : o} also a parent of ${kids.map((k) => fullName(doc.persons[k])).join(', ')}?`), [{ label: tr('Ja, gemeinsame Kinder', 'Yes, shared children'), value: 'yes' }, { label: tr('Nein, aus einer anderen Beziehung', 'No, from another relationship'), value: 'no' }]);
        if (!v) return; if (v === 'yes') share.push(u.id);
      }
    }
  }
  pushUndo();
  if (fresh) {
    const init = {};
    if (kind === 'partner') init.gender = sameGen(me.gender);
    if (kind === 'child') init.last = fatherName(couple) || (me.gender !== 'f' ? me.last : '');
    if (kind === 'sibling') init.last = me.maiden || me.last;
    if (kind === 'parent') { const ex = pu && [pu.a, pu.b].map((x) => doc.persons[x]).find((x) => x && !Link.isPlaceholder(x)); init.gender = ex ? sameGen(ex.gender) : ''; if (init.gender !== 'f') init.last = me.maiden || me.last; }
    id = newPerson(init);
  }
  for (const [u, v, o] of ended) { doc.unions[u].kind = v; if (v === 'verwitwet' && !doc.persons[o].death) doc.persons[o].dead = true; }
  const r = kind === 'parent' ? Link.parent(doc, pid, id, fresh ? undefined : couple) : kind === 'child' ? Link.parent(doc, id, pid, couple) : kind === 'partner' ? Link.partner(doc, pid, id, share) : Link.sibling(doc, pid, id);
  if (!r.ok) { restore(undoStack.pop()); updateUndoButtons(); alert(r.error); return; }
  view.folds = view.folds.filter((f) => f.id !== pid); saveFolds();
  selected = id;
  changed({ panel: true, animate: true });
  if (!current.nodes[id]) { reveal(id); render(); }
  if (r.note) toast(r.note);
  setTimeout(() => { ensureVisible(id); if (fresh) { const f = $('#panel [data-f="first"]'); if (f) { f.focus(); f.select(); } } }, 60);
}
/* ---------- Verbindungsvorschläge ---------- */
function suggestDialog() {
  const list = Link.suggest(doc), skip = new Set();
  const m = modal(`<h3>${tr('Verbindungen vervollständigen', 'Complete connections')}</h3><p class="mini" id="sgI"></p><div class="list" id="sg"></div><div class="foot"><button class="btn primary" id="sgx">${tr('Schließen', 'Close')}</button></div>`);
  m.firstChild.style.width = 'min(680px,94vw)';
  const draw = () => {
    const open = list.filter((x) => !skip.has(x));
    $('#sgI').textContent = open.length ? tr('Das Programm hat Lücken und mögliche Dopplungen gefunden. Geändert wird nur, was du übernimmst.', 'The program found gaps and possible duplicates. Only what you accept is changed.') : tr('Keine offenen Vorschläge. Alle erkennbaren Verbindungen sind eingetragen.', 'No open suggestions. All detectable connections are entered.');
    $('#sg').innerHTML = open.map((x) => `<div class="union sg"><div><b>${esc(x.text)}</b><div class="mini">${esc(x.why)}</div></div><div><button class="btn primary" data-y="${list.indexOf(x)}">${tr('Übernehmen', 'Accept')}</button><button class="btn" data-n="${list.indexOf(x)}">${tr('Nein', 'No')}</button></div></div>`).join('');
  };
  draw();
  $('#sg').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const x = list[+(b.dataset.y ?? b.dataset.n)]; skip.add(x);
    if (b.dataset.y) {
      pushUndo(); let r;
      try { r = Link.apply(doc, x); } catch { r = { ok: false, error: tr('Durch eine andere Änderung überholt', 'Outdated by another change') }; }
      if (r.ok) { if (selected && !doc.persons[selected]) selected = null; changed({ panel: true }); } else { undoStack.pop(); updateUndoButtons(); toast(r.error); }
    }
    draw();
  };
  $('#sgx').onclick = closeModal; m.onclick = (e) => { if (e.target === m) closeModal(); };
}
async function mergeDialog(id) {
  const p = await pickPerson({ title: tr(`Welcher Eintrag ist ebenfalls ${fullName(doc.persons[id])}?`, `Which entry is also ${fullName(doc.persons[id])}?`), exclude: new Set([id]), allowNew: false });
  if (!p || !confirm(tr(`„${fullName(doc.persons[p.id])}“ mit „${fullName(doc.persons[id])}“ zusammenführen? Angaben, Eltern, Partner und Kinder werden übernommen.`, `Merge “${fullName(doc.persons[p.id])}” with “${fullName(doc.persons[id])}”? Details, parents, partners and children are carried over.`))) return;
  pushUndo(); const r = Link.mergePersons(doc, id, p.id);
  if (!r.ok) { undoStack.pop(); updateUndoButtons(); alert(r.error); return; }
  changed({ panel: true, animate: true }); toast(tr('Zusammengeführt', 'Merged'));
}
function deletePerson(id) {
  const p = doc.persons[id]; if (!p) return;
  if (!confirm(tr(`„${fullName(p)}“ wirklich löschen?`, `Really delete “${fullName(p)}”?`))) return;
  pushUndo();
  for (const u of unionsOf(id)) {
    if (u.a === id) { u.a = u.b; u.b = null; } else u.b = null;
    if (u.a == null) { for (const c of childrenOf(u.id)) doc.persons[c].parentUnion = null; delete doc.unions[u.id]; }
    else if (u.b == null && !childrenOf(u.id).filter((c) => c !== id).length) delete doc.unions[u.id];
  }
  delete doc.persons[id];
  if (selected === id) selected = null;
  if (view.focus === id) { view.mode = 'all'; view.focus = null; }
  changed({ panel: true, animate: true });
}
function removeUnion(uid_) {
  const u = doc.unions[uid_];
  if (childrenOf(uid_).length) { toast(tr('Die Verbindung hat gemeinsame Kinder und kann nicht entfernt werden', 'This connection has shared children and cannot be removed')); return; }
  pushUndo(); delete doc.unions[uid_];
  changed({ panel: true, animate: true });
}
function unlinkParents(id) { pushUndo(); doc.persons[id].parentUnion = null; changed({ panel: true, animate: true }); }

/* Foto */
function setPhoto(pid, file) {
  const img = new Image(); const url = URL.createObjectURL(file);
  img.onload = () => {
    const S = 320, c = document.createElement('canvas'); c.width = c.height = S;
    const side = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
    URL.revokeObjectURL(url);
    const id = 'ph' + uid(); doc.photos[id] = c.toDataURL('image/jpeg', 0.86);
    pushUndo(); doc.persons[pid].photo = id; changed({ panel: true });
  };
  img.onerror = () => toast(tr('Bild konnte nicht gelesen werden', 'Image could not be read'));
  img.src = url;
}

/* ================= Verwandtschaft ================= */
async function relationDialog(aId) {
  if (!Object.keys(doc.persons).length) return;
  if (!aId) { const a = await pickPerson({ title: tr('Erste Person wählen', 'Choose the first person'), newLabel: '', allowNew: false }); if (!a) return; aId = a.id; }
  const b = await pickPerson({ title: tr(`Wie ist ${fullName(doc.persons[aId])} verwandt mit …?`, `How is ${fullName(doc.persons[aId])} related to …?`), exclude: new Set([aId]), allowNew: false });
  if (!b) return;
  showRelation(aId, b.id);
}
function showRelation(a, b) {
  const A = doc.persons[a], B = doc.persons[b];
  const fwd = Relation.relate(doc, a, b).items, back = Relation.relate(doc, b, a).items;
  const rows = fwd.map((x) => {
    const deg = x.degree ? `<div class="mini">${tr(`Verwandtschaft <b>${x.degree}. Grades</b>`, `Degree of kinship: <b>${x.degree}</b>`)} · ${x.line}${x.note ? ' · ' + esc(x.note) : ''}${x.group === 'Blutsverwandt' && x.i > 0 && x.j > 0 ? ` · ${x.full ? tr('volle Verwandtschaft', 'full blood') : tr('halbe Verwandtschaft', 'half blood')}` : ''}</div>` : `<div class="mini">${esc({ Partner: 'Partner', Stief: tr('Stief', 'Step'), Angeheiratet: tr('Angeheiratet', 'By marriage') }[x.group] || x.group)}</div>`;
    const com = x.common ? `<div class="mini">${tr(`Gemeinsame${x.common.length > 1 ? '' : 'r'} Vorfahr${x.common.length > 1 ? 'en' : ''}`, `Common ancestor${x.common.length > 1 ? 's' : ''}`)}: ${x.common.map((id) => esc(fullName(doc.persons[id]))).join(' &amp; ')}${x.i && x.j ? tr(` (${x.i} bzw. ${x.j} Generation${x.i === 1 && x.j === 1 ? '' : 'en'} darüber)`, ` (${x.i} and ${x.j} generation${x.i === 1 && x.j === 1 ? '' : 's'} above)`) : ''}</div>` : '';
    return `<div class="union"><div style="font:600 17px var(--serif)">${esc(Relation.sentence(doc, a, b, x.label))}</div>${deg}${com}</div>`;
  }).join('') || `<div class="union">${tr('Zwischen diesen beiden Personen ist im Stammbaum keine Verwandtschaft eingetragen.', 'The tree has no relationship between these two people.')}</div>`;
  const rev = back.length ? `<p class="mini">${tr('Umgekehrt', 'The other way round')}: ${back.map((x) => esc(Relation.sentence(doc, b, a, x.label))).join(' · ')}</p>` : '';
  const m = modal(`<h3>${tr('Verwandtschaft', 'Relationship')}</h3><div class="list" style="padding:0 6px">${rows}${rev}</div><div class="foot"><button class="btn" id="rShow">${tr('Auf Karten anzeigen', 'Show on cards')}</button><button class="btn primary" id="rOk">${tr('Schließen', 'Close')}</button></div>`);
  $('#rOk').onclick = closeModal; m.onclick = (e) => { if (e.target === m) closeModal(); };
  $('#rShow').onclick = () => { closeModal(); view.showRel = true; select(a); setTimeout(() => centerOn(b, 0.8), 40); };
}

/* ================= Plausibilitätsprüfung ================= */
function checkDialog() {
  const ws = Checks.run(doc, true);
  const cnt = (l) => ws.filter((w) => w.level === l).length;
  const m = modal(`<h3>${tr('Plausibilitätsprüfung', 'Data check')}</h3><p class="mini">${ws.length ? tr(`<b>${cnt('fehler')}</b> Fehler · <b>${cnt('warnung')}</b> Warnungen · <b>${cnt('hinweis')}</b> Hinweise – Eintrag anklicken, um zur Person zu springen.`, `Errors: <b>${cnt('fehler')}</b> · Warnings: <b>${cnt('warnung')}</b> · Notes: <b>${cnt('hinweis')}</b> – click an entry to jump to the person.`) : tr('Alles in Ordnung – keine Auffälligkeiten gefunden. 🎉', 'All good – nothing unusual found. 🎉')}</p>
<div class="list" id="cl">${ws.map((w, i) => `<button data-i="${i}" class="warnrow ${w.level}">${w.level === 'fehler' ? '⛔' : w.level === 'warnung' ? '⚠️' : 'ℹ️'} ${esc(w.text)}</button>`).join('')}</div><div class="foot"><button class="btn primary" id="clx">${tr('Schließen', 'Close')}</button></div>`);
  m.firstChild.classList.add('wide'); m.firstChild.style.width = 'min(720px,94vw)';
  $('#cl').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const w = ws[+b.dataset.i]; closeModal(); goTo(w.ids[0]); };
  $('#clx').onclick = closeModal; m.onclick = (e) => { if (e.target === m) closeModal(); };
}

/* ================= Sicherungen ================= */
async function backupDialog() {
  let info;
  try { info = (await Store.api('backups')).data; } catch (e) { alert(tr(`Sicherungen sind gerade nicht erreichbar: ${e.message}`, `Backups are not available right now: ${e.message}`)); return; }
  const fmt = (t) => new Date(t).toLocaleString(LOC, { dateStyle: 'medium', timeStyle: 'short' });
  const x = info.extern, same = !x.target || /^\.\//.test(x.target);
  const ext = !x.configured ? `<span class="warn">${tr('Kein zweites Ziel eingerichtet.', 'No second target set up.')}</span>` : x.ok === false ? `<span class="warn">${tr(`Zweites Ziel nicht erreichbar (${esc(x.error)}). Wird alle 5 Minuten erneut versucht.`, `Second target not reachable (${esc(x.error)}). Retrying every 5 minutes.`)}</span>` : `${tr('Kopie im zweiten Ziel', 'Copy in the second target')} ${x.target ? `<b>${esc(x.target)}</b>` : ''}${x.last ? `, ${tr('zuletzt geprüft', 'last checked')} ${esc(fmt(x.last))}` : ''}.${same ? ` <span class="warn">${tr('Das liegt noch auf demselben Server. In der .env kannst du unter BACKUP_ZIEL z. B. dein NAS eintragen.', 'This is still on the same server. Set BACKUP_ZIEL in .env, for example to your NAS.')}</span>` : ''}`;
  const m = modal(`<h3>${tr('Sicherungen', 'Backups')}</h3><p class="mini">${tr(`Jede Nacht ab ${info.hour} Uhr automatisch, wenn sich etwas geändert hat, und vor jedem Ersetzen des Stammbaums.`, `Automatically every night from ${info.hour}:00 if something changed, and before the family tree is replaced.`)} ${ext}</p>
<div class="list" id="bl">${info.items.map((it, i) => `<div class="union sg"><div><b>${esc(fmt(it.time))}</b><div class="mini">${esc({ automatisch: tr('automatisch', 'automatic'), manuell: tr('manuell', 'manual'), 'vor-neu': tr('vor dem Leeren', 'before clearing'), 'vor-beispiel': tr('vor dem Laden des Beispiels', 'before loading the example'), 'vor-datei-oeffnen': tr('vor dem Öffnen einer Datei', 'before opening a file'), 'vor-wiederherstellung': tr('vor einer Wiederherstellung', 'before a restore'), 'vor-grosser-loeschung': tr('vor einer großen Löschung', 'before a large deletion') }[it.label] || it.label)} · ${(it.size / 1024).toLocaleString(LOC, { maximumFractionDigits: 0 })} KB</div></div><div><button class="btn" data-dl="${i}">${tr('Herunterladen', 'Download')}</button><button class="btn" data-re="${i}">${tr('Wiederherstellen', 'Restore')}</button></div></div>`).join('') || `<p class="mini" style="padding:8px">${tr('Noch keine Sicherungen vorhanden.', 'No backups yet.')}</p>`}</div>
<div class="foot"><button class="btn" id="bn">${tr('Jetzt sichern', 'Back up now')}</button><button class="btn primary" id="bx">${tr('Schließen', 'Close')}</button></div>`);
  m.firstChild.style.width = 'min(660px,94vw)';
  $('#bx').onclick = closeModal; m.onclick = (e) => { if (e.target === m) closeModal(); };
  $('#bn').onclick = async () => { try { const n = await Store.backup('manuell'); toast(n ? tr('Sicherung angelegt', 'Backup created') : tr('Der Stammbaum ist noch leer', 'The family tree is still empty')); setTimeout(backupDialog, 400); } catch (e) { alert(tr(`Sicherung fehlgeschlagen: ${e.message}`, `Backup failed: ${e.message}`)); } };
  $('#bl').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const it = info.items[+(b.dataset.dl ?? b.dataset.re)];
    let d; try { d = (await Store.api('backups/' + it.name)).data; } catch (err) { alert(err.message); return; }
    if (b.dataset.dl) return download(new Blob([JSON.stringify(d)], { type: 'application/json' }), it.name);
    if (!confirm(tr(`Stand vom ${fmt(it.time)} (${Object.keys(d.persons).length} Personen) wiederherstellen? Der jetzige Stand wird vorher gesichert.`, `Restore the state of ${fmt(it.time)} (${Object.keys(d.persons).length} people)? The current state is backed up first.`))) return;
    closeModal(); await replaceDoc(normalize(d), 'vor Wiederherstellung', tr('Sicherung wiederhergestellt', 'Backup restored'));
  };
}

/* ================= Familienbuch (A4) ================= */
async function bookDialog(pid) {
  if (!Object.keys(doc.persons).length) return;
  const P0 = pid && doc.persons[pid];
  const m = modal(`<h3>${tr('Familienbuch (A4)', 'Family book (A4)')}</h3><div class="exp"><div class="expc">
<label class="f">${tr('Umfang', 'Scope')}<select id="kWho"><option value="">${tr('Gesamter Stammbaum', 'Whole family tree')}</option>${P0 ? `<option value="1" selected>${tr('Stammbaum von', 'Family tree of')} ${esc(fullName(P0))}</option>` : ''}</select></label>
${P0 ? `<label class="chk"><input type="checkbox" id="kCol" checked> ${tr('Onkel, Tanten &amp; Cousins aufnehmen', 'Include uncles, aunts &amp; cousins')}</label>` : ''}
<label class="f">${tr('Titel', 'Title')}<input id="kTitle" value="${esc(P0 && P0.last ? tr('Familie ' + P0.last, P0.last + ' family') : doc.meta.name || tr('Unser Stammbaum', 'Our family tree'))}"></label>
<label class="f">${tr('Untertitel', 'Subtitle')}<input id="kSub" placeholder="${tr('z. B. Weihnachten 2026', 'e.g. Christmas 2026')}"></label>
<label class="chk"><input type="checkbox" id="kNotes" checked> ${tr('Notizen abdrucken', 'Print notes')}</label>
<label class="f">${tr('Stil', 'Style')}<select id="kTheme"><option value="paper">${tr('Papier (cremefarben)', 'Paper (cream)')}</option><option value="white">${tr('Weiß (sparsam drucken)', 'White (saves ink)')}</option></select></label>
<div id="kInfo" class="mini"></div><div class="row2"><button class="btn primary" id="kPrint">${tr('Drucken / als PDF sichern', 'Print / save as PDF')}</button></div>
<p class="mini">${tr('Im Druckdialog A4 wählen, Ränder „Keine“ und Hintergrundgrafiken einschalten.', 'In the print dialog choose A4, margins “None” and turn on background graphics.')}</p><button class="btn" id="kClose">${tr('Schließen', 'Close')}</button></div>
<div class="expp"><iframe id="kF" title="${tr('Vorschau', 'Preview')}"></iframe></div></div>`);
  m.firstChild.classList.add('wide');
  const draw = () => {
    const o = { focus: $('#kWho').value ? pid : null, collateral: $('#kCol') ? $('#kCol').checked : true, title: $('#kTitle').value || tr('Stammbaum', 'Family tree'), sub: $('#kSub').value, notes: $('#kNotes').checked, theme: $('#kTheme').value };
    if ($('#kCol')) $('#kCol').disabled = !o.focus;
    const r = Book.render($('#kF').contentDocument, doc, o);
    $('#kInfo').innerHTML = `<b>${r.pages}</b> ${tr('Seiten', 'pages')} · ${r.persons} ${tr('Personen', 'people')}${r.overview ? '' : '<br>' + tr('Die Gesamtübersicht entfällt, weil sie auf A4 unlesbar klein wäre.', 'The overview chart is left out because it would be too small to read on A4.')}`;
  };
  { const f = $('#kF'), k = Math.min(1, f.parentElement.clientWidth / 840); f.style.cssText = `width:815px;height:${Math.round(innerHeight * 0.66 / k)}px;transform:scale(${k});transform-origin:0 0;margin-bottom:${-Math.round(innerHeight * 0.66 / k * (1 - k))}px`; f.parentElement.style.overflow = 'hidden'; }
  let t; m.querySelectorAll('input,select').forEach((e) => e.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 200); }));
  draw();
  $('#kPrint').onclick = () => { const w = $('#kF').contentWindow; w.focus(); w.print(); };
  $('#kClose').onclick = closeModal; m.onclick = (e) => { if (e.target === m) closeModal(); };
}

/* ================= Poster-Export ================= */
const exportState = { kind: 'tree', up: 4, down: 2, siblings: true, collateral: false, size: 'A4', orient: 'auto', theme: 'paper' };
async function posterDialog(pid) {
  if (!Object.keys(doc.persons).length) return;
  if (!pid) { const r = await pickPerson({ title: tr('Für welche Person soll das Poster entstehen?', 'Which person should the poster be for?'), allowNew: false }); if (!r) return; pid = r.id; }
  const P0 = doc.persons[pid];
  const st = exportState;
  const depth = (id, v) => `<select id="${id}">${[[0, tr('keine', 'none')], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [99, tr('alle', 'all')]].map(([a, b]) => `<option value="${a}"${v === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const m = modal(`<h3>${tr('Poster / Druck', 'Poster / print')} – ${esc(fullName(P0))}</h3>
<div class="exp"><div class="expc">
<label class="f">${tr('Darstellung', 'Chart type')}<select id="xKind"><option value="tree">${tr('Stammbaum', 'Family tree')}</option><option value="fan"${st.kind === 'fan' ? ' selected' : ''}>${tr('Ahnenfächer (nur Vorfahren)', 'Fan chart (ancestors only)')}</option><option value="all">${tr('Gesamter Stammbaum (alle Personen)', 'Whole family tree (everyone)')}</option></select></label>
<label class="f">${tr('Titel', 'Title')}<input id="xTitle" value="${esc(tr('Stammbaum ' + (P0.last ? 'der Familie ' + P0.last : 'von ' + fullName(P0)), P0.last ? 'The ' + P0.last + ' family tree' : 'Family tree of ' + fullName(P0)))}"></label>
<label class="f">${tr('Untertitel', 'Subtitle')}<input id="xSub" placeholder="${tr('z. B. Ausgang', 'e.g. Starting with')}: ${esc(fullName(P0))}"></label>
<div class="grid"><label class="f">${tr('Vorfahren (Generationen)', 'Ancestors (generations)')}${depth('xUp', st.up)}</label><label class="f">${tr('Nachkommen (Generationen)', 'Descendants (generations)')}${depth('xDown', st.down)}</label></div>
<label class="chk"><input type="checkbox" id="xSib"${st.siblings ? ' checked' : ''}> ${tr('Geschwister zeigen', 'Show siblings')}</label>
<label class="chk"><input type="checkbox" id="xCol"${st.collateral ? ' checked' : ''}> ${tr('Onkel, Tanten &amp; Cousins zeigen', 'Show uncles, aunts &amp; cousins')}</label>
<div class="grid"><label class="f">${tr('Papier', 'Paper')}<select id="xSize"><option value="A4"${st.size === 'A4' ? ' selected' : ''}>A4</option><option value="A3"${st.size === 'A3' ? ' selected' : ''}>A3</option></select></label>
<label class="f">${tr('Ausrichtung', 'Orientation')}<select id="xOri"><option value="auto">${tr('automatisch', 'automatic')}</option><option value="land">${tr('Querformat', 'Landscape')}</option><option value="port">${tr('Hochformat', 'Portrait')}</option></select></label></div>
<label class="f">${tr('Stil', 'Style')}<select id="xTheme"><option value="paper">${tr('Papier (cremefarben)', 'Paper (cream)')}</option><option value="white">${tr('Weiß (sparsam drucken)', 'White (saves ink)')}</option></select></label>
<div id="xInfo" class="mini"></div>
<div class="row2"><button class="btn primary" id="xPdf">${tr('Als PDF / Drucken', 'PDF / print')}</button></div>
<div class="row2"><button class="btn" id="xPng">PNG (300 dpi)</button><button class="btn" id="xSvg">SVG</button></div>
<button class="btn" id="xClose" style="width:100%">${tr('Schließen', 'Close')}</button></div>
<div class="expp" id="xPrev"></div></div>`);
  m.firstChild.classList.add('wide');
  $('#xOri').value = st.orient; $('#xTheme').value = st.theme;
  let cur = null;
  const opts = () => ({ kind: $('#xKind').value, up: +$('#xUp').value, down: +$('#xDown').value, siblings: $('#xSib').checked, collateral: $('#xCol').checked, size: $('#xSize').value, orient: $('#xOri').value, theme: $('#xTheme').value, title: $('#xTitle').value || tr('Stammbaum', 'Family tree'), sub: $('#xSub').value });
  const refresh = () => {
    const o = opts(); for (const id of ['#xDown', '#xSib', '#xCol']) $(id).disabled = o.kind !== 'tree';
    $('#xUp').disabled = o.kind === 'all';
    Object.assign(st, { kind: o.kind, up: o.up, down: o.down, siblings: o.siblings, collateral: o.collateral, size: o.size, orient: o.orient, theme: o.theme });
    try { cur = Poster.build(doc, o.kind === 'all' ? null : pid, o); } catch (e) { $('#xPrev').textContent = tr('Vorschau nicht möglich: ', 'Preview not possible: ') + e.message; return; }
    $('#xPrev').innerHTML = cur.svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'style="width:100%;height:auto;display:block"');
    const bad = cur.minPt < 5.5;
    $('#xInfo').innerHTML = `${cur.persons} ${tr('Personen', 'people')} · ${cur.rows} ${tr('Generationen', 'generations')} · ${Math.round(cur.mm[0])}×${Math.round(cur.mm[1])} mm<br>${tr('Kleinste Schrift ca.', 'Smallest text approx.')} <b${bad ? ' style="color:var(--danger)"' : ''}>${cur.minPt.toFixed(1)} pt</b>${bad ? tr(' – zu klein zum Lesen: ', ' – too small to read: ') + (o.kind === 'all' ? tr('als SVG im Copyshop groß drucken lassen oder das Familienbuch nehmen', 'print the SVG large at a copy shop or use the family book') : tr('weniger Generationen wählen oder A3 nehmen', 'choose fewer generations or A3')) : ''}`;
  };
  let tmr; const later = () => { clearTimeout(tmr); tmr = setTimeout(refresh, 120); };
  m.querySelectorAll('input,select').forEach((e) => { e.addEventListener('input', later); e.addEventListener('change', later); });
  refresh();
  const fname = () => (opts().title || tr('Stammbaum', 'Family tree')).replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '-') || tr('Stammbaum', 'Family-tree');
  const dl = download;
  $('#xSvg').onclick = () => dl(new Blob([cur.svg], { type: 'image/svg+xml' }), fname() + '.svg');
  $('#xPng').onclick = () => {
    const sc = 300 / 25.4, w = Math.round(cur.mm[0] * sc), h = Math.round(cur.mm[1] * sc);
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h); c.toBlob((b) => dl(b, fname() + '.png'), 'image/png'); };
    img.onerror = () => toast(tr('PNG-Erstellung fehlgeschlagen – bitte SVG oder PDF nehmen', 'PNG creation failed – please use SVG or PDF'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cur.svg);
  };
  $('#xPdf').onclick = () => {
    const o = opts(); const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const d = f.contentDocument; d.open();
    d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>@page{size:${o.size} ${cur.land ? 'landscape' : 'portrait'};margin:0}html,body{margin:0;padding:0}svg{display:block;width:${cur.mm[0]}mm;height:${cur.mm[1]}mm}</style></head><body>${cur.svg}</body></html>`);
    d.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 400);
    toast(tr('Im Druckdialog „Als PDF sichern“ wählen · Ränder: keine', 'Choose “Save as PDF” in the print dialog · margins: none'));
  };
  const done = () => { closeModal(); };
  $('#xClose').onclick = done; m.onclick = (e) => { if (e.target === m) done(); };
}

/* ================= Seitenleiste ================= */
const UKINDS = [['ehe', tr('Ehe', 'married')], ['partner', tr('Partnerschaft', 'partnership')], ['verlobt', tr('verlobt', 'engaged')], ['geschieden', tr('geschieden', 'divorced')], ['getrennt', tr('getrennt', 'separated')], ['verwitwet', tr('verwitwet', 'widowed')]];
const FIELDS = [
  ['first', tr('Vorname(n)', 'First name(s)'), 'text', 'full'], ['last', tr('Nachname', 'Last name'), 'text'], ['maiden', tr('Geburtsname', 'Birth name'), 'text'],
  ['gender', tr('Geschlecht', 'Gender'), 'gender'], ['birth', tr('Geboren (z. B. 03.05.1950)', 'Born (e.g. 1950-05-03)'), 'text'], ['birthPlace', tr('Geburtsort', 'Place of birth'), 'text', 'full'],
  ['death', tr('Gestorben', 'Died'), 'text'], ['deathPlace', tr('Sterbeort', 'Place of death'), 'text'], ['dead', tr('verstorben (Datum unbekannt)', 'deceased (date unknown)'), 'check', 'full'],
  ['job', tr('Beruf', 'Job'), 'text', 'full'], ['notes', tr('Notizen', 'Notes'), 'area', 'full'],
];
function panelWarn(id) {
  const ws = Checks.run(doc, false).filter((w) => w.ids.includes(id));
  if (!ws.length) return '';
  return `<div class="sec"><h4>${tr('Prüfung', 'Check')}</h4>${ws.map((w) => `<div class="warnrow ${w.level}">${w.level === 'fehler' ? '⛔' : w.level === 'warnung' ? '⚠️' : 'ℹ️'} ${esc(w.text)}</div>`).join('')}</div>`;
}
function chip(id) { const p = doc.persons[id]; return `<button class="chip ${gcls(p)}" data-go="${id}">${esc(fullName(p))}<small>${esc(yr(p.birth))}</small></button>`; }
function renderPanel() {
  const el = $('#panel');
  const p = selected && doc.persons[selected];
  document.body.classList.toggle('panel-open', !!p);
  if (!p) { el.hidden = true; return; }
  const wasHidden = el.hidden; el.hidden = false;
  const scroll = el.scrollTop;
  const img = p.photo && doc.photos[p.photo];
  const fields = FIELDS.map(([k, label, type, cls]) => {
    const c = cls ? ' class="full f"' : ' class="f"';
    if (type === 'gender') return `<label class="f">${label}<select data-f="gender">${[['', '–'], ['m', tr('männlich', 'male')], ['f', tr('weiblich', 'female')], ['d', tr('divers', 'diverse')]].map(([v, t]) => `<option value="${v}"${p.gender === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (type === 'check') return `<label class="chk full" style="grid-column:1/-1"><input type="checkbox" data-f="dead"${p.dead ? ' checked' : ''}> ${label}</label>`;
    if (type === 'area') return `<label${c.replace('class="', 'class="f ').replace('f f', 'f')}>${label}<textarea data-f="${k}">${esc(p[k])}</textarea></label>`;
    return `<label class="f${cls ? ' full' : ''}">${label}<input data-f="${k}" value="${esc(p[k])}" autocomplete="off"></label>`;
  }).join('');
  const parentU = p.parentUnion && doc.unions[p.parentUnion];
  const parents = parentU ? [parentU.a, parentU.b].filter(Boolean) : [];
  const sibs = parentU ? childrenOf(parentU.id).filter((c) => c !== p.id) : [];
  const unions = unionsOf(p.id).map((u) => {
    const o = otherOf(u, p.id); const kids = childrenOf(u.id);
    return `<div class="union"><div class="uh">${o ? chip(o) : `<span class="mini">${tr('Kinder ohne Partner/in', 'Children without partner')}</span>`}${o ? `<button class="linkbtn danger" data-rmu="${u.id}">${tr('entfernen', 'remove')}</button>` : ''}</div>
${o ? `<div class="grid"><label class="f">${tr('Art', 'Type')}<select data-u="${u.id}" data-uf="kind">${UKINDS.map(([v, t]) => `<option value="${v}"${(u.kind || 'ehe') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="f">${(u.kind || 'ehe') === 'ehe' || u.kind === 'geschieden' || u.kind === 'verwitwet' ? tr('Heirat', 'Married') : tr('Seit', 'Since')}<input data-u="${u.id}" data-uf="date" value="${esc(u.date || '')}" placeholder="${tr('z. B.', 'e.g.')} 1955"></label>${['geschieden', 'getrennt', 'verwitwet'].includes(u.kind) ? `<label class="f full">${u.kind === 'geschieden' ? tr('Scheidung', 'Divorce') : u.kind === 'getrennt' ? tr('Trennung', 'Separation') : tr('Tod des Partners', 'Partner died')}<input data-u="${u.id}" data-uf="endDate" value="${esc(u.endDate || '')}" placeholder="${tr('z. B.', 'e.g.')} 1975"></label>` : ''}</div>` : ''}
${kids.length ? `<div class="mini" style="margin:8px 0 4px">${tr('Kinder', 'Children')}</div><div class="rel">${kids.sort(byName).map(chip).join('')}</div>` : ''}</div>`;
  }).join('');
  el.innerHTML = `<button class="x" data-act="close" title="${tr('Schließen (Esc)', 'Close (Esc)')}">✕</button>
<div class="ph ${gcls(p)}" style="--gc:var(--${p.gender || 'n'})"><div class="pic" data-act="photo" title="${tr('Foto wählen', 'Choose photo')}">${img ? `<img src="${img}" alt="">` : esc(initials(p))}<span>${tr('Foto ändern', 'Change photo')}</span></div><div><h3>${esc(fullName(p))}</h3><small>${esc(lifeSpan(p))} ${esc(ageText(p) ? '· ' + ageText(p) : '')}</small>${img ? `<br><button class="linkbtn danger" data-act="rmphoto">${tr('Foto entfernen', 'Remove photo')}</button>` : ''}</div></div>
<div class="row2"><button class="btn primary" data-act="tree">${tr('Stammbaum dieser Person', 'Family tree of this person')}</button></div><div class="row2"><button class="btn" data-act="fan">${tr('Ahnenfächer', 'Fan chart')}</button><button class="btn" data-act="center">${tr('Im Gesamtbaum', 'In full tree')}</button></div>
<div class="sec"><h4>${tr('Familie hinzufügen', 'Add family')}</h4><div class="add"><button class="btn" data-add="parent">${tr('＋ Elternteil', '＋ Parent')}</button><button class="btn" data-add="partner">${tr('＋ Partner/in', '＋ Partner')}</button><button class="btn" data-add="child">${tr('＋ Kind', '＋ Child')}</button><button class="btn" data-add="sibling">${tr('＋ Geschwister', '＋ Sibling')}</button></div></div>
<div class="sec"><h4>${tr('Angaben', 'Details')}</h4><div class="grid">${fields}</div></div>
<div class="sec"><h4>${tr('Beziehungen', 'Relationships')}</h4>
${parents.length ? `<div class="mini">${tr('Eltern', 'Parents')} <button class="linkbtn" data-act="unlink">${tr('Verknüpfung lösen', 'Unlink')}</button></div><div class="rel">${parents.map(chip).join('')}</div><label class="f" style="margin-bottom:8px">${tr('Abstammung', 'Parentage')}<select data-pt="1">${[['bio', tr('leiblich', 'biological')], ['adopt', tr('adoptiert', 'adopted')], ['pflege', tr('Pflegekind', 'foster child')]].map(([v, t]) => `<option value="${v}"${(p.parentType || 'bio') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : `<div class="mini" style="margin-bottom:8px">${tr('Keine Eltern eingetragen', 'No parents entered')}</div>`}
${sibs.length ? `<div class="mini">${tr('Geschwister', 'Siblings')}</div><div class="rel">${sibs.sort(byName).map(chip).join('')}</div>` : ''}
${unions || `<div class="mini">${tr('Keine Partner/innen oder Kinder', 'No partners or children')}</div>`}</div>
${panelWarn(p.id)}
<div class="sec"><h4>${tr('Drucken', 'Print')}</h4><button class="btn" data-act="poster" style="width:100%">${tr('Grafik auf einer Seite (A4 / A3) …', 'One-page chart (A4 / A3) …')}</button><button class="btn" data-act="book" style="width:100%;margin-top:6px">${tr('Familienbuch dieser Person (A4) …', 'Family book of this person (A4) …')}</button></div>
<div class="sec"><h4>${tr('Verwandtschaft', 'Relationship')}</h4><button class="btn" data-act="relcheck" style="width:100%">${tr('Verhältnis zu einer Person prüfen …', 'Relationship to another person …')}</button><label class="chk" style="margin-top:8px"><input type="checkbox" id="showRel"${view.showRel ? ' checked' : ''}> ${tr('Verwandtschaft auf allen Karten anzeigen', 'Show relationship on all cards')}</label></div>
<div class="sec row2"><button class="btn" data-act="merge">${tr('Doppelt? Zusammenführen …', 'Duplicate? Merge …')}</button><button class="btn danger" data-act="delete">${tr('Löschen', 'Delete')}</button></div>`;
  if (!wasHidden) el.scrollTop = scroll;
}

/* ================= Ansichten ================= */
const personMode = () => view.mode === 'person';
function showPersonTree(id, kind) { view.list = false; view.mode = 'person'; view.kind = kind || (view.kind === 'fan' ? 'family' : view.kind); view.focus = id; selected = id; render(); renderPanel(); setTimeout(() => fit(true), 30); }
function showAll() { view.list = false; view.mode = 'all'; view.focus = null; render(); setTimeout(() => (selected && current.nodes[selected] ? centerOn(selected, 0.6) : fit(true)), 30); }
async function setView(v) {
  if (v === 'all') return showAll();
  if (v === 'list') { view.list = true; render(); return; }
  let id = selected || view.focus;
  if (!id || !doc.persons[id]) { if (!Object.keys(doc.persons).length) return; const p = await pickPerson({ title: tr('Für welche Person?', 'For which person?'), allowNew: false }); if (!p) return; id = p.id; }
  showPersonTree(id, v);
}
function setLayout(m) {
  if (m === 'free' && (view.mode === 'person' || view.list)) showAll();
  if (m === view.layout) return;
  view.layout = m;
  if (m === 'free') { compute(); pushUndo(); for (const [id, n] of Object.entries(current.nodes)) doc.persons[id].pos = { x: n.x, y: n.y }; }
  changed({ animate: true }); try { localStorage.setItem('stb-layout', m); } catch {}
  toast(m === 'free' ? tr('Frei: Karten lassen sich jetzt verschieben', 'Free: cards can now be moved') : tr('Auto: Anordnung wird automatisch berechnet', 'Auto: the layout is calculated automatically'));
}
function arrangeAll() {
  pushUndo();
  if (view.layout === 'free') { for (const p of Object.values(doc.persons)) delete p.pos; compute(); for (const [id, n] of Object.entries(current.nodes)) doc.persons[id].pos = { x: n.x, y: n.y }; }
  changed({ animate: true, fit: true });
}

/* ================= Beispiel ================= */
function loadDemo() {
  const prev = doc; doc = emptyDoc(); doc.meta.name = tr('Familie Müller (Beispiel)', 'Müller family (example)');
  const P = (first, last, g, birth, death, place, extra) => newPerson(Object.assign({ first, last, gender: g, birth: String(birth), death: death ? String(death) : '', birthPlace: place || '' }, extra || {}));
  const U = (a, b, kind, date) => { const u = { id: uid(), a, b, kind: kind || 'ehe', date: date ? String(date) : '' }; doc.unions[u.id] = u; return u.id; };
  const C = (u, ...ids) => ids.forEach((i) => (doc.persons[i].parentUnion = u));
  const heinrich = P('Heinrich', 'Müller', 'm', 1901, 1978, 'Leipzig', { job: tr('Tischlermeister', 'Master carpenter') }), anna = P('Anna', 'Weber', 'f', 1905, 1989, 'Dresden', { maiden: 'Weber' });
  const karl = P('Karl', 'Schmidt', 'm', 1898, 1970, 'Halle'), elise = P('Elise', 'Braun', 'f', 1902, 1990, 'Erfurt');
  const u1 = U(heinrich, anna, 'ehe', 1926), u2 = U(karl, elise, 'ehe', 1927);
  const walter = P('Walter', 'Müller', 'm', 1928, 2005, 'Leipzig', { job: tr('Ingenieur', 'Engineer') }), ingrid = P('Ingrid', 'Becker', 'f', 1931, '', 'Leipzig', { maiden: 'Müller' }), hans = P('Hans', 'Müller', 'm', 1934, 2012, 'Leipzig');
  C(u1, walter, ingrid, hans);
  const marg = P('Margarete', 'Müller', 'f', 1930, 2018, 'Halle', { maiden: 'Schmidt', job: tr('Lehrerin', 'Teacher') }), peter = P('Peter', 'Schmidt', 'm', 1933, '', 'Halle');
  C(u2, marg, peter);
  const uw = U(walter, marg, 'ehe', 1955);
  const thomas = P('Thomas', 'Müller', 'm', 1957, '', 'Leipzig', { job: tr('Arzt', 'Doctor') }), sabine = P('Sabine', 'Klein', 'f', 1960, '', 'Leipzig', { maiden: 'Müller' }), michael = P('Michael', 'Müller', 'm', 1963, '', 'Berlin');
  C(uw, thomas, sabine, michael);
  const klaus = P('Klaus', 'Becker', 'm', 1929, 2001, 'Jena'); const ui = U(klaus, ingrid, 'verwitwet', 1956); doc.unions[ui].endDate = '2001';
  const claudia = P('Claudia', 'Hoffmann', 'f', 1958, '', 'Leipzig', { maiden: 'Becker' }), stefan = P('Stefan', 'Becker', 'm', 1961, '', 'Leipzig');
  C(ui, claudia, stefan);
  const renate = P('Renate', 'Vogel', 'f', 1936, '', 'Plauen'), gisela = P('Gisela', 'Neumann', 'f', 1940, 2020, 'Gera');
  const uh1 = U(hans, renate, 'geschieden', 1958), uh2 = U(hans, gisela, 'ehe', 1961); doc.unions[uh1].endDate = '1960';
  const martina = P('Martina', 'Müller', 'f', 1959, '', 'Leipzig'), andreas = P('Andreas', 'Müller', 'm', 1962, '', 'Leipzig');
  C(uh1, martina); C(uh2, andreas);
  const frank = P('Frank', 'Neumann', 'm', 1958, '', 'Gera'); const ug = U(gisela, null); C(ug, frank);
  const ursula = P('Ursula', 'Hartmann', 'f', 1935, '', 'Halle'); const up = U(peter, ursula, 'ehe', 1957);
  const birgit = P('Birgit', 'Schmidt', 'f', 1960, '', 'Halle'); C(up, birgit);
  const julia = P('Julia', 'Müller', 'f', 1959, '', 'Hamburg', { maiden: 'Fischer' }); const ut = U(thomas, julia, 'ehe', 1983);
  const lukas = P('Lukas', 'Müller', 'm', 1985, '', 'Leipzig'), anna2 = P('Anna', 'Müller', 'f', 1988, '', 'Leipzig'); C(ut, lukas, anna2);
  const markus = P('Markus', 'Klein', 'm', 1958, '', 'Magdeburg'); const us = U(markus, sabine, 'ehe', 1988);
  const felix = P('Felix', 'Klein', 'm', 1990, '', 'Leipzig'), lea = P('Lea', 'Klein', 'f', 1992, '', 'Leipzig'); C(us, felix, lea);
  const petra = P('Petra', 'Müller', 'f', 1965, '', 'Kiel', { maiden: 'Wolf' }); const um = U(michael, petra, 'partner', 1989);
  const jonas = P('Jonas', 'Müller', 'm', 1991, '', 'Berlin'); C(um, jonas);
  const dirk = P('Dirk', 'Hoffmann', 'm', 1956, '', 'Dresden'); const uc = U(dirk, claudia, 'ehe', 1984);
  const nina = P('Nina', 'Hoffmann', 'f', 1986, '', 'Leipzig'), tim = P('Tim', 'Hoffmann', 'm', 1989, '', 'Leipzig'); C(uc, nina, tim);
  const katrin = P('Katrin', 'Becker', 'f', 1963, '', 'Jena', { maiden: 'Schulz' }); const ust = U(stefan, katrin, 'ehe', 1988);
  const marie = P('Marie', 'Becker', 'f', 1990, '', 'Leipzig'); C(ust, marie);
  const ua = U(andreas, null); const sven = P('Sven', 'Müller', 'm', 1994, '', 'Leipzig', { parentType: 'adopt' }); C(ua, sven);
  const emma = P('Emma', 'Müller', 'f', 1987, '', 'Köln', { maiden: 'Richter' }); const ul = U(lukas, emma, 'ehe', 2012);
  const mia = P('Mia', 'Müller', 'f', 2015, '', 'Leipzig'), ben = P('Ben', 'Müller', 'm', 2018, '', 'Leipzig'); C(ul, mia, ben);
  const ut2 = U(tim, lea, 'ehe', 2014); const paul = P('Paul', 'Hoffmann', 'm', 2016, '', 'Leipzig'), lotta = P('Lotta', 'Hoffmann', 'f', 2019, '', 'Leipzig'); C(ut2, paul, lotta);
  const jan = P('Jan', 'Weiß', 'm', 1958, '', 'Halle'); const ubj = U(jan, birgit, 'ehe', 1985);
  const clara = P('Clara', 'Weiß', 'f', 1987, '', 'Halle'); C(ubj, clara);
  const demo = doc; doc = prev; return demo;
}

/* ================= Interaktion ================= */
let drag = null, pinch = null;
const canvas = $('#canvas'), touches = new Map();
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('#empty .box,#flat,.fold')) return;
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  canvas.setPointerCapture(e.pointerId);
  if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; if (drag) drag.moved = true; return; }
  const card = e.target.closest('.card');
  drag = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, id: card ? card.dataset.id : null, moved: false, undone: false };
  if (drag.id && current.nodes[drag.id]) drag.n0 = { ...current.nodes[drag.id] };
});
canvas.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && touches.size >= 2) {
    const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, r = canvas.getBoundingClientRect();
    cam.x += x - pinch.x; cam.y += y - pinch.y; zoomAt(d / pinch.d, x - r.left, y - r.top); pinch = { d, x, y }; return;
  }
  if (!drag || pinch) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 9 : 4)) return;
  if (!drag.moved) { drag.moved = true; canvas.classList.add('grabbing'); }
  if (drag.id && view.layout === 'free' && view.mode === 'all') {
    if (!drag.undone) { pushUndo(); drag.undone = true; }
    doc.persons[drag.id].pos = { x: Math.round((drag.n0.x + dx / cam.k) / 10) * 10, y: Math.round((drag.n0.y + dy / cam.k) / 10) * 10 };
    render();
  } else { cam.x = drag.cx + dx; cam.y = drag.cy + dy; applyCam(); }
});
function pointerEnd(e) {
  touches.delete(e.pointerId);
  if (pinch) { if (!touches.size) { pinch = null; drag = null; } return; }
  if (!drag) return;
  const d = drag; drag = null; canvas.classList.remove('grabbing');
  if (e.type === 'pointercancel') return;
  if (!d.moved) select(d.id);
  else if (d.undone) { scheduleSave(); renderPanel(); }
}
canvas.addEventListener('pointerup', pointerEnd); canvas.addEventListener('pointercancel', pointerEnd);
$('#cards').addEventListener('click', (e) => { const b = e.target.closest('.fold'); if (b) toggleFold(b.closest('.card').dataset.id, b.dataset.fold); });
$('#flat').addEventListener('click', (e) => {
  const h = e.target.closest('[data-sort]');
  if (h) { view.desc = view.sort === h.dataset.sort ? !view.desc : false; view.sort = h.dataset.sort; renderList(); return; }
  const x = e.target.closest('[data-id]'); if (x) select(x.dataset.id);
});
$('#flat').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) select(e.target.dataset.id); });
$('#flat').addEventListener('input', (e) => { if (e.target.id === 'lq') { view.q = e.target.value; renderList(); } });
$('#flat').addEventListener('dblclick', (e) => { const x = e.target.closest('[data-id]'); if (x) showPersonTree(x.dataset.id, view.list ? 'family' : 'fan'); });
canvas.addEventListener('mouseover', (e) => {
  const c = e.target.closest('.card'); if (!c || !selected || c.dataset.id === selected) return;
  const r = Relation.relate(doc, selected, c.dataset.id).items;
  c.title = r.length ? r.map((x) => Relation.sentence(doc, selected, c.dataset.id, x.label)).join('\n') : tr('Keine Verwandtschaft eingetragen', 'No relationship entered');
});
canvas.addEventListener('dblclick', (e) => { if (e.target.closest('.fold')) return; const c = e.target.closest('.card'); if (c) showPersonTree(c.dataset.id); });
canvas.addEventListener('wheel', (e) => {
  if (e.target.closest('#flat')) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const mouse = !e.ctrlKey && e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50;
  if (e.ctrlKey || mouse) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  else { cam.x -= e.deltaX; cam.y -= e.deltaY; applyCam(); }
}, { passive: false });

$('#zIn').onclick = () => { const v = viewport(); camAnim(() => zoomAt(1.3, v.w / 2, v.h / 2)); };
$('#zOut').onclick = () => { const v = viewport(); camAnim(() => zoomAt(1 / 1.3, v.w / 2, v.h / 2)); };
$('#zFit').onclick = () => fit(true);
$('#btnLang').onclick = async () => { try { await Store.flush(); } catch { /* bleibt im Browser-Puffer */ } I18N.set(tr('en', 'de')); };
$('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
$('#btnArrange').onclick = arrangeAll;
$('#btnRel').onclick = () => relationDialog(selected);
$('#btnCheck').onclick = checkDialog;
document.querySelectorAll('#viewSeg button').forEach((b) => (b.onclick = () => setView(b.dataset.v)));
$('#btnFree').onclick = () => setLayout(view.layout === 'free' ? 'auto' : 'free');
$('#btnSuggest').onclick = suggestDialog;
$('#btnTheme').onclick = () => { const r = document.documentElement; const d = r.dataset.theme === 'dark' ? 'light' : 'dark'; r.dataset.theme = d; render(); try { localStorage.setItem('stb-theme', d); } catch {} };
$('#treeName').addEventListener('input', (e) => { doc.meta.name = e.target.value; scheduleSave(); });

$('#viewbar').addEventListener('click', async (e) => {
  if (e.target.closest('#vbPick')) { const p = await pickPerson({ title: tr('Für welche Person?', 'For which person?'), allowNew: false }); if (p) showPersonTree(p.id, view.kind); }
  if (e.target.id === 'vbUnfold') { view.folds = []; saveFolds(); render({ animate: true }); setTimeout(() => fit(true), 30); }
});
$('#viewbar').addEventListener('change', (e) => {
  if (e.target.id === 'vbUp') view.up = +e.target.value;
  if (e.target.id === 'vbDown') view.down = +e.target.value;
  if (e.target.id === 'vbCol') view.collateral = e.target.checked;
  render({ animate: true }); setTimeout(() => fit(true), 30);
});

// Datei-Menü
for (const [btn, menu] of [['#btnFile', '#fileMenu'], ['#btnTools', '#toolMenu']]) $(btn).onclick = (e) => { e.stopPropagation(); const m = $(menu), h = m.hidden; $('#fileMenu').hidden = $('#toolMenu').hidden = true; m.hidden = !h; };
$('#toolMenu').addEventListener('click', () => { $('#toolMenu').hidden = true; });
document.addEventListener('click', (e) => { if (!e.target.closest('.menuwrap')) $('#fileMenu').hidden = $('#toolMenu').hidden = true; if (!e.target.closest('.search')) $('#results').hidden = true; });
async function startNew() {
  if (Object.keys(doc.persons).length && !confirm(tr('Einen neuen, leeren Stammbaum beginnen? Der aktuelle Stand wird vorher gesichert.', 'Start a new, empty family tree? The current state is backed up first.'))) return;
  await replaceDoc(emptyDoc(), 'vor Neu');
}
async function startDemo() {
  if (Object.keys(doc.persons).length && !confirm(tr('Den aktuellen Stammbaum durch das Beispiel ersetzen? Der aktuelle Stand wird vorher gesichert.', 'Replace the current family tree with the example? The current state is backed up first.'))) return;
  await replaceDoc(loadDemo(), 'vor Beispiel');
}
async function firstPerson() {
  pushUndo(); const id = newPerson({}); selected = id; changed({ panel: true }); setTimeout(() => { fit(false); const f = $('#panel [data-f="first"]'); if (f) f.focus(); }, 30);
}
$('#fileMenu').addEventListener('click', async (e) => {
  const a = e.target.closest('button')?.dataset.a; if (!a) return; $('#fileMenu').hidden = true;
  if (a === 'save') saveFile(); if (a === 'csv') saveCsv(); if (a === 'open') $('#fileIn').click(); if (a === 'demo') startDemo(); if (a === 'new') startNew(); if (a === 'poster') posterDialog(selected); if (a === 'book') bookDialog(selected); if (a === 'backup') backupDialog(); if (a === 'person') firstPerson();
  if (a === 'logout') { try { await Store.flush(); await Store.api('logout', { method: 'POST' }); location.reload(); } catch (err) { alert(err.message); } }
});
$('#fileIn').onchange = (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; };
$('#empty').addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.e; if (a === 'first') firstPerson(); if (a === 'demo') startDemo(); if (a === 'open') $('#fileIn').click(); });

// Suche
const sIn = $('#search');
function searchFill() {
  const q = sIn.value.trim().toLowerCase(); const box = $('#results');
  if (!q) { box.hidden = true; return; }
  const ids = personList().filter((id) => fullName(doc.persons[id]).toLowerCase().includes(q) || (doc.persons[id].maiden || '').toLowerCase().includes(q)).slice(0, 12);
  box.innerHTML = ids.length ? ids.map((id, i) => { const p = doc.persons[id]; return `<button data-id="${id}"${i === 0 ? ' class="on"' : ''}>${esc(fullName(p))} <small>${esc(lifeSpan(p))} ${esc(p.birthPlace || '')}</small></button>`; }).join('') : '<div class="mini" style="padding:8px 10px">' + tr('Niemand gefunden', 'No one found') + '</div>';
  box.hidden = false;
}
function goTo(id) {
  $('#results').hidden = true; sIn.value = ''; sIn.blur();
  if (!view.list && !current.nodes[id]) reveal(id);
  select(id); if (view.list) { const t = $(`#flat tr[data-id="${CSS.escape(id)}"]`); if (t) t.scrollIntoView({ block: 'center' }); } else setTimeout(() => centerOn(id, 0.8), 30);
}
sIn.addEventListener('input', searchFill);
sIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $('#results button'); if (b) goTo(b.dataset.id); } if (e.key === 'Escape') { sIn.value = ''; $('#results').hidden = true; sIn.blur(); } });
$('#results').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) goTo(b.dataset.id); });

// Seitenleiste
const panel = $('#panel');
panel.addEventListener('input', (e) => {
  const t = e.target; const p = doc.persons[selected]; if (!p) return;
  if (t.dataset.f) {
    pushUndo('f:' + p.id + ':' + t.dataset.f);
    p[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
    compute.hold = t.dataset.f === 'birth'; render(); compute.hold = false; scheduleSave();
    if (['first', 'last', 'birth', 'death', 'dead'].includes(t.dataset.f)) { const h = $('.ph h3', panel); if (h) h.textContent = fullName(p); const sm = $('.ph small', panel); if (sm) sm.firstChild.textContent = `${lifeSpan(p)} ${ageText(p) ? '· ' + ageText(p) : ''}`; }
  } else if (t.dataset.u) {
    pushUndo('u:' + t.dataset.u + t.dataset.uf); doc.unions[t.dataset.u][t.dataset.uf] = t.value; render(); scheduleSave();
  }
});
panel.addEventListener('change', (e) => { if (e.target.dataset.f === 'birth' && doc.persons[selected]) setTimeout(() => render({ animate: true }), 0); if (e.target.dataset.f === 'gender' || e.target.dataset.f === 'dead' || e.target.dataset.uf === 'kind' || e.target.dataset.pt) renderPanel(); if (e.target.dataset.pt) { pushUndo(); doc.persons[selected].parentType = e.target.value; changed({ panel: true }); } if (e.target.id === 'showRel') { view.showRel = e.target.checked; render(); } });
panel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go],[data-add],[data-act],[data-rmu]'); if (!b) return;
  if (b.dataset.go) return goTo(b.dataset.go);
  if (b.dataset.add) return addRelation(b.dataset.add, selected);
  if (b.dataset.rmu) return removeUnion(b.dataset.rmu);
  const a = b.dataset.act;
  if (a === 'close') select(null);
  if (a === 'photo') $('#photoIn').click();
  if (a === 'rmphoto') { pushUndo(); doc.persons[selected].photo = null; changed({ panel: true }); }
  if (a === 'tree') showPersonTree(selected, 'family');
  if (a === 'fan') showPersonTree(selected, 'fan');
  if (a === 'book') bookDialog(selected);
  if (a === 'center') { reveal(selected); render(); setTimeout(() => centerOn(selected, 0.9), 30); }
  if (a === 'merge') mergeDialog(selected);
  if (a === 'delete') deletePerson(selected);
  if (a === 'relcheck') relationDialog(selected);
  if (a === 'poster') posterDialog(selected);
  if (a === 'unlink') unlinkParents(selected);
});
$('#photoIn').onchange = (e) => { if (e.target.files[0] && selected) setPhoto(selected, e.target.files[0]); e.target.value = ''; };

document.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
  else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); Store.push(); toast(tr('Wird laufend automatisch gespeichert', 'Everything is saved automatically')); }
  else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); sIn.focus(); sIn.select(); }
  else if (!typing && e.key === 'Escape') { if (selected) select(null); else if (view.mode === 'person' || view.list) showAll(); }
  else if (!typing && e.key.toLowerCase() === 'f' && !mod) fit(true);
});
window.addEventListener('resize', () => applyCam());

/* ================= Anmeldung ================= */
function login() {
  if ($('#login')) return Promise.resolve();
  return new Promise((res) => {
    const d = document.createElement('form'); d.id = 'login';
    d.innerHTML = `<div class="dlg"><h3>${tr('Stammbaum', 'Family Tree')}</h3><label class="f">${tr('Passwort', 'Password')}<input type="password" autocomplete="current-password" required></label><p class="mini warn" role="alert"></p><button class="btn primary">${tr('Anmelden', 'Sign in')}</button><button type="button" class="linkbtn" id="loginLang">${tr('English', 'Deutsch')}</button></div>`;
    document.body.appendChild(d); $('input', d).focus();
    $('#loginLang', d).onclick = () => I18N.set(tr('en', 'de'));
    d.onsubmit = async (e) => {
      e.preventDefault();
      try { await Store.api('login', { method: 'POST', body: { password: $('input', d).value } }); d.remove(); res(); } catch (err) { $('.warn', d).textContent = err.message === 'Failed to fetch' ? tr('Server nicht erreichbar', 'Server not reachable') : err.message; $('input', d).select(); }
    };
  });
}

/* ================= Start ================= */
(async function init() {
  try { const t = localStorage.getItem('stb-theme'); if (t) document.documentElement.dataset.theme = t; else if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark'; view.folds = JSON.parse(localStorage.getItem('stb-folds') || '[]'); if (localStorage.getItem('stb-layout') === 'free') view.layout = 'free'; } catch {}
  const hooks = {
    get: () => doc, status: updateStatus,
    login: () => login().then(() => Store.push()),
    merged: (d, conflicts) => {
      doc = normalize(d); undoStack.length = redoStack.length = 0; updateUndoButtons(); lastKey = null;
      if (selected && !doc.persons[selected]) selected = null;
      const typing = document.activeElement && $('#panel').contains(document.activeElement);
      if (document.activeElement !== $('#treeName')) $('#treeName').value = doc.meta.name;
      if (!drag && $('#modal').hidden) render(); if (!typing) renderPanel();
      toast(conflicts ? tr('Änderungen von einem anderen Gerät zusammengeführt. Bei Widersprüchen gilt dein Stand.', 'Merged changes from another device. Where they conflict, your version wins.') : tr('Änderungen von einem anderen Gerät übernommen', 'Applied changes from another device'));
    },
  };
  Store.start(hooks);
  let loaded = null;
  while (!loaded) {
    try { loaded = await Store.load(); } catch (e) {
      if (e.status === 401) await login();
      else { $('#status').innerHTML = `<span class="warn">${tr('Server nicht erreichbar. Neuer Versuch …', 'Server not reachable. Retrying …')}</span>`; await new Promise((r) => setTimeout(r, 3000)); }
    }
  }
  doc = normalize(loaded);
  $('#treeName').value = doc.meta.name || tr('Unser Stammbaum', 'Our family tree');
  updateUndoButtons();
  render();
  setTimeout(() => fit(false), 0);
  if (Store.isDirty()) { Store.touch(); toast(tr('Nicht übertragene Änderungen vom letzten Mal nachgeholt', 'Sent changes that were still pending from last time')); }
  window.__stb = { get doc() { return doc; }, view, select, showPersonTree, setView, setLayout, get current() { return current; } };
})();
})();
