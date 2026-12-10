/* VARNHOLT — sheet geometry: ports, label boxes, orthogonal A* routing, pipe-label placement, layout checker.
 * Everything snaps to a 10 px grid. No dependencies. Works on plain data so it can also run under Node.
 */
const Router = (() => {
  const G = 10, STUB = 50, LEAD = 20, BEND = 18, CROSS = 14, OVERLAP = 30, CW = 5.6;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];            // 0=E 1=S 2=W 3=N
  const SIDE = { R: 0, B: 1, L: 2, T: 3 }, SIDES = ['R', 'B', 'L', 'T'];
  const horiz = d => d === 'L' || d === 'R';
  const snap = v => Math.round(v / G) * G;
  const tagW = t => t.length * 7.2 + 10;

  /* ---------- ports ---------- */
  /* spec: 'R' | 'L.5' | 'B.25' | 'L*'  ('*' = align with the partner's coordinate; used on headers) */
  function port(o, spec, partner) {
    const d = spec[0], len = horiz(d) ? o.h : o.w;
    let along;
    if (spec[1] === '*') along = partner ? (horiz(d) ? partner.y - o.y : partner.x - o.x) : len / 2;
    else along = (spec.length > 1 ? parseFloat('0' + spec.slice(1)) : .5) * len;
    along = Math.max(0, Math.min(len, snap(along)));
    if (spec[1] === '*') along = Math.max(10, Math.min(len - 10, along));
    return { d, x: o.x + (d === 'L' ? 0 : d === 'R' ? o.w : along), y: o.y + (d === 'T' ? 0 : d === 'B' ? o.h : along) };
  }
  const out = (pt, n) => ({ x: pt.x + DX[SIDE[pt.d]] * n, y: pt.y + DY[SIDE[pt.d]] * n });

  /* ---------- equipment label box (tag + instrument rows) ---------- */
  function labelBox(o, side, off = 0) {
    const n = o.nr || 0, bw = n ? Math.max(tagW(o.tag), 86) : tagW(o.tag), bh = 14 + n * 24;
    let x, y;
    if (side === 'B') { x = (o.w - bw) / 2 + off; y = o.h + 6; }
    else if (side === 'T') { x = (o.w - bw) / 2 + off; y = -6 - bh; }
    else if (side === 'R') { x = o.w + 12; y = (o.h - bh) / 2 + off; }
    else { x = -12 - bw; y = (o.h - bh) / 2 + off; }
    return { side, x: Math.round(x), y: Math.round(y), w: Math.round(bw), h: bh, ax: o.x + Math.round(x), ay: o.y + Math.round(y) };
  }

  /* ---------- tiny binary heap ---------- */
  class Heap {
    constructor() { this.a = []; }
    push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break;[a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (; ;) { let m = i, c = 2 * i + 1; if (c < a.length && a[c][0] < a[m][0]) m = c; if (++c < a.length && a[c][0] < a[m][0]) m = c; if (m === i) break;[a[m], a[i]] = [a[i], a[m]]; i = m; } } return t; }
    get size() { return this.a.length; }
  }

  /* ---------- grid ---------- */
  class Grid {
    constructor(b) { // b = {x0,y0,x1,y1} multiples of G
      this.x0 = b.x0; this.y0 = b.y0; this.W = (b.x1 - b.x0) / G + 1; this.H = (b.y1 - b.y0) / G + 1;
      this.blk = new Uint8Array(this.W * this.H); this.oh = new Uint8Array(this.W * this.H); this.ov = new Uint8Array(this.W * this.H);
    }
    cx(x) { return Math.round((x - this.x0) / G); } cy(y) { return Math.round((y - this.y0) / G); }
    ok(gx, gy) { return gx >= 0 && gy >= 0 && gx < this.W && gy < this.H; }
    block(r, m) { // block grid points strictly inside rect expanded by m
      const gx0 = Math.floor((r.x - m - this.x0) / G), gx1 = Math.ceil((r.x + r.w + m - this.x0) / G),
        gy0 = Math.floor((r.y - m - this.y0) / G), gy1 = Math.ceil((r.y + r.h + m - this.y0) / G);
      for (let gy = Math.max(0, gy0); gy <= Math.min(this.H - 1, gy1); gy++) for (let gx = Math.max(0, gx0); gx <= Math.min(this.W - 1, gx1); gx++) {
        const px = this.x0 + gx * G, py = this.y0 + gy * G;
        if (px > r.x - m && px < r.x + r.w + m && py > r.y - m && py < r.y + r.h + m) this.blk[gy * this.W + gx] = 1;
      }
    }
    mark(pts) { // mark occupancy along a polyline (grid-aligned)
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], hz = a.y === b.y, n = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / G);
        for (let k = 0; k <= n; k++) {
          const x = a.x + (b.x - a.x) * k / (n || 1), y = a.y + (b.y - a.y) * k / (n || 1), gx = this.cx(x), gy = this.cy(y);
          if (this.ok(gx, gy)) (hz ? this.oh : this.ov)[gy * this.W + gx] = 1;
        }
      }
    }
  }

  /* ---------- A* between two ports ---------- */
  function astar(grid, a, b) {
    const sa = out(a, LEAD), sb = out(b, LEAD), da = SIDE[a.d], dIn = (SIDE[b.d] + 2) % 4;
    const W = grid.W, S = (gx, gy, d) => (gy * W + gx) * 4 + d;
    const g0x = grid.cx(sa.x), g0y = grid.cy(sa.y), gtx = grid.cx(sb.x), gty = grid.cy(sb.y);
    if (!grid.ok(g0x, g0y) || !grid.ok(gtx, gty)) return null;
    const dist = new Float32Array(W * grid.H * 4).fill(1e9), prev = new Int32Array(W * grid.H * 4).fill(-1), h = new Heap();
    const s0 = S(g0x, g0y, da); dist[s0] = 0; h.push(Math.abs(gtx - g0x) + Math.abs(gty - g0y), s0);
    const free = (gx, gy) => (gx === g0x && gy === g0y) || (gx === gtx && gy === gty) || !grid.blk[gy * W + gx];
    let goal = -1;
    while (h.size) {
      const [, s] = h.pop(), d = s % 4, c = (s - d) / 4, gx = c % W, gy = (c - gx) / W, g = dist[s];
      if (gx === gtx && gy === gty && d === dIn) { goal = s; break; }
      if (g > (Math.abs(gtx - g0x) + Math.abs(gty - g0y)) * G * 4 + 1200) break;   // safety cut-off
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        const nx = gx + DX[nd], ny = gy + DY[nd];
        if (!grid.ok(nx, ny) || !free(nx, ny)) continue;
        const ci = ny * W + nx;
        let cost = G + (nd !== d ? BEND : 0);
        const hz = nd % 2 === 0;
        if (hz ? grid.oh[ci] : grid.ov[ci]) cost += OVERLAP; else if (hz ? grid.ov[ci] : grid.oh[ci]) cost += CROSS;
        const ns = S(nx, ny, nd), ng = g + cost;
        if (ng < dist[ns]) { dist[ns] = ng; prev[ns] = s; h.push(ng + (Math.abs(gtx - nx) + Math.abs(gty - ny)) * G, ns); }
      }
    }
    if (goal < 0) return null;
    const cells = [];
    for (let s = goal; s >= 0; s = prev[s]) { const d = s % 4, c = (s - d) / 4, gx = c % W; cells.push({ x: grid.x0 + gx * G, y: grid.y0 + ((c - gx) / W) * G }); }
    cells.reverse();
    return [{ x: a.x, y: a.y }, ...cells, { x: b.x, y: b.y }];
  }
  const simplify = pts => {
    const r = [];
    for (const p of pts) {
      if (r.length && r[r.length - 1].x === p.x && r[r.length - 1].y === p.y) continue;
      r.push(p);
      while (r.length > 2) { const a = r[r.length - 3], b = r[r.length - 2], c = r[r.length - 1]; if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) r.splice(r.length - 2, 1); else break; }
    }
    return r;
  };
  const toPath = pts => 'M' + pts.map(p => p.x + ' ' + p.y).join('L');

  /* ---------- rectangles ---------- */
  const rectsHit = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  function segHitsRect(p, q, r, inset = 0) {
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    return x1 > r.x + inset && x0 < r.x + r.w - inset && y1 > r.y + inset && y0 < r.y + r.h - inset;
  }
  const polyHitsRect = (pts, r, inset = 0) => { for (let i = 0; i < pts.length - 1; i++) if (segHitsRect(pts[i], pts[i + 1], r, inset)) return true; return false; };

  /* ---------- sheet builder ----------
   * items: [{key,x,y,w,h,nr,tag, pipes:[...]}]  (equipment already positioned)
   * pipes: [{i, a:item|null, ap, b:item|null, bp, lb, f, an, bn, aRef, bRef}]  a/b are items in THIS sheet or null (off-sheet)
   */
  function build(items, pipes, opt = {}) {
    // 1. ports + label side selection
    const used = new Map(items.map(o => [o, new Set()]));
    const res = pipes.map(p => ({ p, pa: null, pb: null, pts: null, stub: null, lab: null }));
    res.forEach(r => { // first pass: fixed-coordinate ports (no '*')
      const p = r.p;
      if (p.a && p.ap[1] !== '*') r.pa = port(p.a, p.ap);
      if (p.b && p.bp[1] !== '*') r.pb = port(p.b, p.bp);
    });
    res.forEach(r => { // second pass: '*' ports align to partner
      const p = r.p;
      if (p.a && !r.pa) r.pa = port(p.a, p.ap, r.pb || (p.b ? { x: p.b.x + p.b.w / 2, y: p.b.y + p.b.h / 2 } : null));
      if (p.b && !r.pb) r.pb = port(p.b, p.bp, r.pa || (p.a ? { x: p.a.x + p.a.w / 2, y: p.a.y + p.a.h / 2 } : null));
    });
    res.forEach(r => { if (r.pa) used.get(r.p.a).add(r.pa.d); if (r.pb) used.get(r.p.b).add(r.pb.d); });
    // 2. stubs (off-sheet pipes) — depend only on ports
    const obstacles = [];
    res.forEach(r => {
      const p = r.p;
      if (p.a && p.b) return;
      const ina = !!p.a, o = ina ? p.a : p.b, pt = ina ? r.pa : r.pb, e = out(pt, STUB);
      r.stub = { pt, e, ina };
      r.pts = ina ? [{ x: pt.x, y: pt.y }, e] : [e, { x: pt.x, y: pt.y }];
      const l1 = ina ? (p.bRef ? '→ ' + p.bRef : '→ ' + p.bn) : (p.aRef ? '← ' + p.aRef : '← ' + p.an);
      const l2 = p.lb || '', l3 = p.f ? '000.0 t/h' : '', w = Math.max(l1.length, l2.length, l3.length) * CW + 4, H3 = 38;
      let rect, anchor, t1;
      if (pt.d === 'R') { rect = { x: e.x + 8, y: e.y - 19, w, h: H3 }; anchor = 'start'; t1 = [e.x + 8, e.y - 8]; }
      else if (pt.d === 'L') { rect = { x: e.x - 8 - w, y: e.y - 19, w, h: H3 }; anchor = 'end'; t1 = [e.x - 8, e.y - 8]; }
      else {
        const left = (pt.x - o.x) < o.w / 2, vy = pt.d === 'T' ? e.y - 19 : e.y + 19;   // flag beside the stub end
        anchor = left ? 'end' : 'start';
        rect = { x: left ? e.x - 6 - w : e.x + 6, y: vy - 19, w, h: H3 };
        t1 = [left ? e.x - 6 : e.x + 6, vy - 8];
      }
      r.lab = { stub: true, rect, anchor, t1, dy: 12, l1, l2, l3 };
      obstacles.push(rect);
    });
    // 3. label placement: preferred side first, sliding along the side away from ports, leads, stubs and neighbours
    const sym = o => ({ x: o.x, y: o.y, w: o.w, h: o.h });
    const leads = [];
    res.forEach(r => [r.pa, r.pb].forEach(pt => { if (!pt) return; const e = out(pt, LEAD); leads.push({ x: Math.min(pt.x, e.x) - 4, y: Math.min(pt.y, e.y) - 4, w: Math.abs(e.x - pt.x) + 8, h: Math.abs(e.y - pt.y) + 8 }); }));
    const portsOf = new Map(items.map(o => [o, []]));
    res.forEach(r => { if (r.pa) portsOf.get(r.p.a).push(r.pa); if (r.pb) portsOf.get(r.p.b).push(r.pb); });
    const placed = [];
    const offs = [0]; for (let k = 10; k <= 120; k += 10) offs.push(k, -k);
    [...items].sort((u, v) => portsOf.get(u).length - portsOf.get(v).length).forEach(o => {
      if (o.nolab) { o.lab = { side: 'B', x: 0, y: 0, w: 0, h: 0 }; return; }
      const order = o.lp ? [o.lp, 'B', 'T', 'R', 'L'] : (o.type === 'hdr' && o.h > o.w ? ['T', 'B', 'R', 'L'] : ['B', 'T', 'R', 'L']);
      const mine = portsOf.get(o), usedS = new Set(mine.map(p => p.d));
      const bad = (lb, side) => {
        const rc = { x: o.x + lb.x, y: o.y + lb.y, w: lb.w, h: lb.h };
        if (mine.some(p => p.d === side && (horiz(side) ? (p.y > rc.y - 10 && p.y < rc.y + rc.h + 10) : (p.x > rc.x - 10 && p.x < rc.x + rc.w + 10)))) return true;
        if (items.some(q => q !== o && rectsHit(rc, sym(q), 10))) return true;
        if (placed.some(q => rectsHit(rc, q, 6))) return true;
        if (obstacles.some(q => rectsHit(rc, q, 6))) return true;
        if (leads.some(q => rectsHit(rc, q, 0))) return true;
        return false;
      };
      let pick = null;
      if (o.lp) for (const off of offs) { const lb = labelBox(o, o.lp, off); if (!bad(lb, o.lp)) { pick = lb; break; } }   // explicit hint wins
      for (const pass of pick ? [] : [0, 1]) {   // pass 0: sides without ports; pass 1: sides with ports (slide away)
        for (const s of order) {
          if ((pass === 0) !== !usedS.has(s)) continue;
          for (const off of offs) { const lb = labelBox(o, s, off); if (!bad(lb, s)) { pick = lb; break; } }
          if (pick) break;
        }
        if (pick) break;
      }
      o.lab = pick || labelBox(o, order.find(s => !usedS.has(s)) || 'B');
      o.labBad = !pick;
      placed.push({ x: o.x + o.lab.x, y: o.y + o.lab.y, w: o.lab.w, h: o.lab.h });
    });
    // 4a. bounds
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    items.forEach(o => { ext(o.x, o.y); ext(o.x + o.w, o.y + o.h); if (o.lab.w) { ext(o.x + o.lab.x, o.y + o.lab.y); ext(o.x + o.lab.x + o.lab.w, o.y + o.lab.y + o.lab.h); } });
    obstacles.forEach(rc => { ext(rc.x, rc.y); ext(rc.x + rc.w, rc.y + rc.h); });
    res.forEach(r => { if (r.stub) ext(r.stub.e.x, r.stub.e.y); });
    const M = 120;
    const grid = new Grid({ x0: snap(x0) - M, y0: snap(y0) - M, x1: snap(x1) + M, y1: snap(y1) + M });
    items.forEach(o => {
      grid.block({ x: o.x, y: o.y, w: o.w, h: o.h }, 10);
      if (o.lab.w) grid.block({ x: o.x + o.lab.x, y: o.y + o.lab.y, w: o.lab.w, h: o.lab.h }, 8);
    });
    obstacles.forEach(rc => grid.block(rc, 8));
    res.forEach(r => { if (r.stub) grid.mark(r.pts); });
    // 4b. route internal pipes: short first
    const inner = res.filter(r => r.p.a && r.p.b).map(r => ({ r, len: Math.abs(r.pa.x - r.pb.x) + Math.abs(r.pa.y - r.pb.y) })).sort((u, v) => u.len - v.len);
    inner.forEach(({ r }) => {
      let pts = astar(grid, r.pa, r.pb);
      if (!pts) { r.failed = true; pts = [{ x: r.pa.x, y: r.pa.y }, { x: r.pb.x, y: r.pb.y }]; }
      r.pts = simplify(pts); grid.mark(r.pts);
    });
    // 5. place inner pipe labels on the longest free segment
    const occ = items.flatMap(o => [{ x: o.x - 4, y: o.y - 4, w: o.w + 8, h: o.h + 8 }].concat(o.lab.w ? [{ x: o.x + o.lab.x, y: o.y + o.lab.y, w: o.lab.w, h: o.lab.h }] : [])).concat(obstacles);
    const allSegs = res.filter(r => r.pts).flatMap(r => r.pts.slice(0, -1).map((q, k) => ({ r, a: q, b: r.pts[k + 1] })));
    inner.slice().sort((u, v) => v.len - u.len).forEach(({ r }) => {
      const p = r.p; if (!p.lb && !p.f) return;
      const txt = (p.lb || '') + (p.f ? ' · 000.0 t/h' : ''), w = txt.length * CW + 6, h = 13;
      const segs = [];
      for (let k = 0; k < r.pts.length - 1; k++) { const a = r.pts[k], b = r.pts[k + 1], L = Math.abs(b.x - a.x) + Math.abs(b.y - a.y); if (L >= (a.y === b.y ? w + 20 : 50)) segs.push({ a, b, L, hz: a.y === b.y }); }
      segs.sort((u, v) => (v.hz - u.hz) || (v.L - u.L));
      for (const s of segs) {
        const cand = [];
        const cxm = (s.a.x + s.b.x) / 2, cym = (s.a.y + s.b.y) / 2;
        if (s.hz) { [0, -1, 1, -2, 2].forEach(m => { const x = cxm + m * Math.max(0, (s.L - w - 20) / 4); cand.push({ x: x - w / 2, y: s.a.y - 7 - h, w, h, ax: x, ay: s.a.y - 9, an: 'middle' }); }); }
        else { cand.push({ x: s.a.x + 8, y: cym - h / 2, w, h, ax: s.a.x + 8, ay: cym + 3, an: 'start' }); cand.push({ x: s.a.x - 8 - w, y: cym - h / 2, w, h, ax: s.a.x - 8, ay: cym + 3, an: 'end' }); }
        const hit = c => occ.some(o => rectsHit(c, o, 2)) || allSegs.some(sg => sg.r !== r && segHitsRect(sg.a, sg.b, c, -2)) || allSegs.some(sg => sg.r === r && !(sg.a === s.a) && segHitsRect(sg.a, sg.b, c, -2));
        const f = cand.find(c => !hit(c));
        if (f) { r.lab = { x: f.ax, y: f.ay, anchor: f.an, rect: { x: f.x, y: f.y, w: f.w, h: f.h }, l2: p.lb || '' }; occ.push(f); break; }
      }
    });
    return { items, res, bounds: { x0, y0, x1, y1 }, obstacles };
  }

  /* ---------- validation ---------- */
  function check(sheet) {
    const issues = [], { items, res } = sheet;
    const sym = o => ({ x: o.x, y: o.y, w: o.w, h: o.h });
    const lab = o => ({ x: o.x + o.lab.x, y: o.y + o.lab.y, w: o.lab.w || -1, h: o.lab.h || -1 });
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      [[sym(a), sym(b), 'symbol/symbol'], [sym(a), lab(b), 'symbol/label'], [lab(a), sym(b), 'label/symbol'], [lab(a), lab(b), 'label/label']].forEach(([u, v, k]) => { if (rectsHit(u, v, 4)) issues.push(`overlap ${k}: ${a.tag} × ${b.tag}`); });
    }
    let bends = 0, crossings = 0;
    res.forEach(r => {
      const tag = `${r.p.an || '?'}→${r.p.bn || '?'}`;
      if (r.failed) issues.push('unrouted: ' + tag);
      if (!r.pts) return;
      bends += Math.max(0, r.pts.length - 2);
      items.forEach(o => {
        if (polyHitsRect(r.pts, sym(o), 1)) issues.push(`pipe ${tag} through ${o.tag}`);
        if (polyHitsRect(r.pts, lab(o), 1)) issues.push(`pipe ${tag} through label of ${o.tag}`);
      });
      res.forEach(q => { if (q !== r && q.lab && q.lab.rect && polyHitsRect(r.pts, q.lab.rect, 1)) issues.push(`pipe ${tag} through pipe-label ${q.p.an}→${q.p.bn}`); });
      if (r.lab && r.lab.rect) items.forEach(o => { if (rectsHit(r.lab.rect, sym(o), 0) || rectsHit(r.lab.rect, lab(o), 0)) issues.push(`pipe-label ${tag} overlaps ${o.tag}`); });
    });
    for (let i = 0; i < res.length; i++) for (let j = i + 1; j < res.length; j++) {
      const a = res[i], b = res[j]; if (!a.lab || !b.lab || !a.lab.rect || !b.lab.rect) continue;
      if (rectsHit(a.lab.rect, b.lab.rect, 0)) issues.push(`pipe-label overlap ${a.p.an}→${a.p.bn} × ${b.p.an}→${b.p.bn}`);
    }
    // crossings (perpendicular segment intersections between different pipes)
    for (let i = 0; i < res.length; i++) for (let j = i + 1; j < res.length; j++) {
      const A = res[i].pts, B = res[j].pts; if (!A || !B) continue;
      for (let s = 0; s < A.length - 1; s++) for (let t = 0; t < B.length - 1; t++) {
        const a = A[s], b = A[s + 1], c = B[t], d = B[t + 1], ah = a.y === b.y, ch = c.y === d.y;
        if (ah === ch) continue;
        const [h1, h2, v1, v2] = ah ? [a, b, c, d] : [c, d, a, b];
        if (v1.x > Math.min(h1.x, h2.x) && v1.x < Math.max(h1.x, h2.x) && h1.y > Math.min(v1.y, v2.y) && h1.y < Math.max(v1.y, v2.y)) crossings++;
      }
    }
    return { issues: [...new Set(issues)], bends, crossings };
  }

  return { G, STUB, port, out, labelBox, build, check, toPath, astar, Grid, simplify, snap, rectsHit, polyHitsRect };
})();
if (typeof module !== 'undefined') module.exports = Router;
