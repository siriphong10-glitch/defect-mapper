// Contour core: survey reduction (level staff readings → levels against a chosen ±0.000 point),
// total-station plan positions, TIN (Delaunay), contour lines, cut/fill, and the fit between
// survey coordinates and plan pixels. No DOM here — shared by the editor, the plan overlay,
// the report exports and the 3D view.
//
// floor.contour = {
//   data:  { xy:[{id,x,y,rd,ls,code}], setups:[{id,e,n,bsMode,bsAz,bsE,bsN,bsHA}],
//            shots:[{id,st,ha,va,sd,rd,ls,code}], datum, datumVal, opt:{iv,major,base,maxEdge,...} },
//   refs:  [{ id: survey point id, pt: [x, y] plan pixels }, …]   (2–3, 3 recommended)
//   fit:   'sim' (shift + rotate + one scale, default) | 'aff' (affine, needs 3)
//   opacity: 0..1 (colour bands on the plan)
// }
export const Topo = (() => {
  const R = Math.PI / 180;
  const num = v => (v === '' || v == null) ? NaN : Number(v);
  const norm = a => { a %= 360; return a < 0 ? a + 360 : a; };
  function parseAng(s, fmt) {
    if (s == null) return NaN; s = String(s).trim(); if (!s) return NaN;
    const neg = s.startsWith('-'); const t = s.replace(/^-/, '');
    if (/[°'"\s:]/.test(t)) {
      const n = t.split(/[^0-9.]+/).filter(Boolean).map(Number);
      const v = (n[0] || 0) + (n[1] || 0) / 60 + (n[2] || 0) / 3600; return neg ? -v : v;
    }
    if (!isFinite(Number(t))) return NaN;
    if (fmt !== 'dms') return neg ? -Number(t) : Number(t);
    const [d, f = ''] = t.split('.'); const ff = f + '0000';
    const m = +ff.slice(0, 2), sec = Number(ff.slice(2, 4) + '.' + (ff.slice(4) || '0'));
    if (m >= 60 || sec >= 60) return NaN;
    const r = (+d || 0) + m / 60 + sec / 3600; return neg ? -r : r;
  }
  function dms(a) {
    if (!isFinite(a)) return '–'; a = norm(a);
    let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; d++; }
    return d + '°' + String(m).padStart(2, '0') + "'" + String(s).padStart(2, '0') + '"';
  }
  function dms4(a) { // รูปแบบ ddd.mmss
    a = norm(a); let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; d++; }
    return d + '.' + String(m).padStart(2, '0') + String(s).padStart(2, '0');
  }
  // ค่าปรับทิศของจุดตั้งกล้อง: Az = HA + corr
  function orient(st, fmt) {
    const E = num(st.e), N = num(st.n); let az;
    if (st.bsMode === 'pt') {
      const dE = num(st.bsE) - E, dN = num(st.bsN) - N;
      if (!isFinite(dE) || !isFinite(dN) || (!dE && !dN)) return NaN;
      az = Math.atan2(dE, dN) / R;
    } else az = parseAng(st.bsAz, fmt);
    const h = (st.bsHA === '' || st.bsHA == null) ? 0 : parseAng(st.bsHA, fmt);
    return norm(az - h);
  }
  function bsAzimuth(st, fmt) {
    if (st.bsMode === 'pt') { const dE = num(st.bsE) - num(st.e), dN = num(st.bsN) - num(st.n); return (isFinite(dE) && isFinite(dN) && (dE || dN)) ? norm(Math.atan2(dE, dN) / R) : NaN; }
    return parseAng(st.bsAz, fmt);
  }
  // คำนวณพิกัดราบ (E, N) จากค่าที่ส่อง 1 ครั้ง  o = {angFmt, vaType}
  function shot(sh, st, o) {
    if (!st) return { err: 'ไม่พบจุดตั้งกล้อง' };
    if (!isFinite(num(st.e)) || !isFinite(num(st.n))) return { err: 'จุดตั้งกล้องยังไม่มีพิกัด E, N' };
    const corr = orient(st, o.angFmt); if (!isFinite(corr)) return { err: 'ทิศอ้างอิง (Backsight) ไม่ครบ' };
    const ha = parseAng(sh.ha, o.angFmt), d = num(sh.sd);
    if (!isFinite(ha) || !isFinite(d)) return { err: 'ต้องมีมุมราบและระยะ' };
    const V = parseAng(sh.va, o.angFmt), zen = isFinite(V) ? (o.vaType === 'zenith' ? V : 90 - V) : 90;
    const hd = d * Math.sin(zen * R), az = norm(ha + corr);
    return { e: num(st.e) + hd * Math.sin(az * R), n: num(st.n) + hd * Math.cos(az * R), hd, az };
  }
  // ลดค่าอ่านไม้สตาฟเป็นค่าระดับ เทียบจุดอ้างอิง
  // reads=[{id, ls (ครั้งที่ตั้งกล้อง), rd (ค่าอ่าน)}]  → {elev: Map id→{z,n,spread}, HI: Map ls→ระดับแนวเล็ง, unlinked:[ls]}
  function reduceLevels(reads, datum, dval = 0) {
    const groups = [...new Set(reads.map(r => r.ls))], HI = new Map(), elev = new Map();
    const d = reads.find(r => r.id === datum);
    if (d) {
      HI.set(d.ls, dval + d.rd);
      for (let changed = true; changed;) {
        changed = false;
        for (const g of groups) {
          if (HI.has(g)) continue;
          const tie = reads.find(r => r.ls === g && reads.some(q => q.id === r.id && HI.has(q.ls)));
          if (tie) { const q = reads.find(q => q.id === tie.id && HI.has(q.ls)); HI.set(g, HI.get(q.ls) - q.rd + tie.rd); changed = true; }
        }
      }
      const acc = new Map();
      for (const r of reads) if (HI.has(r.ls)) { if (!acc.has(r.id)) acc.set(r.id, []); acc.get(r.id).push(HI.get(r.ls) - r.rd); }
      for (const [id, v] of acc) elev.set(id, { z: v.reduce((a, b) => a + b, 0) / v.length, n: v.length, spread: Math.max(...v) - Math.min(...v) });
    }
    return { elev, HI, unlinked: groups.filter(g => !HI.has(g)) };
  }
  // Delaunay (Bowyer–Watson) P=[{x,y}] → [[i,j,k]]
  function delaunay(P) {
    const n = P.length; if (n < 3) return [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of P) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
    const d = Math.max(x1 - x0, y1 - y0) || 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const V = P.map(p => [p.x, p.y]); V.push([mx - 20 * d, my - d], [mx, my + 20 * d], [mx + 20 * d, my - d]);
    const mk = (a, b, c) => {
      const [ax, ay] = V[a], [bx, by] = V[b], [cx, cy] = V[c];
      const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      if (Math.abs(D) < 1e-12) return { a, b, c, x: 0, y: 0, r2: Infinity };
      const A = ax * ax + ay * ay, B = bx * bx + by * by, C = cx * cx + cy * cy;
      const ux = (A * (by - cy) + B * (cy - ay) + C * (ay - by)) / D, uy = (A * (cx - bx) + B * (ax - cx) + C * (bx - ax)) / D;
      return { a, b, c, x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
    };
    let T = [mk(n, n + 1, n + 2)];
    for (let i = 0; i < n; i++) {
      const [px, py] = V[i], keep = [], edges = new Map();
      for (const t of T) {
        if ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r2 * (1 + 1e-12)) {
          for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
            const k = u < v ? u + '_' + v : v + '_' + u;
            if (edges.has(k)) edges.delete(k); else edges.set(k, [u, v]);
          }
        } else keep.push(t);
      }
      T = keep; for (const [u, v] of edges.values()) T.push(mk(u, v, i));
    }
    return T.filter(t => t.a < n && t.b < n && t.c < n).map(t => {
      const [a, b, c] = [t.a, t.b, t.c];
      const cr = (P[b].x - P[a].x) * (P[c].y - P[a].y) - (P[b].y - P[a].y) * (P[c].x - P[a].x);
      return cr >= 0 ? [a, b, c] : [a, c, b];
    }).filter(([a, b, c]) => Math.abs((P[b].x - P[a].x) * (P[c].y - P[a].y) - (P[b].y - P[a].y) * (P[c].x - P[a].x)) > 1e-10);
  }
  function filterEdges(P, T, maxE) {
    if (!(maxE > 0)) return T; const m2 = maxE * maxE;
    const L = (i, j) => (P[i].x - P[j].x) ** 2 + (P[i].y - P[j].y) ** 2;
    return T.filter(([a, b, c]) => L(a, b) <= m2 && L(b, c) <= m2 && L(c, a) <= m2);
  }
  // เส้นชั้นความสูงจาก TIN → [{L,k,major,lines:[{pts:[[x,y]],closed}]}]
  function contours(P, Z, T, iv, base, major) {
    const by = new Map();
    for (const tri of T) {
      const zs = tri.map(i => Z[i]); const lo = Math.min(...zs), hi = Math.max(...zs);
      const k0 = Math.ceil((lo - base) / iv - 1e-9), k1 = Math.floor((hi - base) / iv + 1e-9);
      for (let k = k0; k <= k1; k++) {
        const L = base + k * iv, cut = [];
        const adj = i => Math.abs(Z[i] - L) < 1e-9 ? Z[i] + 1e-6 : Z[i];
        for (const [u, v] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]]) {
          const a = adj(u) - L, b = adj(v) - L;
          if (a * b < 0) { const t = a / (a - b); cut.push({ k: u < v ? u + '_' + v : v + '_' + u, x: P[u].x + t * (P[v].x - P[u].x), y: P[u].y + t * (P[v].y - P[u].y) }); }
        }
        if (cut.length === 2) { if (!by.has(k)) by.set(k, []); by.get(k).push(cut); }
      }
    }
    const out = [];
    for (const [k, segs] of [...by.entries()].sort((a, b) => a[0] - b[0])) {
      const adjm = new Map(); segs.forEach((s, i) => { for (const p of s) { if (!adjm.has(p.k)) adjm.set(p.k, []); adjm.get(p.k).push(i); } });
      const used = new Uint8Array(segs.length), lines = [];
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue; used[i] = 1; const line = [segs[i][0], segs[i][1]];
        for (const atEnd of [true, false]) {
          for (;;) {
            const ep = atEnd ? line[line.length - 1] : line[0];
            if (line.length > 2 && line[0].k === line[line.length - 1].k) break;
            const c = adjm.get(ep.k).find(j => !used[j]); if (c === undefined) break;
            used[c] = 1; const s = segs[c], nx = s[0].k === ep.k ? s[1] : s[0];
            if (atEnd) line.push(nx); else line.unshift(nx);
          }
        }
        const closed = line.length > 3 && line[0].k === line[line.length - 1].k;
        if (closed) line.pop();
        lines.push({ pts: line.map(p => [p.x, p.y]), closed });
      }
      out.push({ L: +(base + k * iv).toFixed(6), k, major: major > 1 ? k % major === 0 : true, lines });
    }
    return out;
  }
  function smooth(pts, closed, it = 2) {
    let p = pts;
    for (let n = 0; n < it; n++) {
      if (p.length < 3) return p; const q = closed ? [] : [p[0]], m = p.length;
      for (let i = 0; i < (closed ? m : m - 1); i++) {
        const a = p[i], b = p[(i + 1) % m];
        q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      if (!closed) q.push(p[m - 1]); p = q;
    }
    return p;
  }
  // ปริมาตรดินขุด/ถมเทียบระดับอ้างอิง (ปริซึมสามเหลี่ยมแบบแม่นตรง)
  function volume(P, Z, T, ref) {
    let cut = 0, fill = 0, area = 0;
    for (const [a, b, c] of T) {
      const A = Math.abs((P[b].x - P[a].x) * (P[c].y - P[a].y) - (P[b].y - P[a].y) * (P[c].x - P[a].x)) / 2; area += A;
      if (!isFinite(ref)) continue;
      const h = [Z[a] - ref, Z[b] - ref, Z[c] - ref].sort((x, y) => y - x), pos = h.filter(v => v > 0).length, tot = A * (h[0] + h[1] + h[2]) / 3;
      if (pos === 3) cut += tot; else if (pos === 0) fill -= tot;
      else if (pos === 1) { const v = A * h[0] ** 3 / (3 * (h[0] - h[1]) * (h[0] - h[2])); cut += v; fill += v - tot; }
      else { const w = A * h[2] ** 3 / (3 * (h[2] - h[0]) * (h[2] - h[1])); fill += -w; cut += tot - w; }
    }
    return { cut, fill, area };
  }
  // ค่าระดับและความชัน ณ ตำแหน่ง (x,y)
  function sample(P, Z, T, x, y) {
    for (const [a, b, c] of T) {
      const A = P[a], B = P[b], C = P[c], det = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y);
      const l1 = ((B.y - C.y) * (x - C.x) + (C.x - B.x) * (y - C.y)) / det, l2 = ((C.y - A.y) * (x - C.x) + (A.x - C.x) * (y - C.y)) / det, l3 = 1 - l1 - l2;
      if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) {
        const ux = B.x - A.x, uy = B.y - A.y, uz = Z[b] - Z[a], vx = C.x - A.x, vy = C.y - A.y, vz = Z[c] - Z[a];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        return { z: l1 * Z[a] + l2 * Z[b] + l3 * Z[c], slope: Math.hypot(nx, ny) / Math.abs(nz) * 100 };
      }
    }
    return null;
  }
  function toDXF({ levels, points, ox, oy, smooth: sm }) {
    const o = []; const g = (c, v) => o.push(String(c), String(v));
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');
    const lay = [['CONTOUR_MAJOR', 30], ['CONTOUR_MINOR', 33], ['SURVEY_POINTS', 7], ['POINT_LABELS', 8]];
    g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, lay.length);
    for (const [n, c] of lay) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, 'CONTINUOUS'); }
    g(0, 'ENDTAB'); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
    for (const lv of levels) for (const ln of lv.lines) {
      const L = lv.major ? 'CONTOUR_MAJOR' : 'CONTOUR_MINOR', pts = sm ? smooth(ln.pts, ln.closed) : ln.pts;
      g(0, 'POLYLINE'); g(8, L); g(66, 1); g(10, 0); g(20, 0); g(30, lv.L); g(70, ln.closed ? 1 : 0);
      for (const [x, y] of pts) { g(0, 'VERTEX'); g(8, L); g(10, (x + ox).toFixed(4)); g(20, (y + oy).toFixed(4)); g(30, lv.L); }
      g(0, 'SEQEND'); g(8, L);
    }
    for (const p of points) {
      g(0, 'POINT'); g(8, 'SURVEY_POINTS'); g(10, p.x.toFixed(4)); g(20, p.y.toFixed(4)); g(30, p.z.toFixed(4));
      g(0, 'TEXT'); g(8, 'POINT_LABELS'); g(10, (p.x + 0.3).toFixed(4)); g(20, (p.y + 0.3).toFixed(4)); g(30, p.z.toFixed(4)); g(40, 0.25);
      g(1, (String(p.id).replace(/[^\x20-\x7E]/g, '') + ' ' + p.z.toFixed(3)).trim());
    }
    g(0, 'ENDSEC'); g(0, 'EOF'); return o.join('\r\n') + '\r\n';
  }
  function parseTable(txt) {
    return txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.includes(',') ? l.split(',') : l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : l.split(/\s+/)).map(r => r.map(c => c.trim()));
  }
  return { num, norm, parseAng, dms, dms4, orient, bsAzimuth, shot, reduceLevels, delaunay, filterEdges, contours, smooth, volume, sample, toDXF, parseTable };
})();


