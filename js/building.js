// Building model for the 3D stacked-floor view: shared reference points (like grid intersections)
// pinned on every plan put all floors into one building frame (metres).
//
// project.refs  = { names: ['A-1', 'F-8'], dist: 24, storyH: 3 }      (set once per project)
// floor.ref     = { pts: [[x, y], [x, y]] }   plan pixels of R1 / R2 on this sheet
// floor.sameLevel = true   → this sheet is another zone of the previous floor (same height)
// floor.notPlan   = true   → elevation / detail sheet, never stacked
import { similarity, presentItems } from './overhead.js';
import { fieldByRole, severityInfo } from './templates.js';
import { stationLevel, codeOf } from './tests.js';
import { catOf } from './export.js';
import { anchorPt } from './utils.js';

export const DEFAULT_STORY_H = 3;

export function refsOf(project) {
  const r = project?.refs || {};
  return { names: [r.names?.[0] || '', r.names?.[1] || ''], dist: +r.dist || 0, storyH: +r.storyH || DEFAULT_STORY_H };
}
export const refsReady = (project) => { const r = refsOf(project); return !!(r.names[0].trim() && r.names[1].trim() && r.dist > 0); };
export const floorPinned = (f) => !!(f && !f.notPlan && f.ref?.pts?.length === 2 && f.ref.pts.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])));
export const planFloors = (floors) => floors.filter(f => !f.notPlan);

// plan pixels → building metres (R1 at origin, R2 on +x)
export function toBuilding(project, f) {
  if (!floorPinned(f)) return null;
  const { dist } = refsOf(project);
  return similarity([[f.ref.pts[0], [0, 0]], [f.ref.pts[1], [dist || 1, 0]]]);
}
export const apply = (T, p) => [T.a * p[0] - T.b * p[1] + T.tx, T.b * p[0] + T.a * p[1] + T.ty];

// level index per plan sheet (zones of one floor share a level)
export function levelsOf(floors) {
  const out = new Map();
  let lv = -1;
  for (const f of planFloors(floors)) { if (!(f.sameLevel && lv >= 0)) lv++; out.set(f.id, lv); }
  return out;
}

export function checklist(project, floors) {
  const pf = planFloors(floors);
  const pinned = pf.filter(floorPinned);
  return {
    refs: refsReady(project), pinned: pinned.length, plans: pf.length,
    ready: refsReady(project) && pinned.length >= 2,
    missing: pf.filter(f => !floorPinned(f)),
  };
}

// pass / fail of a test station (any failing test = fail)
export function stationPass(project, s) {
  const l = stationLevel(project, s);
  if (l === 'bad') return 'fail';
  if (l === 'ok' || l === 'warn') return 'pass';
  return 'none';
}
export const PASS = {
  pass: { color: '#2e7d32', label: 'ผ่านเกณฑ์' },
  fail: { color: '#d32f2f', label: 'ไม่ผ่านเกณฑ์' },
  none: { color: '#94a3b8', label: 'ไม่มีเกณฑ์ / ยังไม่บันทึกค่า' },
};

export const DEFAULT_VIEW = { show: { defect: true, test: true }, cats: null, sevs: null, pass: null, lvMin: null, lvMax: null, stacks: true, cam: null, vScale: null, contour: true };
export function viewOf(project) {
  const v = { ...DEFAULT_VIEW, ...(project?.view3d || {}) };
  v.show = { ...DEFAULT_VIEW.show, ...(v.show || {}) };
  return v;
}

const centroid = (pts) => { const n = pts.length; return [pts.reduce((a, p) => a + p[0], 0) / n, pts.reduce((a, p) => a + p[1], 0) / n]; };

