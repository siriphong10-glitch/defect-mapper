// 3D stacked-floor view (three.js, loaded only when opened) + still image for exports.
import { $, $$, esc, h, toast } from './utils.js';
import { blobUrl } from './db.js';
import { buildingModel, viewOf, checklist, levelsOf, planFloors, refsOf, PASS, floorPinned } from './building.js';
import { CATS } from './export.js';
import { fieldByRole } from './templates.js';
import { drawContour, contourReady, contourKey } from './contour.js';

let THREE_P = null;
async function three() {
  if (!THREE_P) THREE_P = Promise.all([import('../vendor/three.module.min.js'), import('../vendor/OrbitControls.js')]).then(([T, O]) => ({ T, OrbitControls: O.OrbitControls }));
  return THREE_P;
}
const fonts = async () => { try { await Promise.all([document.fonts.load('700 20px Sarabun', 'กขค'), document.fonts.load('400 20px Sarabun', 'กขค')]); } catch { /* */ } };
const smallScreen = () => matchMedia('(max-width: 700px)').matches || (navigator.deviceMemory && navigator.deviceMemory <= 4);

// plan image → texture canvas (downsized: 1024 px on phones, 2048 px otherwise)
const texCache = new Map();
async function planTexture(T, f, maxTex, contour = false) {
  const ct = contour && contourReady(f);
  const key = `${f.blobId}|${maxTex}` + (ct ? '|' + f.id + contourKey(f) : '');
  if (texCache.has(key)) return texCache.get(key);
  const p = (async () => {
    const url = await blobUrl(f.blobId);
    if (!url) return null;
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, maxTex / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(img.naturalWidth * k)); c.height = Math.max(2, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    if (ct) drawContour(c.getContext('2d'), f, 0, 0, c.width / f.w, Math.max(c.width, c.height) / 400, { note: false });
    return c;
  })().catch(() => null);
  texCache.set(key, p);
  return p;
}