export const DEFAULT_OPT = { iv: '0.25', major: '4', base: '0', maxEdge: '0', fill: true, lbl: true, smooth: true, pts: true, ptLbl: false, tin: false, angFmt: 'dms', vaType: 'zenith', ref: '' };
export const emptyData = () => ({ xy: [], setups: [{ id: 'ST1', e: '', n: '', bsMode: 'az', bsAz: '0.0000', bsE: '', bsN: '', bsHA: '0.0000' }], shots: [], datum: '', datumVal: '0.000', opt: { ...DEFAULT_OPT } });
export function fixData(d) {
  d = d && typeof d === 'object' ? d : emptyData();
  d.xy = Array.isArray(d.xy) ? d.xy : []; d.setups = Array.isArray(d.setups) ? d.setups : []; d.shots = Array.isArray(d.shots) ? d.shots : [];
  d.datum ??= ''; d.datumVal ??= '0.000'; d.opt = { ...DEFAULT_OPT, ...(d.opt || {}) };
  return d;
}
const num = Topo.num;
export const pid = (r, i, pre) => String(r.id ?? '').trim() || pre + (i + 1);
export const lsOf = r => String(r.ls ?? '').trim() || '1';
export const sgn = v => isFinite(v) ? (v > 0.0005 ? '+' : v < -0.0005 ? '' : '±') + v.toFixed(3) : '–';
export function decOf(iv) { let d = Math.max(0, -Math.floor(Math.log10(iv) + 1e-9)); while (d < 4 && Math.abs(iv * 10 ** d - Math.round(iv * 10 ** d)) > 1e-6) d++; return d; }

