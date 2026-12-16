// Contour on plans: the floor's survey (floor.contour) computed once and turned into plan pixels,
// then drawn on the workspace plan (SVG), on report plans (canvas) and on 3D plan textures (canvas).
import { Topo, computeSurvey, floorFit, fixData, decOf, sgn } from './topo.js';

export const CT_COLOR = { minor: '#8b5a2b', major: '#4a2a0f', datum: '#e8590c' };
const STOPS = [[38, 120, 94], [128, 186, 106], [234, 220, 140], [226, 166, 92], [176, 104, 62], [122, 78, 66]];
export function ramp(t) { t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1); const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i; return STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * f)); }

// ---- sources: each level-survey pin (test station with tests.levelCt) is one surveyed area with its own data,
// reference points and contour; a floor can have several. floor.contour (before pins existed) still counts as one.
// A source looks like a floor to the functions below: { id, contour, w, h, scale, name, blobId }.
let PINS = () => [];
export const setContourPins = (getter) => { PINS = typeof getter === 'function' ? getter : () => getter || []; };
export const CT_TEST = 'levelCt';
export function pinSource(floor, st, label = '') {
  return { id: 'ct:' + st.id, contour: st.tests[CT_TEST], w: floor.w, h: floor.h, scale: floor.scale, blobId: floor.blobId, floorId: floor.id,
    name: `${floor.name}${label ? ' · ' + label : ''}`, station: st };
}
export function sourcesOf(floor, { withEmpty = false } = {}) {
  if (!floor) return [];
  const out = [];
  if (floor.contour?.data) out.push(Object.assign(Object.create(floor), { legacy: true }));
  for (const st of PINS()) {
    if (st.floorId !== floor.id || !st.tests?.[CT_TEST]) continue;
    if (!withEmpty && !st.tests[CT_TEST].data) continue;
    out.push(pinSource(floor, st, st.codes?.[CT_TEST] || st.code));
  }
  return out;
}
const isSource = (x) => !!(x && (x.station || x.legacy));
const srcs = (x) => (isSource(x) ? [x] : sourcesOf(x));
export const contourKey = (floor) => sourcesOf(floor).map(s => s.id + JSON.stringify(s.contour)).join('|');

const cache = new Map(); // source id → { key, m }
export function contourOf(floor) {
  if (!isSource(floor) && !floor?.contour?.data) { const s = sourcesOf(floor); floor = s.find(x => contourOfOne(x)?.ready) || s[0]; }
  return contourOfOne(floor);
}
function contourOfOne(floor) {
  const c = floor?.contour;
  if (!c?.data) return null;
  const key = JSON.stringify([c.data, c.refs || null, c.fit || 'sim']);
  const hit = cache.get(floor.id);
  if (hit && hit.key === key) return hit.m;
  if (hit?.m?.url) URL.revokeObjectURL(hit.m.url);
  const S = computeSurvey(fixData(JSON.parse(JSON.stringify(c.data))));
  const F = floorFit(c, S);
  const m = { S, F, ready: !!(F && S.T.length && S.levels.length) };
  if (F) {
    const toPlan = (x, y) => F.f(x + S.ox, y + S.oy);
    m.Pp = S.P.map(p => toPlan(p.x, p.y));
    m.lines = S.levels.map(l => ({ L: l.L, major: l.major, lines: l.lines.map(ln => ({ closed: ln.closed, pts: ln.draw.map(([x, y]) => toPlan(x, y)) })) }));
    const di = S.pts.findIndex(p => p.id === S.datum);
    m.datumPt = di >= 0 ? m.Pp[di] : null;
    m.dec = decOf(S.iv);
  }
  cache.set(floor.id, { key, m });
  return m;
}
export const contourReady = (floor) => srcs(floor).some(s => !!contourOfOne(s)?.ready);
export const contourOpacity = (floor) => { const o = +floor?.contour?.opacity; return o >= 0 && o <= 1 ? o : 0.45; };
export const contourNote = (m) => `เส้นชั้นความสูง ทุก ${m.S.iv} ม. · ระดับ ±0.000 ที่จุด ${m.S.datum}${Math.abs(m.S.dval) > 0.0005 ? ` (= ${sgn(m.S.dval)})` : ''}`;