function textSprite(T, text, { size = 1, color = '#1f2937', bg = 'rgba(255,255,255,.85)', bold = true } = {}) {
  const fs = 48, pad = 14;
  const c = document.createElement('canvas'); const ctx = c.getContext('2d');
  ctx.font = `${bold ? 700 : 400} ${fs}px Sarabun, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  c.width = w; c.height = fs + pad * 1.6;
  ctx.font = `${bold ? 700 : 400} ${fs}px Sarabun, sans-serif`;
  if (bg) { ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0, 0, c.width, c.height, 12) : ctx.rect(0, 0, c.width, c.height); ctx.fill(); }
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, pad, c.height / 2 + 2);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(size * c.width / c.height, size, 1);
  sp.renderOrder = 10;
  return sp;
}

// Build a scene. Returns { scene, camera, size, center, markerMeshes, setPlanOpacity, dispose }
async function buildScene(lib, bundle, view, { maxTex = 2048, aspect = 1.5 } = {}) {
  const T = lib.T;
  const model = buildingModel(bundle, view);
  const { box, slabs } = model;
  const storyH = model.gap; // displayed floor spacing
  const W = Math.max(1, box.x1 - box.x0), D = Math.max(1, box.z1 - box.z0);
  const size = Math.max(W, D, storyH * Math.max(1, model.nLevels));
  const center = new T.Vector3((box.x0 + box.x1) / 2, (model.nLevels - 1) * storyH / 2, (box.z0 + box.z1) / 2);
  const scene = new T.Scene();
  scene.background = new T.Color('#f4f6f8');
  scene.add(new T.AmbientLight(0xffffff, 1.6));
  const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2, 1.5); scene.add(sun);
  const disposables = [];
  const planMats = [];
  const label = Math.max(0.6, size * 0.03);
  const inRange = (lv) => lv >= model.lvMin && lv <= model.lvMax;
  // slabs
  for (const s of slabs) {
    if (!inRange(s.level)) continue;
    if (s.corners) {
      const cv = await planTexture(T, s.floor, maxTex, view.contour !== false);
      const g = new T.BufferGeometry();
      const pos = s.corners.flatMap(([x, z]) => [x, s.y, z]);
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
      g.setIndex([0, 2, 1, 0, 3, 2]);
      let mat;
      if (cv) { const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; mat = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: view.planOpacity ?? 0.55, side: T.DoubleSide, depthWrite: false }); disposables.push(tex); }
      else mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false });
      planMats.push(mat);
      const mesh = new T.Mesh(g, mat); mesh.renderOrder = 1; scene.add(mesh); disposables.push(g, mat);
      const lg = new T.BufferGeometry().setFromPoints([...s.corners, s.corners[0]].map(([x, z]) => new T.Vector3(x, s.y, z)));
      const lm = new T.LineBasicMaterial({ color: 0x2c5282, transparent: true, opacity: 0.6 });
      scene.add(new T.Line(lg, lm)); disposables.push(lg, lm);
      const sp = textSprite(T, s.floor.name, { size: label, color: '#1e3a8a' });
      sp.position.set(box.x0 - label * 0.4, s.y, box.z1); sp.center.set(1, 0.5); scene.add(sp);
    } else {
      // not pinned yet: empty transparent outline, no data
      const pts = [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1], [box.x0, box.z0]].map(([x, z]) => new T.Vector3(x, s.y, z));
      const lg = new T.BufferGeometry().setFromPoints(pts);
      const lm = new T.LineDashedMaterial({ color: 0x94a3b8, dashSize: size * 0.015, gapSize: size * 0.012, transparent: true, opacity: 0.7 });
      const ln = new T.Line(lg, lm); ln.computeLineDistances(); scene.add(ln); disposables.push(lg, lm);
      const pg = new T.PlaneGeometry(W, D); const pm = new T.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.08, side: T.DoubleSide, depthWrite: false });
      const pl = new T.Mesh(pg, pm); pl.rotation.x = -Math.PI / 2; pl.position.set(center.x, s.y, center.z); scene.add(pl); disposables.push(pg, pm);
      const sp = textSprite(T, `${s.floor.name} — ยังไม่ตรึงจุดอ้างอิง`, { size: label, color: '#64748b', bold: false });
      sp.position.set(box.x0 - label * 0.4, s.y, box.z1); sp.center.set(1, 0.5); scene.add(sp);
    }
  }
  // shared reference points as vertical axes
  const r = refsOf(bundle.project);
  const yTop = (model.nLevels - 1) * storyH + storyH * 0.5;
  [[...model.refPts[0], r.names[0]], [...model.refPts[1], r.names[1]]].forEach(([x, z, n]) => {
    const lg = new T.BufferGeometry().setFromPoints([new T.Vector3(x, -storyH * 0.3, z), new T.Vector3(x, yTop, z)]);
    const lm = new T.LineDashedMaterial({ color: 0x7c3aed, dashSize: storyH * 0.15, gapSize: storyH * 0.1 });
    const ln = new T.Line(lg, lm); ln.computeLineDistances(); scene.add(ln); disposables.push(lg, lm);
    const sp = textSprite(T, n, { size: label * 0.8, color: '#6d28d9' }); sp.position.set(x, yTop + label * 0.4, z); scene.add(sp);
  });
  // markers: defects = spheres, tests = cubes
  const rad = Math.max(0.15, size * 0.011);
  const sph = new T.SphereGeometry(rad, 16, 12), cube = new T.BoxGeometry(rad * 1.6, rad * 1.6, rad * 1.6);
  disposables.push(sph, cube);
  const matCache = new Map();
  const matOf = (c) => { if (!matCache.has(c)) { const m = new T.MeshLambertMaterial({ color: c }); matCache.set(c, m); disposables.push(m); } return matCache.get(c); };
  const markerMeshes = [];
  for (const m of model.markers) {
    const mesh = new T.Mesh(m.kind === 'test' ? cube : sph, matOf(m.color));
    mesh.position.set(m.x, m.y + rad * 1.05, m.z);
    mesh.userData = m; mesh.renderOrder = 3;
    scene.add(mesh); markerMeshes.push(mesh);
  }
  // repeated spots across levels
  const stackMat = new T.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.45 }); disposables.push(stackMat);
  for (const s of model.stacks) {
    const hgt = s.y1 - s.y0; if (hgt <= 0) continue;
    const cg = new T.CylinderGeometry(rad * 0.28, rad * 0.28, hgt, 8); disposables.push(cg);
    const c = new T.Mesh(cg, stackMat); c.position.set(s.x, s.y0 + hgt / 2 + rad, s.z); scene.add(c);
  }
  const camera = new T.PerspectiveCamera(40, aspect, size / 500, size * 40);
  if (view.cam?.pos && view.cam?.target) { camera.position.fromArray(view.cam.pos); }
  else {
    // fit the whole stack: bounding sphere seen from the front-right, a little above
    const rS = 0.5 * Math.hypot(W, D, (model.nLevels - 1) * storyH) * 1.08;
    const fovH = Math.atan(Math.tan(20 * Math.PI / 180) * Math.min(1, aspect));
    const dir = new T.Vector3(0.75, 0.62, 1).normalize();
    camera.position.copy(center).addScaledVector(dir, rS / Math.sin(fovH));
  }
  const target = view.cam?.target ? new T.Vector3().fromArray(view.cam.target) : center.clone();
  camera.lookAt(target);
  if (!view.cam?.pos) {
    // tighten: move the camera until the stack fills ~85% of the frame
    const yMax = (model.nLevels - 1) * storyH;
    const pts = [];
    for (const s of slabs) if (s.corners && s.level >= model.lvMin && s.level <= model.lvMax) s.corners.forEach(([x, z]) => pts.push(new T.Vector3(x, s.y, z)));
    if (!pts.length) for (const x of [box.x0, box.x1]) for (const z of [box.z0, box.z1]) for (const y of [0, yMax]) pts.push(new T.Vector3(x, y, z));
    for (let k = 0; k < 4; k++) {
      camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      const m = Math.max(...pts.map(p => { const q = p.clone().project(camera); return Math.max(Math.abs(q.x), Math.abs(q.y)); }));
      if (!isFinite(m) || m <= 0) break;
      const d = camera.position.distanceTo(target) * (m / 0.85);
      camera.position.sub(target).setLength(d).add(target);
    }
  }
  return {
    scene, camera, target, size, center, model, markerMeshes,
    setPlanOpacity: (o) => planMats.forEach(m => { m.opacity = o; }),
    dispose: () => { disposables.forEach(d => d.dispose?.()); scene.traverse(o => { if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); } }); },
  };
}

// legend lines for the current filters (used on screen and in the exported image)
function legendOf(bundle, view, model) {
  const out = [];
  if (view.show.defect && model.markers.some(m => m.kind === 'defect')) {
    const seen = new Map();
    for (const m of model.markers) if (m.kind === 'defect' && !seen.has(m.sev)) seen.set(m.sev, m.color);
    out.push({ title: '● ความเสียหาย (สีตามระดับ)', items: [...seen.entries()].map(([l, c]) => ({ color: c, label: l === '__none' ? 'ยังไม่ระบุ' : l })) });
  }
  if (view.show.test && model.markers.some(m => m.kind === 'test')) {
    const used = new Set(model.markers.filter(m => m.kind === 'test').map(m => m.group));
    out.push({ title: '■ จุดทดสอบ', items: Object.entries(PASS).filter(([k]) => used.has(k)).map(([, v]) => ({ color: v.color, label: v.label })) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Still image for exports (uses the angle and filters saved from the screen)
// ---------------------------------------------------------------------------------------
export function canRender3d(bundle) { return checklist(bundle.project, bundle.floors).ready; }

export async function renderBuildingImage(bundle, { w = 2400, h: hh = 1600 } = {}) {
  if (!canRender3d(bundle)) return null;
  const lib = await three(); await fonts();
  const view = viewOf(bundle.project);
  const canvas = document.createElement('canvas');
  const renderer = new lib.T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(w, hh, false);
  const sc = await buildScene(lib, bundle, view, { maxTex: 2048, aspect: w / hh });
  try {
    renderer.render(sc.scene, sc.camera);
    // compose: render + title band + legend
    const out = document.createElement('canvas'); out.width = w; out.height = hh;
    const ctx = out.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    const legend = legendOf(bundle, view, sc.model);
    const pinnedN = planFloors(bundle.floors).filter(floorPinned).length, allN = planFloors(bundle.floors).length;
    const lines = [];
    legend.forEach(g => { lines.push({ head: g.title }); g.items.forEach(i => lines.push(i)); });
    if (sc.model.stacks.length) lines.push({ line: true, label: `แนวที่พบซ้ำหลายชั้น (${sc.model.stacks.length} แนว)` });
    if (pinnedN < allN) lines.push({ note: `ตรึงจุดอ้างอิงแล้ว ${pinnedN}/${allN} แปลน — แปลนที่ยังไม่ตรึงแสดงเป็นกรอบเส้นประ ไม่มีข้อมูล` });
    const fs = Math.round(hh * 0.019), lh = fs * 1.55, pad = fs;
    ctx.font = `400 ${fs}px Sarabun, sans-serif`;
    const bw = Math.max(...lines.map(l => ctx.measureText(l.head || l.label || l.note).width)) + fs * 3 + pad;
    const bh = lines.length * lh + pad * 1.2;
    if (lines.length) {
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
      ctx.fillRect(pad, hh - bh - pad, bw, bh); ctx.strokeRect(pad, hh - bh - pad, bw, bh);
      lines.forEach((l, i) => {
        const y = hh - bh - pad + pad * 0.6 + i * lh + lh / 2;
        if (l.head) { ctx.font = `700 ${fs}px Sarabun, sans-serif`; ctx.fillStyle = '#1f2937'; ctx.fillText(l.head, pad * 1.6, y + fs * 0.35); return; }
        ctx.font = `400 ${fs}px Sarabun, sans-serif`;
        if (l.color) { ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(pad * 2.4, y, fs * 0.38, 0, Math.PI * 2); ctx.fill(); }
        if (l.line) { ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pad * 2.4, y - fs * 0.5); ctx.lineTo(pad * 2.4, y + fs * 0.5); ctx.stroke(); }
        ctx.fillStyle = l.note ? '#64748b' : '#1f2937';
        ctx.fillText(l.label || l.note, l.note ? pad * 1.6 : pad * 3.4, y + fs * 0.35);
      });
    }
    const blob = await new Promise(r => out.toBlob(r, 'image/png'));
    return { blob, w, h: hh, pinned: pinnedN, plans: allN, stacks: sc.model.stacks.length };
  } finally {
    sc.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
  }
}

// ---------------------------------------------------------------------------------------
// Interactive viewer
// ---------------------------------------------------------------------------------------
// ctx: { project, floors, defects, tests, editable, onGoto(mode, floorId, itemId), saveView(view) }
export async function openBuilding3d(ctx) {
  const bundle = { project: ctx.project, floors: ctx.floors, defects: ctx.defects, tests: ctx.tests };
  const ck = checklist(bundle.project, bundle.floors);
  if (!ck.ready) { toast('ยังตั้งจุดอ้างอิงร่วมไม่ครบ', 'error'); return; }
  const busy = h('<div class="toast" style="position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:2100">กำลังเปิดภาพอาคาร 3 มิติ…</div>');
  document.body.appendChild(busy);
  let lib;
  try { lib = await three(); await fonts(); } catch (e) { busy.remove(); toast('โหลดส่วนแสดงผล 3 มิติไม่สำเร็จ: ' + e.message, 'error'); return; }
  const p = bundle.project;
  const view = JSON.parse(JSON.stringify(viewOf(p)));
  const levels = levelsOf(bundle.floors);
  const nLv = Math.max(0, ...levels.values()) + 1;
  const lvName = (lv) => planFloors(bundle.floors).filter(f => levels.get(f.id) === lv).map(f => f.name).join(' / ');
  // filter options with counts
  const sevs = new Map();
  for (const t of Object.values(p.templates)) (fieldByRole(t, 'severity')?.options || []).forEach(o => sevs.set(o.label, o.color));
  const chips = (name, list, sel) => list.map(([v, label, color]) => `<label class="chip ${!sel || sel.includes(v) ? 'on' : ''}"><input type="checkbox" name="${name}" value="${esc(v)}" ${!sel || sel.includes(v) ? 'checked' : ''}>${color ? `<i class="b3-dot" style="background:${color}"></i>` : ''}${esc(label)}</label>`).join('');
  const lvOpts = (cur) => Array.from({ length: nLv }, (_, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(lvName(i))}</option>`).join('');
  const el = h(`<div class="b3d">
    <div class="b3-bar">
      <b class="b3-title">ภาพอาคาร 3 มิติ — ${esc(p.name)}</b>
      <span class="b3-hint">ลากเพื่อหมุน • คลิกขวา/สองนิ้วเพื่อเลื่อน • ล้อเมาส์/ถ่างนิ้วเพื่อซูม • คลิกหมุดเพื่อดูจุด</span>
      <span class="b3-sp"></span>
      <button class="btn sm ghost" id="b3Filt" type="button">ตัวกรอง ▾</button>
      <button class="btn sm ghost" id="b3Reset" type="button" title="กลับมุมมองเริ่มต้น">⟲ มุมเริ่มต้น</button>
      <button class="btn sm primary" id="b3Close" type="button">ปิด</button>
    </div>
    <div class="b3-filters" hidden>
      <div class="b3-row"><b>แสดง</b>
        <label class="chip ${view.show.defect ? 'on' : ''}"><input type="checkbox" name="b3show" value="defect" ${view.show.defect ? 'checked' : ''}>● ความเสียหาย</label>
        <label class="chip ${view.show.test ? 'on' : ''}"><input type="checkbox" name="b3show" value="test" ${view.show.test ? 'checked' : ''}>■ จุดทดสอบ</label>
        <label class="chip ${view.stacks ? 'on' : ''}"><input type="checkbox" name="b3stack" ${view.stacks ? 'checked' : ''}>│ เส้นแนวที่พบซ้ำหลายชั้น</label>
        ${planFloors(bundle.floors).some(f => contourReady(f)) ? `<label class="chip ${view.contour !== false ? 'on' : ''}"><input type="checkbox" name="b3ct" ${view.contour !== false ? 'checked' : ''}>〰 เส้นชั้นความสูง (Contour)</label>` : ''}</div>
      <div class="b3-row"><b>หมวด</b>${chips('b3cat', CATS.map(c => [c.id, c.label]), view.cats)}</div>
      <div class="b3-row"><b>ระดับความเสียหาย</b>${chips('b3sev', [...[...sevs.entries()].map(([l, c]) => [l, l, c]), ['__none', 'ยังไม่ระบุ', '#94a3b8']], view.sevs)}</div>
      <div class="b3-row"><b>ผลทดสอบ</b>${chips('b3pass', Object.entries(PASS).map(([k, v]) => [k, v.label, v.color]), view.pass)}</div>
      <div class="b3-row"><b>ช่วงชั้น</b><select class="inp" id="b3lv0">${lvOpts(view.lvMin ?? 0)}</select> ถึง <select class="inp" id="b3lv1">${lvOpts(view.lvMax ?? nLv - 1)}</select>
        <b style="margin-left:12px">ความทึบแปลน</b><input type="range" id="b3op" min="0.1" max="1" step="0.05" value="${view.planOpacity ?? 0.55}"></div>
      <div class="b3-row"><b>ระยะห่างระหว่างชั้น</b><input type="range" id="b3vs" min="1" max="8" step="0.5"><span id="b3vsT"></span>
        <button class="btn sm ghost" id="b3vsAuto" type="button">อัตโนมัติ</button><span class="hint">ใช้เพื่อการแสดงผลเท่านั้น ระยะจริงคือความสูงชั้นที่ตั้งไว้</span></div>
      <p class="hint" style="margin:4px 0 0">มุมมองและตัวกรองที่ตั้งไว้ล่าสุดจะใช้กับภาพที่แนบในไฟล์ส่งออก</p>
    </div>
    <div class="b3-stage"><div class="b3-tip" hidden></div><div class="b3-card" hidden></div><div class="b3-legend"></div></div>
  </div>`);
  document.body.appendChild(el);
  busy.remove();
  const stage = $('.b3-stage', el);
  const renderer = new lib.T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  stage.prepend(renderer.domElement);
  let sc = null, controls = null, raf = 0;
  const maxTex = smallScreen() ? 1024 : 2048;
  const render = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (sc) renderer.render(sc.scene, sc.camera); }); };
  const resize = () => { const r = stage.getBoundingClientRect(); renderer.setSize(r.width, r.height); if (sc) { sc.camera.aspect = r.width / Math.max(1, r.height); sc.camera.updateProjectionMatrix(); } render(); };
  let saveT = 0;
  const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { p.view3d = JSON.parse(JSON.stringify(view)); ctx.saveView?.(p.view3d); }, 900); };
  const camState = () => ({ pos: sc.camera.position.toArray().map(v => +v.toFixed(3)), target: controls.target.toArray().map(v => +v.toFixed(3)) });
  const drawLegend = () => {
    const lg = legendOf(bundle, view, sc.model);
    const pinned = planFloors(bundle.floors).filter(floorPinned).length, all = planFloors(bundle.floors).length;
    $('.b3-legend', el).innerHTML = lg.map(g => `<div><b>${esc(g.title)}</b>${g.items.map(i => `<span><i class="b3-dot" style="background:${i.color}"></i>${esc(i.label)}</span>`).join('')}</div>`).join('')
      + (sc.model.stacks.length ? `<div><span><i class="b3-line"></i>แนวที่พบซ้ำหลายชั้น ${sc.model.stacks.length} แนว</span></div>` : '')
      + `<div class="muted">แสดง ${sc.model.markers.length} จุด • ตรึงจุดอ้างอิงแล้ว ${pinned}/${all} แปลน</div>`;
  };
  const rebuild = async (keepCam = true) => {
    const cam = keepCam && sc ? camState() : view.cam;
    if (sc) sc.dispose();
    sc = await buildScene(lib, bundle, { ...view, cam }, { maxTex, aspect: 1.5 });
    if (!controls) {
      controls = new lib.OrbitControls(sc.camera, renderer.domElement);
      controls.enableDamping = false; controls.screenSpacePanning = true;
      controls.addEventListener('change', render);
      controls.addEventListener('end', () => { view.cam = camState(); persist(); });
    } else controls.object = sc.camera;
    controls.target.copy(sc.target); controls.update();
    resize(); drawLegend(); render();
    $('#b3vs', el).value = sc.model.vScale; $('#b3vsT', el).textContent = `×${sc.model.vScale}${view.vScale ? '' : ' (อัตโนมัติ)'}`;
  };
  await rebuild(false);
  window.addEventListener('resize', resize);
  // hover / click on markers
  const ray = new lib.T.Raycaster(); const ndc = new lib.T.Vector2();
  const hit = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, sc.camera);
    return ray.intersectObjects(sc.markerMeshes, false)[0]?.object?.userData || null;
  };
  const floorName = (id) => bundle.floors.find(f => f.id === id)?.name || '';
  const tip = $('.b3-tip', el), card = $('.b3-card', el);
  renderer.domElement.addEventListener('pointermove', (e) => {
    const m = e.buttons ? null : hit(e);
    renderer.domElement.style.cursor = m ? 'pointer' : '';
    if (!m) { tip.hidden = true; return; }
    const r = stage.getBoundingClientRect();
    tip.hidden = false; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 10) + 'px';
    tip.textContent = `${m.label} • ${floorName(m.floorId)}`;
  });
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const m = hit(e);
    if (!m) { card.hidden = true; return; }
    const grp = m.kind === 'defect' ? (m.sev === '__none' ? 'ยังไม่ระบุระดับ' : m.sev) : PASS[m.group].label;
    card.hidden = false;
    card.innerHTML = `<b>${esc(m.label)}</b><div class="muted">${m.kind === 'defect' ? 'ความเสียหาย' : 'จุดทดสอบ'} • ${esc(floorName(m.floorId))}${m.foundId !== m.floorId ? ` (พบจาก ${esc(floorName(m.foundId))})` : ''}</div>
      <div><i class="b3-dot" style="background:${m.color}"></i>${esc(grp)}</div><button class="btn sm primary" type="button">ไปที่จุดนี้ในแปลน</button>`;
    $('button', card).onclick = () => { close(); ctx.onGoto?.(m.kind === 'defect' ? 'defect' : 'test', m.foundId, m.id); };
  });
  // filters
  const readChips = (name, all) => { const on = $$(`[name=${name}]:checked`, el).map(x => x.value); return on.length === all ? null : on; };
  $$('.b3-filters .chip input', el).forEach(i => i.onchange = () => {
    i.closest('.chip').classList.toggle('on', i.checked);
    view.show = { defect: !!$('[name=b3show][value=defect]', el).checked, test: !!$('[name=b3show][value=test]', el).checked };
    view.stacks = !!$('[name=b3stack]', el).checked;
    if ($('[name=b3ct]', el)) view.contour = !!$('[name=b3ct]', el).checked;
    view.cats = readChips('b3cat', CATS.length); view.sevs = readChips('b3sev', sevs.size + 1); view.pass = readChips('b3pass', 3);
    persist(); rebuild();
  });
  const lvChange = () => {
    let a = +$('#b3lv0', el).value, b = +$('#b3lv1', el).value; if (a > b) [a, b] = [b, a];
    view.lvMin = a === 0 ? null : a; view.lvMax = b === nLv - 1 ? null : b; persist(); rebuild();
  };
  $('#b3lv0', el).onchange = lvChange; $('#b3lv1', el).onchange = lvChange;
  $('#b3op', el).oninput = (e) => { view.planOpacity = +e.target.value; sc.setPlanOpacity(view.planOpacity); render(); persist(); };
  $('#b3vs', el).onchange = (e) => { view.vScale = +e.target.value; view.cam = null; persist(); rebuild(false); };
  $('#b3vs', el).oninput = (e) => { $('#b3vsT', el).textContent = `×${e.target.value}`; };
  $('#b3vsAuto', el).onclick = () => { view.vScale = null; view.cam = null; persist(); rebuild(false); };
  $('#b3Filt', el).onclick = () => { const f = $('.b3-filters', el); f.hidden = !f.hidden; resize(); };
  $('#b3Reset', el).onclick = () => { view.cam = null; persist(); rebuild(false); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  function close() {
    clearTimeout(saveT); p.view3d = JSON.parse(JSON.stringify(view)); ctx.saveView?.(p.view3d);
    window.removeEventListener('resize', resize); document.removeEventListener('keydown', onKey);
    controls?.dispose(); sc?.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); el.remove();
  }
  $('#b3Close', el).onclick = close;
  return { close };
}