// Everything computed from the survey data, in survey coordinates (E, N). Coordinates P are shifted by (ox, oy).
export function computeSurvey(data) {
  const o = data.opt, warn = [], coords = new Map(), reads = [];
  data.xy.forEach((p, i) => { const id = pid(p, i, 'P'), x = num(p.x), y = num(p.y), rd = num(p.rd);
    if (isFinite(x) && isFinite(y) && !coords.has(id)) coords.set(id, { x, y, src: 'xy' });
    if (isFinite(rd)) reads.push({ id, ls: lsOf(p), rd }); });
  const sm = new Map(data.setups.map(s => [s.id, s]));
  const tsr = data.shots.map(sh => Topo.shot(sh, sm.get(sh.st), o));
  data.shots.forEach((sh, i) => { const id = pid(sh, i, 'T'), r = tsr[i], rd = num(sh.rd);
    if (!r.err && !coords.has(id)) coords.set(id, { x: r.e, y: r.n, src: 'ts' });
    if (isFinite(rd)) reads.push({ id, ls: lsOf(sh), rd }); });
  let datum = data.datum; if (!reads.some(r => r.id === datum)) datum = reads[0]?.id || '';
  const dval = isFinite(num(data.datumVal)) ? num(data.datumVal) : 0;
  const lv = Topo.reduceLevels(reads, datum, dval);
  if (lv.unlinked.length) warn.push(`ตั้งกล้องระดับครั้งที่ ${lv.unlinked.join(', ')} ไม่มีจุดอ่านซ้ำเชื่อมกับครั้งอื่น จึงยังคำนวณระดับไม่ได้`);
  const noCoord = [...new Set(reads.map(r => r.id))].filter(id => !coords.has(id));
  if (noCoord.length) warn.push(`มีค่าอ่านไม้แต่ไม่มีพิกัด: ${noCoord.slice(0, 6).join(', ')}${noCoord.length > 6 ? ' …' : ''}`);
  const all = [...coords].map(([id, c]) => ({ id, ...c, e: lv.elev.get(id) }));
  const seen = new Set(), pts = [], noZ = []; let dup = 0;
  for (const p of all) { const k = Math.round(p.x * 1000) + '_' + Math.round(p.y * 1000); if (seen.has(k)) { dup++; continue; } seen.add(k);
    if (p.e) pts.push({ id: p.id, x: p.x, y: p.y, z: p.e.z, src: p.src, spread: p.e.spread }); else noZ.push(p); }
  if (dup) warn.push(`ข้ามจุดพิกัดซ้ำ ${dup} จุด`);
  if (noZ.length) warn.push(`${noZ.length} จุดยังไม่มีค่าระดับ (แสดงเป็นวงกลมกลวง)`);
  const big = pts.filter(p => p.spread > 0.005); if (big.length) warn.push(`จุดอ่านซ้ำต่างกันเกิน 5 มม.: ${big.map(p => p.id + ' (' + (p.spread * 1000).toFixed(0) + ' มม.)').join(', ')}`);
  const every = pts.concat(noZ); let ox = 0, oy = 0; if (every.length) { ox = Math.min(...every.map(p => p.x)); oy = Math.min(...every.map(p => p.y)); }
  const P = pts.map(p => ({ x: p.x - ox, y: p.y - oy })), Z = pts.map(p => p.z);
  const T = pts.length >= 3 ? Topo.filterEdges(P, Topo.delaunay(P), num(o.maxEdge)) : [];
  let iv = num(o.iv); if (!(iv > 0)) iv = 0.5;
  const base = isFinite(num(o.base)) ? num(o.base) : 0, major = Math.max(1, Math.round(num(o.major)) || 1);
  const zmin = Z.length ? Math.min(...Z) : 0, zmax = Z.length ? Math.max(...Z) : 0;
  let levels = [];
  if (T.length) { if ((zmax - zmin) / iv > 3000) warn.push('ช่วงความสูงเส้นชั้นเล็กเกินไปสำหรับความต่างระดับนี้'); else levels = Topo.contours(P, Z, T, iv, base, major); }
  for (const l of levels) for (const ln of l.lines) ln.draw = o.smooth ? Topo.smooth(ln.pts, ln.closed) : ln.pts;
  const st = data.setups.map(s => ({ id: s.id, x: num(s.e) - ox, y: num(s.n) - oy })).filter(s => isFinite(s.x) && isFinite(s.y));
  return { pts, noZ: noZ.map(p => ({ id: p.id, x: p.x - ox, y: p.y - oy })), coords, P, Z, T, levels, ox, oy, tsr, iv, base, major, zmin, zmax, st, lv, datum, dval, reads, warn };
}