// Everything the 3D view and the exported image need, in building metres (x, z = plan; y = height)
export function buildingModel({ project, floors, defects, tests }, view = viewOf(project)) {
  const { storyH } = refsOf(project);
  const levels = levelsOf(floors);
  const nLevels = Math.max(0, ...levels.values()) + 1;
  const slabs = [];
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  // turn the frame so the first pinned sheet lies square on screen (R1→R2 is often a diagonal)
  const base = planFloors(floors).map(f => toBuilding(project, f)).find(Boolean);
  const th = base ? -Math.atan2(base.b, base.a) : 0, cs = Math.cos(th), sn = Math.sin(th);
  const rot = (T) => T && { a: cs * T.a - sn * T.b, b: sn * T.a + cs * T.b, tx: cs * T.tx - sn * T.ty, ty: sn * T.tx + cs * T.ty };
  const { dist } = refsOf(project);
  const refPts = [[0, 0], [cs * dist, sn * dist]];
  for (const f of planFloors(floors)) {
    const T = rot(toBuilding(project, f));
    const lv = levels.get(f.id);
    const corners = T ? [[0, 0], [f.w, 0], [f.w, f.h], [0, f.h]].map(p => apply(T, p)) : null;
    if (corners) corners.forEach(([x, z]) => { box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.z0 = Math.min(box.z0, z); box.z1 = Math.max(box.z1, z); });
    slabs.push({ floor: f, level: lv, T, corners });
  }
  if (!isFinite(box.x0)) Object.assign(box, { x0: 0, z0: 0, x1: 10, z1: 10 });
  // floor spacing is for viewing only: real storey heights look flat next to a wide plan, so by default the
  // spacing is stretched until the stack is about half as tall as the plan is wide (×1 … ×6)
  const autoV = Math.max(1, Math.min(6, 0.5 * Math.max(box.x1 - box.x0, box.z1 - box.z0) / (nLevels * storyH)));
  const vScale = +view.vScale > 0 ? +view.vScale : Math.round(autoV * 2) / 2;
  const gap = storyH * vScale;
  slabs.forEach(s => { s.y = s.level * gap; });
  const lvMin = view.lvMin ?? 0, lvMax = view.lvMax ?? nLevels - 1;
  const inRange = (lv) => lv != null && lv >= lvMin && lv <= lvMax;
  const slabOf = new Map(slabs.map(s => [s.floor.id, s]));
  const markers = [];
  const add = (it, kind) => {
    const s = slabOf.get(it.floorId);
    if (!s || !s.T || !inRange(s.level) || !it.pts?.length) return;
    const [x, z] = apply(s.T, anchorPt(it));
    let color, group, label, cat = null, sev = null;
    if (kind === 'defect') {
      const tpl = project.templates[it.type] || project.templates.structural;
      const sf = fieldByRole(tpl, 'severity');
      const si = sf ? severityInfo(tpl, it.data?.[sf.key]) : null;
      sev = si ? si.label : '__none'; color = si ? si.color : '#94a3b8'; cat = catOf(project, it);
      if (view.cats && !view.cats.includes(cat)) return;
      if (view.sevs && !view.sevs.includes(sev)) return;
      label = `จุดที่ ${it.no ?? ''}`; group = sev;
    } else {
      const ps = stationPass(project, it);
      if (view.pass && !view.pass.includes(ps)) return;
      color = PASS[ps].color; group = ps;
      const ids = Object.keys(it.tests || {});
      label = ids.map(id => codeOf(it, id)).filter(Boolean).join(', ') || 'จุดทดสอบ';
    }
    markers.push({ id: it.id, kind, floorId: it.floorId, foundId: it._found?.id || it.floorId, level: s.level, x, z, y: s.y, color, group, label, cat, sev });
  };
  if (view.show.defect) presentItems(project, floors, defects || []).forEach(d => add(d, 'defect'));
  if (view.show.test) presentItems(project, floors, tests || []).forEach(t => add(t, 'test'));
  // the same spot repeated on 2+ levels → vertical line (within ~2% of the building size, at least 0.5 m)
  const stacks = [];
  if (view.stacks && markers.length) {
    const tol = Math.max(0.5, 0.02 * Math.max(box.x1 - box.x0, box.z1 - box.z0));
    const used = new Set();
    const sorted = [...markers].sort((a, b) => a.level - b.level);
    for (const m of sorted) {
      if (used.has(m)) continue;
      const grp = sorted.filter(o => !used.has(o) && o.kind === m.kind && Math.hypot(o.x - m.x, o.z - m.z) <= tol);
      const lvls = new Set(grp.map(o => o.level));
      if (lvls.size >= 2) {
        grp.forEach(o => used.add(o));
        const x = grp.reduce((a, o) => a + o.x, 0) / grp.length, z = grp.reduce((a, o) => a + o.z, 0) / grp.length;
        stacks.push({ x, z, y0: Math.min(...grp.map(o => o.y)), y1: Math.max(...grp.map(o => o.y)), n: grp.length, levels: lvls.size, kind: m.kind });
      }
    }
  }
  return { slabs, markers, stacks, box, refPts, storyH, gap, vScale, autoV: Math.round(autoV * 2) / 2, nLevels, lvMin, lvMax };
}