// colour bands as a canvas in plan pixels (made once per data change)
export function fillRaster(m, maxDim = 1600) {
  if (m.fill !== undefined) return m.fill;
  const { S, Pp } = m;
  if (!S.T.length) return (m.fill = null);
  const xs = Pp.map(p => p[0]), ys = Pp.map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), x1 = Math.ceil(Math.max(...xs)), y1 = Math.ceil(Math.max(...ys));
  const k = Math.min(1, maxDim / Math.max(1, x1 - x0, y1 - y0));
  const rw = Math.max(2, Math.ceil((x1 - x0) * k)), rh = Math.max(2, Math.ceil((y1 - y0) * k));
  const c = document.createElement('canvas'); c.width = rw; c.height = rh;
  const cx = c.getContext('2d'), img = cx.createImageData(rw, rh), d = img.data;
  const span = (S.zmax - S.zmin) || 1, band = new Map();
  const col = (b) => { if (!band.has(b)) band.set(b, ramp((S.base + (b + 0.5) * S.iv - S.zmin) / span)); return band.get(b); };
  const Z = S.Z;
  for (const [a, b, cc] of S.T) {
    const ax = (Pp[a][0] - x0) * k, ay = (Pp[a][1] - y0) * k, bx = (Pp[b][0] - x0) * k, by = (Pp[b][1] - y0) * k, qx = (Pp[cc][0] - x0) * k, qy = (Pp[cc][1] - y0) * k;
    const det = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy); if (Math.abs(det) < 1e-9) continue;
    const X0 = Math.max(0, Math.floor(Math.min(ax, bx, qx))), X1 = Math.min(rw - 1, Math.ceil(Math.max(ax, bx, qx)));
    const Y0 = Math.max(0, Math.floor(Math.min(ay, by, qy))), Y1 = Math.min(rh - 1, Math.ceil(Math.max(ay, by, qy)));
    for (let py = Y0; py <= Y1; py++) for (let px = X0; px <= X1; px++) {
      const X = px + 0.5, Y = py + 0.5;
      const l1 = ((by - qy) * (X - qx) + (qx - bx) * (Y - qy)) / det, l2 = ((qy - ay) * (X - qx) + (ax - qx) * (Y - qy)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const z = l1 * Z[a] + l2 * Z[b] + l3 * Z[cc], rgb = col(Math.floor((z - S.base) / S.iv + 1e-9)), i = (py * rw + px) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0);
  return (m.fill = { canvas: c, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}
// the same raster as an object URL (for the SVG <image> on the workspace plan)
export async function fillUrl(m) {
  if (m.url !== undefined) return m.url;
  const f = fillRaster(m);
  if (!f) return (m.url = null);
  const blob = await new Promise(r => f.canvas.toBlob(r, 'image/png'));
  return (m.url = blob ? URL.createObjectURL(blob) : null);
}

// label positions along major lines, given a plan→screen scale (px per plan px) and the wanted spacing in screen px
export function labelSpots(m, sc, minLen = 110, every = 420) {
  const out = [];
  for (const lv of m.lines) {
    if (!lv.major) continue;
    for (const ln of lv.lines) {
      const s = ln.pts; const cum = [0];
      for (let i = 1; i < s.length; i++) cum.push(cum[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]) * sc);
      const len = cum[cum.length - 1]; if (len < minLen) continue;
      const n = Math.max(1, Math.floor(len / every));
      for (let q = 1; q <= n; q++) {
        const at = len * q / (n + 1); let i = cum.findIndex(c => c >= at); if (i < 1) i = 1;
        const [x0, y0] = s[i - 1], [x1, y1] = s[i], f = (at - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
        let ang = Math.atan2(y1 - y0, x1 - x0); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        out.push({ x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, ang, text: lv.L.toFixed(m.dec) });
      }
    }
  }
  return out;
}

// ---- canvas (report plans, plan images, 3D textures). ox, oy = where plan pixel (0,0) lands; sc = canvas px per plan px
export function drawContour(ctx, floor, ox, oy, sc, pxPerMm, opt = {}) {
  let any = false, i = 0;
  for (const s of srcs(floor)) if (drawOne(ctx, s, ox, oy, sc, pxPerMm, { ...opt, noteRow: i }, floor.h)) { any = true; i++; }
  return any;
}
function drawOne(ctx, floor, ox, oy, sc, pxPerMm, { fill = true, labels = true, note = true, noteRow = 0 } = {}, planH = floor.h) {
  const m = contourOfOne(floor);
  if (!m?.ready) return false;
  const mm = (v) => v * pxPerMm;
  ctx.save();
  if (fill) { const f = fillRaster(m, 2400); if (f) { ctx.globalAlpha = contourOpacity(floor); ctx.imageSmoothingEnabled = false; ctx.drawImage(f.canvas, ox + f.x * sc, oy + f.y * sc, f.w * sc, f.h * sc); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; } }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const lv of m.lines) {
    ctx.strokeStyle = lv.major ? CT_COLOR.major : CT_COLOR.minor; ctx.lineWidth = Math.max(1, mm(lv.major && m.S.major > 1 ? 0.45 : 0.22));
    ctx.beginPath();
    for (const ln of lv.lines) { ln.pts.forEach(([x, y], i) => i ? ctx.lineTo(ox + x * sc, oy + y * sc) : ctx.moveTo(ox + x * sc, oy + y * sc)); if (ln.closed) ctx.closePath(); }
    ctx.stroke();
  }
  if (labels) {
    ctx.font = `700 ${mm(2.6)}px Sarabun, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = mm(0.9);
    for (const l of labelSpots(m, sc, mm(25), mm(110))) {
      ctx.save(); ctx.translate(ox + l.x * sc, oy + l.y * sc); ctx.rotate(l.ang);
      ctx.strokeStyle = '#fff'; ctx.strokeText(l.text, 0, 0); ctx.fillStyle = CT_COLOR.major; ctx.fillText(l.text, 0, 0); ctx.restore();
    }
  }
  if (m.datumPt) {
    const [x, y] = [ox + m.datumPt[0] * sc, oy + m.datumPt[1] * sc], r = mm(1.6);
    ctx.strokeStyle = CT_COLOR.datum; ctx.lineWidth = mm(0.4);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.moveTo(x - r * 1.7, y); ctx.lineTo(x + r * 1.7, y); ctx.moveTo(x, y - r * 1.7); ctx.lineTo(x, y + r * 1.7); ctx.stroke();
    const t = `±0.000 (${m.S.datum})${floor.station ? ' · ' + (floor.station.codes?.[CT_TEST] || floor.station.code) : ''}`; ctx.font = `700 ${mm(2.6)}px Sarabun, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.lineWidth = mm(0.9);
    ctx.strokeStyle = '#fff'; ctx.strokeText(t, x + r * 1.4, y - r); ctx.fillStyle = CT_COLOR.datum; ctx.fillText(t, x + r * 1.4, y - r);
  }
  if (note) {
    const t = (floor.station ? (floor.station.codes?.[CT_TEST] || floor.station.code) + ': ' : '') + contourNote(m); ctx.font = `400 ${mm(2.6)}px Sarabun, sans-serif`;
    const w = ctx.measureText(t).width + mm(3), hh = mm(4.6), X = ox + mm(1.5), Y = oy + planH * sc - (hh + mm(1.5)) * (noteRow + 1);
    ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.fillRect(X, Y, w, hh); ctx.strokeStyle = CT_COLOR.minor; ctx.lineWidth = mm(0.2); ctx.strokeRect(X, Y, w, hh);
    ctx.fillStyle = CT_COLOR.major; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, X + mm(1.5), Y + hh / 2);
  }
  ctx.restore();
  return true;
}

// level and slope at a plan pixel (null outside the surveyed area)
export function levelAt(floor, x, y) {
  for (const s of srcs(floor)) { const r = levelAtOne(s, x, y); if (r) return { ...r, src: s }; }
  return null;
}
function levelAtOne(floor, x, y) {
  const m = contourOfOne(floor);
  if (!m?.ready) return null;
  const [E, N] = m.F.inv(x, y);
  const r = Topo.sample(m.S.P, m.S.Z, m.S.T, E - m.S.ox, N - m.S.oy);
  return r ? { ...r, E, N } : null;
}

// the overall settings a viewer picks (show contour on the workspace plan / in exports / in 3D)
const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === '1'; } catch { return d; } };
export const showOnPlan = () => LS('dm_ct_plan', true);
export const setShowOnPlan = (on) => { try { localStorage.setItem('dm_ct_plan', on ? '1' : '0'); } catch { /* */ } };