// ---- survey (E, N) → plan pixels. Plan y points down, so the survey is mirrored first: source = (E, −N).
// mode 'sim' = shift + rotate + one scale (least squares, any 2+ points); 'aff' = affine (3+ points)
export function fitPlan(pairs, mode = 'sim') {
  // pairs: [{ id, src:[E, N], pt:[x, y] }]
  const S = pairs.map(p => [p.src[0], -p.src[1]]), D = pairs.map(p => p.pt), n = pairs.length;
  if (n < 2) return null;
  const cs = [S.reduce((a, p) => a + p[0], 0) / n, S.reduce((a, p) => a + p[1], 0) / n];
  const cd = [D.reduce((a, p) => a + p[0], 0) / n, D.reduce((a, p) => a + p[1], 0) / n];
  let A; // [[m11, m12], [m21, m22]], t
  if (mode === 'aff' && n >= 3) {
    let sxx = 0, sxy = 0, syy = 0, bx = [0, 0], by = [0, 0];
    S.forEach((s, i) => { const x = s[0] - cs[0], y = s[1] - cs[1], u = D[i][0] - cd[0], v = D[i][1] - cd[1];
      sxx += x * x; sxy += x * y; syy += y * y; bx[0] += x * u; bx[1] += y * u; by[0] += x * v; by[1] += y * v; });
    const det = sxx * syy - sxy * sxy; if (Math.abs(det) < 1e-9 * (sxx + syy) ** 2) return null; // collinear
    A = [[(syy * bx[0] - sxy * bx[1]) / det, (sxx * bx[1] - sxy * bx[0]) / det], [(syy * by[0] - sxy * by[1]) / det, (sxx * by[1] - sxy * by[0]) / det]];
  } else {
    let den = 0, na = 0, nb = 0;
    S.forEach((s, i) => { const x = s[0] - cs[0], y = s[1] - cs[1], u = D[i][0] - cd[0], v = D[i][1] - cd[1];
      den += x * x + y * y; na += x * u + y * v; nb += x * v - y * u; });
    if (den < 1e-9) return null;
    const a = na / den, b = nb / den; A = [[a, -b], [b, a]]; mode = 'sim';
  }
  const t = [cd[0] - (A[0][0] * cs[0] + A[0][1] * cs[1]), cd[1] - (A[1][0] * cs[0] + A[1][1] * cs[1])];
  const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
  if (!(Math.abs(det) > 1e-12)) return null;
  const f = (E, N) => [A[0][0] * E + A[0][1] * -N + t[0], A[1][0] * E + A[1][1] * -N + t[1]];
  const inv = (x, y) => { const u = x - t[0], v = y - t[1]; return [(A[1][1] * u - A[0][1] * v) / det, -((-A[1][0] * u + A[0][0] * v) / det)]; };
  const pxPerM = Math.sqrt(Math.abs(det));
  const resid = pairs.map((p, i) => { const q = f(p.src[0], p.src[1]); return { id: p.id, d: Math.hypot(q[0] - D[i][0], q[1] - D[i][1]) / pxPerM }; });
  const rot = Math.atan2(A[1][0], A[0][0]) * 180 / Math.PI;
  return { mode, A, t, f, inv, pxPerM, resid, rms: Math.sqrt(resid.reduce((a, r) => a + r.d * r.d, 0) / n), rot, check: mode === 'sim' ? n > 2 : n > 3 };
}

// survey data + refs of a floor → fit (null if not enough reference points)
export function floorFit(c, S) {
  if (!c?.refs?.length) return null;
  const pairs = c.refs.filter(r => r && r.pt && S.coords.has(r.id)).map(r => { const p = S.coords.get(r.id); return { id: r.id, src: [p.x, p.y], pt: r.pt }; });
  if (pairs.length < 2) return null;
  return fitPlan(pairs, c.fit === 'aff' && pairs.length >= 3 ? 'aff' : 'sim');
}
