/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/*
 * Stammbaum-Layout: ordnet Personen automatisch in Generationen an, ohne Überlappungen,
 * und berechnet die Verbindungslinien. Reine Funktionen, ohne DOM (auch in Node testbar).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TreeLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = {
    cardW: 188,
    cardH: 92,
    partnerGap: 44,
    blockGap: 40,
    rowGap: 124,
    padding: 80,
    passes: 60,
  };

  /* ---------- Hilfen ---------- */

  /** Kleinste quadratische Abweichung unter der Bedingung p[i+1] - p[i] >= sep[i] (Pool Adjacent Violators). */
  function placeRow(desired, weights, sep) {
    const n = desired.length;
    const off = new Array(n).fill(0);
    for (let i = 1; i < n; i++) off[i] = off[i - 1] + sep[i - 1];
    const stack = [];
    for (let i = 0; i < n; i++) {
      stack.push({ sum: (desired[i] - off[i]) * weights[i], w: weights[i], n: 1 });
      while (stack.length > 1) {
        const a = stack[stack.length - 2];
        const b = stack[stack.length - 1];
        if (a.sum / a.w <= b.sum / b.w) break;
        stack.pop();
        a.sum += b.sum;
        a.w += b.w;
        a.n += b.n;
      }
    }
    const out = [];
    for (const blk of stack) {
      const q = blk.sum / blk.w;
      for (let k = 0; k < blk.n; k++) out.push(q);
    }
    for (let i = 0; i < n; i++) out[i] += off[i];
    return out;
  }

  function orderMembers(members, unionsInGroup, P) {
    if (members.length === 1) return members.slice();
    if (members.length === 2) {
      const [x, y] = members;
      const gx = P.get(x).gender;
      const gy = P.get(y).gender;
      if (gx === 'f' && gy === 'm') return [y, x];
      return [x, y];
    }
    const adj = new Map(members.map((m) => [m, []]));
    for (const u of unionsInGroup) {
      adj.get(u.a).push(u.b);
      adj.get(u.b).push(u.a);
    }
    for (const list of adj.values()) list.sort((p, q) => P.get(p).i - P.get(q).i);
    const start = members.find((m) => adj.get(m).length === 1) || members[0];
    const seen = new Set();
    const order = [];
    const walk = (m) => {
      seen.add(m);
      order.push(m);
      for (const n of adj.get(m)) if (!seen.has(n)) walk(n);
    };
    walk(start);
    for (const m of members) if (!seen.has(m)) walk(m);
    return order;
  }

  /* ---------- Auto-Layout ---------- */

  /** Zählt Kreuzungen zwischen Kanten [x oben, x unten] (Fenwick-Baum, O(n log n)). */
  function countCrossings(list) {
    const n = list.length;
    if (n < 2) return 0;
    list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const ys = Array.from(new Set(list.map((e) => e[1]))).sort((a, b) => a - b);
    const rank = new Map(ys.map((y, i) => [y, i + 1]));
    const bit = new Int32Array(ys.length + 2);
    let c = 0;
    let i = 0;
    let seen = 0;
    while (i < n) {
      let j = i;
      while (j < n && Math.abs(list[j][0] - list[i][0]) < 0.5) j++;
      for (let k = i; k < j; k++) {
        let s = 0;
        for (let r = rank.get(list[k][1]); r > 0; r -= r & -r) s += bit[r];
        c += seen - s;
      }
      for (let k = i; k < j; k++) {
        for (let r = rank.get(list[k][1]); r <= ys.length; r += r & -r) bit[r]++;
        seen++;
      }
      i = j;
    }
    return c;
  }

  /**
   * persons: [{id, gender, parentUnion, sort}] in Anlegereihenfolge
   * unions:  [{id, a, b|null}]
   * Ergebnis: { nodes: {id: {x, y, gen}}, vias: {unionId: [{x, y0, y1}]}, bounds, rows }
   *
   * Ablauf: Partnergruppen -> Generationen (kürzeste Linien) -> Familienzweige als Baum, dessen Reihenfolge per
   * lokaler Suche auf wenig Kreuzungen optimiert wird -> Feinplatzierung je Zeile ohne Überlappung.
   */
  function layout(persons, unions, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const P = new Map();
    persons.forEach((p, i) => P.set(p.id, { id: p.id, gender: p.gender, parentUnion: p.parentUnion || null, sort: typeof p.sort === 'number' && isFinite(p.sort) ? p.sort : Infinity, i }));
    const U = new Map();
    unions.forEach((u, i) => {
      if (P.has(u.a) && (u.b == null || P.has(u.b))) U.set(u.id, { id: u.id, a: u.a, b: u.b == null ? null : u.b, i });
    });
    for (const p of P.values()) if (p.parentUnion && !U.has(p.parentUnion)) p.parentUnion = null;
    const degree = new Map();
    for (const u of U.values()) if (u.b != null) for (const id of [u.a, u.b]) degree.set(id, (degree.get(id) || 0) + 1);

    /* Partnergruppen: alle über Partnerschaften Verbundenen stehen nebeneinander in einer Zeile */
    const par = new Map();
    for (const id of P.keys()) par.set(id, id);
    const find = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    for (const u of U.values()) if (u.b != null) par.set(find(u.b), find(u.a));
    const members = new Map();
    for (const p of P.values()) { const r = find(p.id); if (!members.has(r)) members.set(r, []); members.get(r).push(p.id); }
    const unionsByRoot = new Map();
    for (const u of U.values()) { if (u.b == null) continue; const r = find(u.a); if (!unionsByRoot.has(r)) unionsByRoot.set(r, []); unionsByRoot.get(r).push(u); }

    const blocks = [];
    const blockOf = new Map();
    const setOffsets = (b) => {
      b.off = new Map(); b.pos = new Map();
      b.members.forEach((id, k) => { b.off.set(id, k * (o.cardW + o.partnerGap) + o.cardW / 2 - b.w / 2); b.pos.set(id, k); });
    };
    for (const [r, list] of members) {
      const ordered = orderMembers(list, unionsByRoot.get(r) || [], P);
      const n = ordered.length;
      const blk = { members: ordered, n, w: n * o.cardW + (n - 1) * o.partnerGap, gen: 0, x: 0, first: Math.min(...list.map((id) => P.get(id).i)), flipped: false, up: [], down: [] };
      setOffsets(blk);
      for (const id of ordered) blockOf.set(id, blk);
      blocks.push(blk);
    }
    blocks.sort((a, b) => a.first - b.first);

    const unionOff = (u) => {
      const b = blockOf.get(u.a);
      if (u.b == null) return b.off.get(u.a);
      if (Math.abs(b.pos.get(u.a) - b.pos.get(u.b)) === 1) return (b.off.get(u.a) + b.off.get(u.b)) / 2;
      return b.off.get(hangOff(u, degree)); // Partner stehen nicht nebeneinander: Kinder hängen am Partner mit weniger Verbindungen
    };

    /* Kanten Eltern -> Kind (je Kind eine) */
    const edges = [];
    for (const p of P.values()) {
      if (!p.parentUnion) continue;
      const u = U.get(p.parentUnion);
      const pb = blockOf.get(u.a);
      const cb = blockOf.get(p.id);
      if (pb === cb) continue;
      const e = { pb, cb, id: p.id, u };
      edges.push(e); pb.down.push(e); cb.up.push(e);
    }

    /* ---- Generationen ---- */
    let moved = true;
    for (let it = 0; moved && it < blocks.length + 2; it++) {
      moved = false;
      for (const e of edges) if (e.cb.gen < e.pb.gen + 1) { e.cb.gen = e.pb.gen + 1; moved = true; }
    }
    // Zusammenhängende Teile gemeinsam verschieben, bis die Linien so kurz wie möglich sind.
    // So rutschen z. B. eingeheiratete Eltern samt Großeltern in die richtige Generation.
    for (let it = 0; it < blocks.length * 2 + 10; it++) {
      const tp = new Map(blocks.map((b) => [b, b]));
      const tf = (x) => { while (tp.get(x) !== x) { tp.set(x, tp.get(tp.get(x))); x = tp.get(x); } return x; };
      for (const e of edges) if (e.cb.gen - e.pb.gen === 1) tp.set(tf(e.pb), tf(e.cb));
      const info = new Map();
      const get = (r) => { if (!info.has(r)) info.set(r, { out: 0, inn: 0, so: Infinity, si: Infinity }); return info.get(r); };
      for (const e of edges) {
        const a = tf(e.pb), b = tf(e.cb);
        if (a === b) continue;
        const slack = e.cb.gen - e.pb.gen - 1;
        if (slack <= 0) continue;
        const ia = get(a), ib = get(b);
        ia.out++; ia.so = Math.min(ia.so, slack);
        ib.inn++; ib.si = Math.min(ib.si, slack);
      }
      let best = null;
      for (const [r, f] of info) {
        const gain = Math.abs(f.out - f.inn);
        if (gain && (!best || gain > best.gain)) best = { r, gain, d: f.out > f.inn ? f.so : -f.si };
      }
      if (!best) break;
      const grp = blocks.filter((b) => tf(b) === best.r);
      for (const b of grp) b.gen += best.d;
    }

    /* ---- Nicht verbundene Familien getrennt anordnen ---- */
    const cp = new Map(blocks.map((b) => [b, b]));
    const cf = (x) => { while (cp.get(x) !== x) { cp.set(x, cp.get(cp.get(x))); x = cp.get(x); } return x; };
    for (const e of edges) cp.set(cf(e.pb), cf(e.cb));
    const compMap = new Map();
    for (const b of blocks) { const r = cf(b); if (!compMap.has(r)) compMap.set(r, []); compMap.get(r).push(b); }
    const comps = Array.from(compMap.values());
    for (const c of comps) { const m = Math.min(...c.map((b) => b.gen)); for (const b of c) b.gen -= m; }

    const sortKey = (id) => { const s = P.get(id).sort; return isFinite(s) ? s : 1e12; };
    const vias = new Map(); // unionId -> [{gen, node}]

    const arrange = (cb) => {
      const own = edges.filter((e) => cf(e.pb) === cf(cb[0]));
      const R = Math.max(...cb.map((b) => b.gen)) + 1;

      /* Hauptlinie: jeder Block hängt an genau einer Elternfamilie, alle übrigen Elternlinien sind Nebenlinien */
      const cand = new Map();
      for (const b of cb) {
        const l = b.up.filter((e) => e.pb.gen < b.gen).sort((x, y) => (b.gen - x.pb.gen) - (b.gen - y.pb.gen) || P.get(x.id).i - P.get(y.id).i);
        if (l.length) { cand.set(b, l); b.lin = l[0]; } else b.lin = null;
      }
      let kids, roots;
      const rebuild = () => {
        const old = kids;
        kids = new Map(cb.map((b) => [b, []]));
        for (const b of cb) if (b.lin) kids.get(b.lin.pb).push(b);
        for (const [b, list] of kids) {
          const was = old && old.get(b);
          list.sort((x, y) => {
            if (was) { const i = was.indexOf(x), j = was.indexOf(y); if (i >= 0 && j >= 0) return i - j; }
            return unionOff(x.lin.u) - unionOff(y.lin.u) || sortKey(x.lin.id) - sortKey(y.lin.id) || P.get(x.lin.id).i - P.get(y.lin.id).i;
          });
        }
        const r = cb.filter((b) => !b.lin);
        if (roots) { const pos = new Map(roots.map((x, i) => [x, i])); r.sort((x, y) => (pos.has(x) ? pos.get(x) : 1e9) - (pos.has(y) ? pos.get(y) : 1e9)); }
        roots = r;
      };
      rebuild();

      const place = () => {
        // Konturbasiertes Setzen: Zweige rücken so eng zusammen, wie es die einzelnen Zeilen erlauben
        const rowEnd = new Array(R).fill(-Infinity);
        const sub = (b) => {
          const left = new Array(R).fill(Infinity), right = new Array(R).fill(-Infinity);
          const ch = kids.get(b);
          const parts = [];
          for (const c of ch) {
            const s = sub(c);
            let dx = 0;
            for (let g = 0; g < R; g++) if (right[g] > -Infinity && s.left[g] < Infinity) dx = Math.max(dx, right[g] + o.blockGap - s.left[g]);
            if (!parts.length) dx = 0;
            for (const n of s.list) n.x += dx;
            for (let g = 0; g < R; g++) { left[g] = Math.min(left[g], s.left[g] + dx); right[g] = Math.max(right[g], s.right[g] + dx); }
            parts.push(s);
          }
          let x = 0;
          if (ch.length) {
            let sum = 0;
            for (const c of ch) sum += c.x + c.off.get(c.lin.id) - unionOff(c.lin.u);
            x = sum / ch.length;
          }
          b.x = x;
          left[b.gen] = x - b.w / 2; right[b.gen] = x + b.w / 2;
          for (let g = b.gen + 1; g < R; g++) if (left[g] === Infinity) break;
          const list = [b]; for (const s of parts) for (const n of s.list) list.push(n);
          return { left, right, list };
        };
        for (const r of roots) {
          const s = sub(r);
          let dx = -Infinity;
          for (let g = 0; g < R; g++) if (rowEnd[g] > -Infinity && s.left[g] < Infinity) dx = Math.max(dx, rowEnd[g] + o.blockGap * 1.5 - s.left[g]);
          if (dx === -Infinity) { const any = Math.max(...rowEnd); dx = any > -Infinity ? any - Math.min(...s.left) - (o.cardW) : 0; }
          for (const n of s.list) n.x += dx;
          for (let g = 0; g < R; g++) if (s.right[g] > -Infinity) rowEnd[g] = Math.max(rowEnd[g], s.right[g] + dx);
        }
      };

      const cost = () => {
        place();
        const byGap = Array.from({ length: R }, () => []);
        let len = 0;
        for (const e of own) {
          const x1 = e.pb.x + unionOff(e.u), x2 = e.cb.x + e.cb.off.get(e.id);
          const span = Math.max(1, e.cb.gen - e.pb.gen);
          for (let k = 0; k < span; k++) {
            const gg = byGap[Math.max(0, e.pb.gen + k)];
            if (gg) gg.push([x1 + ((x2 - x1) * k) / span, x1 + ((x2 - x1) * (k + 1)) / span]);
          }
          len += Math.abs(x1 - x2);
        }
        let c = 0;
        for (const l of byGap) c += countCrossings(l);
        let inv = 0;
        for (const list of kids.values()) for (let i = 0; i + 1 < list.length; i++) if (list[i].lin.u === list[i + 1].lin.u && sortKey(list[i].lin.id) > sortKey(list[i + 1].lin.id)) inv++;
        let fl = 0;
        for (const b of cb) if (b.flipped) fl++;
        return c + inv * 0.35 + fl * 0.03 + len / 2600;
      };

      let best = cost();
      let budget = Math.max(150, Math.min(6000, Math.round(700000 / Math.max(20, cb.length))));
      const attempt = (apply, revert) => {
        if (budget-- <= 0) return false;
        apply();
        const c = cost();
        if (c < best - 1e-6) { best = c; return true; }
        revert();
        return false;
      };
      const moveIn = (arr, i, j) => { const [x] = arr.splice(i, 1); arr.splice(j, 0, x); };
      const flip = (b) => { b.members.reverse(); b.flipped = !b.flipped; setOffsets(b); };

      for (let round = 0; round < 12 && budget > 0; round++) {
        let better = false;
        // ganze Herkunftsfamilien an die beste Stelle setzen
        for (const r of roots.slice()) {
          for (let j = 0; j < roots.length; j++) {
            const i = roots.indexOf(r);
            if (i === j) continue;
            if (attempt(() => moveIn(roots, i, j), () => moveIn(roots, j, i))) better = true;
          }
        }
        // Geschwister umsortieren
        for (const [, list] of kids) {
          if (list.length < 2) continue;
          for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
            if (i === j || (list.length > 6 && Math.abs(i - j) > 1 && j !== 0 && j !== list.length - 1)) continue;
            if (attempt(() => moveIn(list, i, j), () => moveIn(list, j, i))) better = true;
          }
        }
        // Partner tauschen (Seite der eigenen Herkunftsfamilie)
        for (const b of cb) if (b.n > 1 && attempt(() => flip(b), () => flip(b))) better = true;
        // andere Elternfamilie als Hauptlinie verwenden
        for (const [b, l] of cand) {
          if (l.length < 2) continue;
          for (const e of l) {
            if (e === b.lin || e.pb === b.lin.pb) continue;
            const was = b.lin, wk = kids, wr = roots;
            if (attempt(() => { b.lin = e; rebuild(); }, () => { b.lin = was; kids = wk; roots = wr; })) better = true;
          }
        }
        if (!better) break;
      }
      place();

      /* ---- Zeilen mit Platzhaltern für lange Linien ---- */
      const rows = Array.from({ length: R }, () => []);
      for (const b of cb) rows[b.gen].push(b);
      const links = []; // {a, ao, b, bo, w}
      const chains = new Map();
      const deep = new Map();
      for (const e of own) if (e.cb.gen - e.pb.gen > 1) deep.set(e.u, Math.max(deep.get(e.u) || 0, e.cb.gen));
      for (const [u, to] of deep) {
        const pb = blockOf.get(u.a);
        const tg = own.filter((e) => e.u === u && e.cb.gen - pb.gen > 1);
        const x2 = tg.reduce((s, e) => s + e.cb.x + e.cb.off.get(e.id), 0) / tg.length;
        const x1 = pb.x + unionOff(u);
        const chain = [];
        for (let g = pb.gen + 1; g < to; g++) {
          const d = { dummy: true, w: 14, gen: g, x: x1 + ((x2 - x1) * (g - pb.gen)) / (to - pb.gen) };
          rows[g].push(d); chain.push(d);
        }
        chain.forEach((d, i) => links.push(i ? { a: chain[i - 1], ao: 0, b: d, bo: 0, w: 2 } : { a: pb, ao: unionOff(u), b: d, bo: 0, w: 1 }));
        chains.set(u, chain);
        vias.set(u.id, chain);
      }
      const nKids = new Map();
      for (const e of own) nKids.set(e.u, (nKids.get(e.u) || 0) + 1);
      for (const e of own) {
        const ch = chains.get(e.u);
        const g = e.cb.gen - 1 - e.pb.gen;
        const main = e.cb.lin === e;
        if (e.cb.gen <= e.pb.gen) continue;
        const from = g > 0 ? { a: ch[g - 1], ao: 0 } : { a: e.pb, ao: unionOff(e.u) };
        links.push({ a: from.a, ao: from.ao, b: e.cb, bo: e.cb.off.get(e.id), w: main ? 1 : 0.35, share: nKids.get(e.u) });
      }
      const inL = new Map(), outL = new Map();
      for (const r of rows) for (const n of r) { inL.set(n, []); outL.set(n, []); }
      for (const l of links) { inL.get(l.b).push(l); outL.get(l.a).push(l); }
      for (const r of rows) r.sort((a, b) => a.x - b.x);
      const hasDummy = chains.size > 0;

      // Nachbarn tauschen, wenn dadurch Kreuzungen verschwinden
      const pairCross = (l, r) => {
        let c = 0;
        for (const side of [inL, outL]) {
          const A = side.get(l), B = side.get(r);
          for (const p of A) for (const q of B) {
            const px = side === inL ? p.a.x + p.ao : p.b.x + p.bo;
            const qx = side === inL ? q.a.x + q.ao : q.b.x + q.bo;
            if (px > qx + 0.5) c++; else if (px < qx - 0.5) c--;
          }
        }
        return c; // >0: Tauschen spart Kreuzungen
      };
      for (let sweep = 0; sweep < (hasDummy ? 12 : 4); sweep++) {
        let ch = false;
        for (const row of rows) for (let i = 0; i + 1 < row.length; i++) {
          if (pairCross(row[i], row[i + 1]) > 0) {
            const l = row[i], r = row[i + 1];
            const lx = l.x - l.w / 2, rx = r.x + r.w / 2;
            r.x = lx + r.w / 2; l.x = rx - l.w / 2;
            row[i] = r; row[i + 1] = l; ch = true;
          }
        }
        if (!ch) break;
      }

      /* ---- Feinplatzierung ---- */
      const gapOf = (l, r) => (l.dummy || r.dummy ? 22 : o.blockGap);
      const solveRow = (row, dir) => {
        const d = [], w = [], sep = [];
        for (const b of row) {
          let acc = 0, wt = 0;
          for (const l of inL.get(b)) { const k = l.w * (dir > 0 ? 1.4 : 0.8); acc += (l.a.x + l.ao - l.bo) * k; wt += k; }
          // Eltern mittig über alle Kinder derselben Verbindung
          const out = outL.get(b);
          if (out.length) {
            const g = new Map();
            for (const l of out) { const t = g.get(l.ao) || { lo: Infinity, hi: -Infinity, w: 0 }; const x = l.b.x + l.bo; t.lo = Math.min(t.lo, x); t.hi = Math.max(t.hi, x); t.w = Math.max(t.w, l.w); g.set(l.ao, t); }
            for (const [ao, t] of g) { const k = t.w * (dir < 0 ? 1.4 : 0.8); acc += ((t.lo + t.hi) / 2 - ao) * k; wt += k; }
          }
          if (wt) { d.push(acc / wt); w.push(wt); } else { d.push(b.x); w.push(0.05); }
        }
        for (let i = 0; i + 1 < row.length; i++) sep.push((row[i].w + row[i + 1].w) / 2 + gapOf(row[i], row[i + 1]));
        const pos = placeRow(d, w, sep);
        row.forEach((b, i) => (b.x = pos[i]));
      };
      for (let pass = 0; pass < o.passes; pass++) {
        if (pass % 2 === 0) for (let g = 0; g < R; g++) solveRow(rows[g], 1);
        else for (let g = R - 1; g >= 0; g--) solveRow(rows[g], -1);
      }
      let lo = Infinity, hi = -Infinity;
      for (const r of rows) for (const n of r) { lo = Math.min(lo, n.x - n.w / 2); hi = Math.max(hi, n.x + n.w / 2); }
      for (const r of rows) for (const n of r) n.x -= lo;
      return { cb, R, w: hi - lo, rows };
    };

    /* ---- Familien nebeneinander, Einzelpersonen als kompaktes Raster ---- */
    const big = comps.filter((c) => c.length > 1).map(arrange).sort((a, b) => b.cb.length - a.cb.length);
    const single = comps.filter((c) => c.length === 1).map((c) => c[0]);
    let cx = 0;
    let R = 1;
    for (const c of big) {
      for (const r of c.rows) for (const n of r) n.x += cx;
      cx += c.w + o.blockGap * 3;
      R = Math.max(R, c.R);
    }
    if (single.length) {
      const perCol = Math.max(R, Math.ceil(Math.sqrt(single.length / 2)));
      for (let i = 0; i < single.length; i += perCol) {
        const col = single.slice(i, i + perCol);
        const w = Math.max(...col.map((b) => b.w));
        col.forEach((b, k) => { b.gen = k; b.x = cx + b.w / 2; R = Math.max(R, k + 1); });
        cx += w + o.blockGap;
      }
    }

    /* ---- Ergebnis: Zeilenabstand wächst mit der Zahl der Linien ---- */
    const nodes = {};
    const put = (tops) => {
      for (const b of blocks) {
        const left = b.x - b.w / 2 + o.padding;
        b.members.forEach((id, k) => { nodes[id] = { x: left + k * (o.cardW + o.partnerGap), y: tops[b.gen], gen: b.gen }; });
      }
    };
    const mkVias = (tops) => {
      const out = {};
      for (const [id, ch] of vias) out[id] = ch.map((d) => ({ x: d.x + o.padding, y0: tops[d.gen], y1: tops[d.gen] + o.cardH }));
      return out;
    };
    let tops = Array.from({ length: R }, (_, g) => o.padding + g * (o.cardH + o.rowGap));
    put(tops);
    const need = laneCounts(nodes, persons, unions, mkVias(tops), o);
    let y = o.padding;
    tops = tops.map((t) => { const r = y; y += o.cardH + Math.max(o.rowGap, LANE_TOP + LANE_BOTTOM + ((need.get(Math.round(t + o.cardH)) || 1) - 1) * LANE_STEP); return r; });
    put(tops);
    let maxX = 0, maxY = 0;
    for (const n of Object.values(nodes)) { maxX = Math.max(maxX, n.x + o.cardW); maxY = Math.max(maxY, n.y + o.cardH); }
    return { nodes, vias: mkVias(tops), rows: R, bounds: { minX: 0, minY: 0, maxX: maxX + o.padding, maxY: maxY + o.padding } };
  }

  /** Bei nicht benachbarten Partnern hängen die Kinder an dem Partner mit weniger Verbindungen. */
  function hangOff(u, degree) { return (degree.get(u.b) || 0) <= (degree.get(u.a) || 0) ? u.b : u.a; }

  /* ---------- Linien ---------- */

  function roundedPath(pts, r) {
    const clean = [];
    for (const p of pts) {
      const last = clean[clean.length - 1];
      if (!last || Math.abs(last[0] - p[0]) > 0.01 || Math.abs(last[1] - p[1]) > 0.01) clean.push(p);
    }
    const q = [];
    for (let i = 0; i < clean.length; i++) {
      if (i > 0 && i < clean.length - 1) {
        const a = clean[i - 1];
        const b = clean[i];
        const c = clean[i + 1];
        const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if (Math.abs(cross) < 0.01) continue;
      }
      q.push(clean[i]);
    }
    if (q.length < 2) return '';
    const f = (n) => Math.round(n * 10) / 10;
    let d = `M${f(q[0][0])} ${f(q[0][1])}`;
    for (let i = 1; i < q.length - 1; i++) {
      const p0 = q[i - 1];
      const p1 = q[i];
      const p2 = q[i + 1];
      const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      const ax = p1[0] - ((p1[0] - p0[0]) / l1) * rr;
      const ay = p1[1] - ((p1[1] - p0[1]) / l1) * rr;
      const bx = p1[0] + ((p2[0] - p1[0]) / l2) * rr;
      const by = p1[1] + ((p2[1] - p1[1]) / l2) * rr;
      d += ` L${f(ax)} ${f(ay)} Q${f(p1[0])} ${f(p1[1])} ${f(bx)} ${f(by)}`;
    }
    const e = q[q.length - 1];
    d += ` L${f(e[0])} ${f(e[1])}`;
    return d;
  }

  const LANE_TOP = 34, LANE_BOTTOM = 46, LANE_STEP = 13;

  /** Partnerlinien und je Zeilenzwischenraum die Verteiler (Quelle oben, Ziele unten). */
  function collect(nodes, persons, unions, vias, o) {
    const W = o.cardW, H = o.cardH;
    const paths = [], dots = [], items = [];
    const kids = new Map(), degree = new Map();
    for (const p of persons) if (p.parentUnion && nodes[p.id]) { if (!kids.has(p.parentUnion)) kids.set(p.parentUnion, []); kids.get(p.parentUnion).push(p.id); }
    for (const u of unions) if (u.b != null) for (const id of [u.a, u.b]) degree.set(id, (degree.get(id) || 0) + 1);
    const all = Object.values(nodes);
    const arcs = new Map();
    for (const u of unions) {
      const na = nodes[u.a];
      if (!na) continue;
      const nb = u.b != null ? nodes[u.b] : null;
      if (u.b != null && !nb) continue;
      let ox, oy, bottom;
      if (nb) {
        const left = na.x <= nb.x ? na : nb;
        const right = left === na ? nb : na;
        const between = all.some((n) => n !== na && n !== nb && n.x + W > left.x + W + 1 && n.x < right.x - 1 && n.y < left.y + H && n.y + H > left.y);
        bottom = Math.max(na.y, nb.y) + H;
        if (Math.abs(na.y - nb.y) < H / 2 && !between) {
          const y = left.y + H / 2, x1 = left.x + W, x2 = right.x;
          if (x2 > x1) { paths.push({ d: `M${x1} ${y} H${x2}`, pts: [[x1, y], [x2, y]], kind: 'partner', unionId: u.id }); ox = (x1 + x2) / 2; } else ox = (left.x + right.x + W) / 2;
          oy = y;
          dots.push({ x: ox, y: oy, unionId: u.id });
        } else if (Math.abs(na.y - nb.y) < H / 2) {
          // andere Karten dazwischen: Bogen oberhalb der Karten
          const key = Math.round(left.y);
          const lv = arcs.get(key) || 0; arcs.set(key, lv + 1);
          const y = Math.min(left.y, right.y) - 13 - (lv % 3) * 8;
          const x1 = left.x + W * 0.74, x2 = right.x + W * 0.26;
          const pts = [[x1, left.y], [x1, y], [x2, y], [x2, right.y]];
          paths.push({ d: roundedPath(pts, 7), pts, kind: 'partner', unionId: u.id });
          dots.push({ x: (left.x + W + right.x) / 2, y, unionId: u.id, arc: true });
          const h = nodes[hangOff(u, degree)];
          ox = h.x + W / 2; oy = h.y + H; bottom = oy;
        } else {
          const a = [na.x + W / 2, na.y + H / 2], b = [nb.x + W / 2, nb.y + H / 2];
          paths.push({ d: `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`, pts: [a, b], kind: 'partner', unionId: u.id });
          ox = (a[0] + b[0]) / 2; oy = (a[1] + b[1]) / 2;
          dots.push({ x: ox, y: oy, unionId: u.id });
        }
      } else { ox = na.x + W / 2; oy = na.y + H; bottom = oy; }
      const ch = kids.get(u.id) || [];
      if (!ch.length) continue;
      const via = (vias && vias[u.id]) || [];
      let src = { x: ox, y: oy, bottom };
      let rest = ch;
      for (const v of via) {
        const here = rest.filter((c) => nodes[c].y <= v.y0 + 1);
        rest = rest.filter((c) => nodes[c].y > v.y0 + 1);
        items.push({ u, src, to: here.map((c) => ({ x: nodes[c].x + W / 2, y: nodes[c].y, child: c })).concat([{ x: v.x, y: v.y1, via: true }]) });
        src = { x: v.x, y: v.y1, bottom: v.y1 };
      }
      if (rest.length) items.push({ u, src, to: rest.map((c) => ({ x: nodes[c].x + W / 2, y: nodes[c].y, child: c })) });
    }
    for (const it of items) {
      it.min = Math.min(it.src.x, ...it.to.map((t) => t.x));
      it.max = Math.max(it.src.x, ...it.to.map((t) => t.x));
      it.flat = it.max - it.min < 1.5;
    }
    return { paths, dots, items };
  }

  /** Ordnet die waagerechten Verteiler je Zwischenraum so in Spuren, dass sie sich nicht überdecken und wenig kreuzen. */
  function assignLanes(items) {
    const byRow = new Map();
    for (const it of items) { const k = Math.round(it.src.bottom); if (!byRow.has(k)) byRow.set(k, []); byRow.get(k).push(it); }
    const counts = new Map();
    for (const [key, all] of byRow) {
      const list = all.filter((i) => !i.flat).sort((a, b) => a.min - b.min || a.max - b.max);
      const hits = (i, j) => i.min < j.max + 12 && j.min < i.max + 12;
      // Kosten, wenn i oberhalb von j liegt
      const above = (i, j) => {
        let c = 0;
        for (const t of i.to) { if (t.x > j.min + 1 && t.x < j.max - 1) c++; if (Math.abs(t.x - j.src.x) < 5) c += 6; }
        if (j.src.x > i.min + 1 && j.src.x < i.max - 1) c++;
        return c;
      };
      const order = [];
      for (const it of list) {
        let bestPos = order.length, bestC = Infinity;
        for (let pos = order.length; pos >= 0; pos--) {
          let c = 0;
          for (let k = 0; k < order.length; k++) if (hits(it, order[k])) c += k < pos ? above(order[k], it) : above(it, order[k]);
          if (c < bestC) { bestC = c; bestPos = pos; }
        }
        order.splice(bestPos, 0, it);
      }
      let n = 0;
      order.forEach((it, i) => {
        it.lane = 0;
        for (let k = 0; k < i; k++) if (hits(it, order[k])) it.lane = Math.max(it.lane, order[k].lane + 1);
        n = Math.max(n, it.lane + 1);
      });
      for (const it of all) { it.lanes = Math.max(1, n); if (it.flat) it.lane = 0; }
      counts.set(key, Math.max(1, n));
    }
    return counts;
  }
  function laneCounts(nodes, persons, unions, vias, o) { return assignLanes(collect(nodes, persons, unions, vias, o).items); }

  /**
   * Verbindungen aus den endgültigen Positionen (auch bei freiem Verschieben).
   * Ergebnis: { paths: [{d, pts, kind: 'partner'|'child', unionId, childId?}], dots: [{x, y, unionId}] }
   */
  function routeEdges(nodes, persons, unions, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const { paths, dots, items } = collect(nodes, persons, unions, o.vias, o);
    assignLanes(items);
    const carry = new Map(); // Punkte bis zum Platzhalter
    for (const it of items) {
      const room = Math.min(...it.to.map((t) => (t.via ? Infinity : t.y))) - it.src.bottom;
      const free = isFinite(room) ? room : o.rowGap;
      const step = it.lanes > 1 ? Math.min(LANE_STEP, Math.max(3, (free - LANE_TOP - LANE_BOTTOM) / (it.lanes - 1))) : 0;
      const mid = it.src.bottom + LANE_TOP + Math.max(0, (free - LANE_TOP - LANE_BOTTOM - step * (it.lanes - 1)) / 2);
      const lead = carry.get(it.u.id) || [];
      for (const t of it.to) {
        let bus = mid + it.lane * step;
        if (!t.via && t.y < bus + 12) bus = (it.src.y + t.y) / 2;
        const x = it.flat ? it.src.x : t.x;
        const pts = lead.concat([[it.src.x, it.src.y], [it.src.x, bus], [x, bus], [x, t.y]]);
        if (t.via) { it.next = pts; continue; }
        const d = roundedPath(pts, 10);
        if (d) paths.push({ d, pts, kind: 'child', unionId: it.u.id, childId: t.child });
      }
      if (it.next) carry.set(it.u.id, it.next);
    }
    return { paths, dots };
  }

  /* ---------- Auswahl: wer gehört zu wessen Stammbaum ---------- */

  function buildIndex(doc) {
    const unionsOf = new Map();
    const children = new Map();
    const add = (p, u) => {
      if (p == null) return;
      if (!unionsOf.has(p)) unionsOf.set(p, []);
      unionsOf.get(p).push(u);
    };
    for (const u of Object.values(doc.unions)) {
      add(u.a, u);
      add(u.b, u);
      children.set(u.id, []);
    }
    for (const p of Object.values(doc.persons)) {
      if (p.parentUnion && children.has(p.parentUnion)) children.get(p.parentUnion).push(p.id);
    }
    return { unionsOf, children };
  }

  /** Vorfahren, Nachkommen, Partner, Geschwister … einer Person. */
  function relatedSet(doc, id, opts) {
    const o = Object.assign({ up: Infinity, down: Infinity, siblings: true, partners: true, collateral: false }, opts || {});
    const idx = buildIndex(doc);
    const set = new Set([id]);
    const other = (u, p) => (u.a === p ? u.b : u.a);
    const anc = [];

    const q = [[id, 0]];
    const seenUp = new Set([id]);
    while (q.length) {
      const [p, d] = q.shift();
      const per = doc.persons[p];
      const pu = per && doc.unions[per.parentUnion];
      if (!pu || d >= o.up) continue;
      for (const a of [pu.a, pu.b]) {
        if (a != null && !seenUp.has(a)) {
          seenUp.add(a);
          set.add(a);
          anc.push(a);
          q.push([a, d + 1]);
        }
      }
    }

    const seenDown = new Set();
    const desc = (p, depth, limit) => {
      if (seenDown.has(p + '@' + depth)) return;
      seenDown.add(p + '@' + depth);
      for (const u of idx.unionsOf.get(p) || []) {
        if (o.partners) {
          const x = other(u, p);
          if (x != null) set.add(x);
        }
        if (depth < limit) {
          for (const c of idx.children.get(u.id) || []) {
            set.add(c);
            desc(c, depth + 1, limit);
          }
        }
      }
    };
    desc(id, 0, o.down);

    const addSiblings = (p, withKids) => {
      const per = doc.persons[p];
      const pu = per && per.parentUnion;
      if (!pu || !idx.children.has(pu)) return;
      for (const s of idx.children.get(pu)) {
        if (s === p) continue;
        set.add(s);
        if (o.partners) for (const u of idx.unionsOf.get(s) || []) if (other(u, s) != null) set.add(other(u, s));
        if (withKids) desc(s, 0, 1);
      }
    };
    if (o.siblings) addSiblings(id, false);
    if (o.collateral) for (const a of anc) addSiblings(a, true);
    return set;
  }

  /** Datum als vergleichbare Zahl (JJJJMMTT); versteht 03.05.1950, 1950-05-03, 5.1950, ca. 1950. */
  function dateNum(s) {
    s = String(s || '');
    let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3];
    m = /(?:(\d{1,2})\.\s*)?(\d{1,2})\.\s*(\d{4})/.exec(s);
    if (m) return +m[3] * 10000 + +m[2] * 100 + +(m[1] || 0);
    m = /(\d{4})/.exec(s);
    return m ? +m[1] * 10000 : NaN;
  }

  /**
   * Eingeklappte Zweige: folds = [{id, dir: 'up'|'down'}].
   * 'down' blendet alle Nachkommen aus, 'up' alle Vorfahren – jeweils samt allen, die nur über diese verbunden sind.
   * Ergebnis: { set, hidden: Map('id:dir' -> Anzahl) }
   */
  function foldSet(doc, base, folds) {
    const idx = buildIndex(doc);
    const set = new Set(base || Object.keys(doc.persons));
    const hidden = new Map();
    const near = (id) => {
      const out = [];
      const p = doc.persons[id], pu = p && doc.unions[p.parentUnion];
      if (pu) { out.push(pu.a, pu.b); for (const c of idx.children.get(pu.id)) out.push(c); }
      for (const u of idx.unionsOf.get(id) || []) { out.push(u.a, u.b); for (const c of idx.children.get(u.id)) out.push(c); }
      return out.filter((x) => x != null && x !== id && set.has(x));
    };
    const reach = (id) => { const s = new Set([id]); const q = [id]; while (q.length) for (const n of near(q.pop())) if (!s.has(n)) { s.add(n); q.push(n); } return s; };
    for (const f of folds || []) {
      if (!set.has(f.id)) continue;
      const before = reach(f.id);
      const gone = new Set();
      const q = [f.id];
      while (q.length) {
        const x = q.pop();
        let next = [];
        if (f.dir === 'down') for (const u of idx.unionsOf.get(x) || []) next = next.concat(idx.children.get(u.id));
        else { const pu = doc.unions[(doc.persons[x] || {}).parentUnion]; if (pu) next = [pu.a, pu.b]; }
        for (const n of next) if (n != null && n !== f.id && !gone.has(n)) { gone.add(n); q.push(n); }
      }
      let n = 0;
      for (const g of gone) if (set.delete(g)) n++;
      if (!n) continue;
      const after = reach(f.id);
      for (const b of before) if (!after.has(b) && set.delete(b)) n++;
      hidden.set(f.id + ':' + f.dir, n);
    }
    return { set, hidden };
  }

  /** Teilgraph für die Anzeige: nur sichtbare Personen; Partnerschaften mit versteckter Person werden zu Einzelelternteilen. */
  function visibleGraph(doc, set) {
    const persons = [];
    const unions = [];
    const visibleKids = new Map();
    const inSet = (id) => !set || set.has(id);
    for (const [id, p] of Object.entries(doc.persons)) {
      if (!inSet(id)) continue;
      persons.push({ id, gender: p.gender, parentUnion: p.parentUnion || null, sort: dateNum(p.birth) });
      if (p.parentUnion) visibleKids.set(p.parentUnion, (visibleKids.get(p.parentUnion) || 0) + 1);
    }
    const ok = new Set();
    for (const u of Object.values(doc.unions)) {
      const aIn = inSet(u.a);
      const bIn = u.b != null && inSet(u.b);
      let a = u.a;
      let b = u.b == null ? null : u.b;
      if (!aIn) {
        a = bIn ? u.b : null;
        b = null;
      } else if (b != null && !bIn) b = null;
      if (a == null) continue;
      if (b == null && !visibleKids.get(u.id)) continue;
      unions.push({ id: u.id, a, b });
      ok.add(u.id);
    }
    for (const p of persons) if (p.parentUnion && !ok.has(p.parentUnion)) p.parentUnion = null;
    return { persons, unions };
  }

  return { DEFAULTS, foldSet, dateNum, countCrossings, layout, routeEdges, relatedSet, visibleGraph, buildIndex, roundedPath };
});
