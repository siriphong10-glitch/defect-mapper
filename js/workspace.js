import { db, uid, blobUrl, forgetUrl } from './db.js';
import { $, $$, esc, h, verText, modal, confirmBox, promptBox, toast, pickFiles, compressImage, debounce, naturalCmp,
  loadImage, polyArea, centroid , polyLen, anchorPt, isPoly } from './utils.js';
import { loadBundle, touch, suggestNo, isDuplicateNo, renumberAll, compactNumbers, dupNumbers, normNo } from './project.js';
import { TYPE_LABELS, fieldByRole, severityInfo, NO_SEVERITY_COLOR, textOn, defectTitle, groupKey, parseQty, fmtQty, repairQty, QTY_UNITS } from './templates.js';
import { dropdown, projectDialog, editLogin } from './app.js';
import * as sync from './sync.js';
import { prefixFor, nextCode, stationLevel, levelColor, typeDef, settingsOf, allTypes, ensureCodes, stationLabel, typePrefix, codeOf } from './tests.js';
import { buildTestPanel, stationChips, pickTypeSet, testSettingsEditor } from './test-panel.js';
import { canOverhead, isOverhead, upperFloor, similarity, overheadView, joinName } from './overhead.js';
import { renderDashboard, exportDashboardPng } from './dashboard.js';
import { refsOf, refsReady, floorPinned, checklist } from './building.js';
import { openBuilding3d } from './building3d.js';
import { contourOf, contourReady, contourOpacity, fillUrl, labelSpots, levelAt, showOnPlan, setShowOnPlan, CT_COLOR, setContourPins, sourcesOf, pinSource, CT_TEST } from './contour.js';
import { computeSurvey, fixData, fitPlan, floorFit, sgn } from './topo.js';
import './keypad.js';

const ICON = {
  select: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 3l14 8-6 1.5L10 19z"/></svg>',
  point: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.9 6.5 12.5 6.5 12.5s6.5-7.6 6.5-12.5A6.5 6.5 0 0 0 12 2.5z"/><circle cx="12" cy="9" r="2.3"/></svg>',
  area: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 7l7-4 9 6-3 11-11-2z" fill="currentColor" fill-opacity=".15"/><circle cx="4" cy="7" r="1.6" fill="currentColor"/><circle cx="11" cy="3" r="1.6" fill="currentColor"/><circle cx="20" cy="9" r="1.6" fill="currentColor"/><circle cx="17" cy="20" r="1.6" fill="currentColor"/><circle cx="6" cy="18" r="1.6" fill="currentColor"/></svg>',
  line: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18l6-7 5 4 7-10"/><circle cx="3" cy="18" r="1.6" fill="currentColor"/><circle cx="21" cy="5" r="1.6" fill="currentColor"/></svg>',
  rect: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="6" width="16" height="12" rx="1" fill="currentColor" fill-opacity=".15"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 15l12-12 6 6-12 12z"/><path d="M7 11l2 2M10 8l2 2M13 5l2 2"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5" opacity=".6"/></svg>',
  flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5.5 9.5A1.6 1.6 0 0 0 5.9 21h12.2a1.6 1.6 0 0 0 1.4-2.5L14 9V3"/><path d="M7.5 15h9"/></svg>',
  label: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M10 9h3v7"/></svg>',
  contour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 17c3-3 6 1 9-2s5-6 9-4"/><path d="M3 11c3-2 5 1 8-1s5-4 10-3" opacity=".75"/><path d="M5 5.5c2-1 4 .5 6-.5s4-2 7-1" opacity=".5"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18" stroke-dasharray="3 2.4"/><path d="M12 20V9M7.5 13.5 12 9l4.5 4.5"/></svg>',
};
const TOOL_HINT = {
  select: 'คลิกเลือกจุด • ลากจุดเพื่อย้าย • ลากพื้นที่ว่างเพื่อเลื่อนแปลน • ล้อเมาส์เพื่อซูม',
  point: 'คลิกบนแปลนเพื่อปักจุดความเสียหาย',
  area: 'คลิกทีละมุมเพื่อวาดพื้นที่ • คลิกจุดแรก / ดับเบิลคลิก / Enter เพื่อจบ • Backspace ลบมุมล่าสุด • Esc ยกเลิก',
  line: 'คลิกทีละจุดเพื่อวาดเส้น (เช่น แนวรอยร้าว) • กด ✓ เสร็จ หรือคลิกจุดสุดท้ายซ้ำเพื่อจบ • Esc ยกเลิก',
  rect: 'ลากเพื่อวาดพื้นที่สี่เหลี่ยม',
  scale: 'คลิก 2 จุดบนแปลนที่ทราบระยะจริง (เช่น ระยะกริด) แล้วใส่ความยาวเป็นเมตร',
};

let S = null; // workspace state
window.__dm = { get S() { return S; } }; // for debugging/tests

export async function openWorkspace(root, projectId) {
  setContourPins(() => S.tests || []);
  if (sync.REMOTE) {
    if (!(await db.get('projects', projectId))) root.innerHTML = '<div class="empty" style="padding-top:120px">กำลังโหลดโครงการจากระบบกลาง…</div>';
    try {
      const r = await sync.pullProject(projectId);
      if (r === 'deleted') { toast('โครงการนี้ถูกลบออกจากระบบกลางแล้ว', 'error'); await db.deleteProject(projectId, { local: true }); return false; }
    } catch (e) { console.warn(e); toast('เชื่อมต่อระบบกลางไม่ได้ — แสดงข้อมูลที่เคยโหลดไว้ในเครื่อง', 'error', 5000); }
  }
  const b = await loadBundle(projectId);
  if (!b) return false;
  S = {
    root, ...b,
    floorId: null, selectedId: null, tool: 'select', copyPrev: false, showLabels: true,
    view: { tx: 0, ty: 0, s: 1 }, draft: null, img: null, imgUrl: null, lastCreatedId: null,
    filter: '', mode: ['test', 'overview'].includes(localStorage.getItem('dm_mode_' + projectId)) ? localStorage.getItem('dm_mode_' + projectId) : 'defect',
    showOther: localStorage.getItem('dm_show_other') !== '0',
    confirm: localStorage.getItem('dm_confirm') !== '0', pending: null,
    overhead: localStorage.getItem('dm_over') === '1', // new pins are 'overhead' (soffit of the floor above)
  };
  S.floorId = (b.floors[0] || {}).id || null;
  ensureCodes(b.project, S.tests);
  document.title = b.project.name + ' — Inspect Recorder';
  renderShell();
  await selectFloor(S.floorId, true);
  if (S.floors.some(f => f.contour?.data) && canEdit()) { try { await migrateFloorContours(); renderList(); renderPins(); renderContour(); renderTools(); } catch (e) { console.warn(e); } }
  if (S.mode === 'overview') renderDash();
  startPolling();
  // มีจุดทดสอบ Total Station: เตรียมโปรแกรมและข้อมูลกล้องไว้ในเครื่องเงียบ ๆ ตอนยังมีสัญญาณ (เปิดหมุดได้ทันที / ใช้ได้ตอนไม่มีสัญญาณ)
  if (navigator.onLine && S.tests.some(t => t.tests?.tsCrack || t.tests?.tsBeam)) setTimeout(() => import('./tscm.js').then(m => m.prepare(P(), { quiet: true })).catch(() => {}), 2500);
  return true;
}

const canEdit = () => sync.canEdit();

// ---- keep in sync with changes made by other people
let pollTimer = null;
function startPolling() {
  clearInterval(pollTimer);
  if (!sync.REMOTE) return;
  const mine = S;
  pollTimer = setInterval(async () => {
    if (S !== mine || !document.body.contains($('#canvas'))) { clearInterval(pollTimer); return; }
    if (document.hidden || sync.pendingCount() || S.draft || gesture) return;
    if (document.activeElement && $('#right')?.contains(document.activeElement)) return; // user is typing
    try {
      const pid = S.project.id;
      const v = await sync.remoteVersion(pid);
      if (v == null || (v === sync.localVersion(pid) && !sync.staleProjects.has(pid))) return;
      if (await sync.pullProject(pid) !== true) return;
      await reloadFromLocal();
    } catch (e) { /* offline: try again next tick */ }
  }, 15000);
}

async function reloadFromLocal() {
  const b = await loadBundle(S.project.id);
  if (!b) return;
  const oldFloor = curFloor();
  S.project = b.project; S.floors = b.floors; S.defects = b.defects; S.tests = b.tests; ensureCodes(S.project, S.tests);
  if (S.selectedId && !selected()) S.selectedId = null;
  renderTitle();
  const nf = curFloor();
  if (!nf || !oldFloor || nf.blobId !== oldFloor.blobId) await selectFloor(nf ? nf.id : (S.floors[0]?.id || null));
  else { S.img = { w: nf.w, h: nf.h }; refreshAll(); renderCanvasBase(); }
}

const P = () => S.project;
const tplOf = (d) => P().templates[d.type] || P().templates.structural;
const curFloor = () => S.floors.find(f => f.id === S.floorId) || null;
const isTest = () => S.mode === 'test';
const curItems = () => (isTest() ? S.tests : S.defects);
const floorDefects = () => curItems().filter(d => d.floorId === S.floorId);
const selected = () => curItems().find(d => d.id === S.selectedId) || null;
const itemLabel = (d) => (d.layer === 'test' ? d.code : d.no);

export function defectColor(project, d) {
  const tpl = project.templates[d.type] || project.templates.structural;
  const sf = fieldByRole(tpl, 'severity');
  const info = sf ? severityInfo(tpl, d.data?.[sf.key]) : null;
  return info ? info.color : NO_SEVERITY_COLOR;
}

// ===================================================================== shell
function renderShell() {
  const p = P();
  S.root.innerHTML = '';
  const el = h(`<div class="ws ${S.mode === 'overview' ? 'overview' : ''} ${winClasses()}" style="--accent:${esc(p.accent)}">
    <div class="ws-top tb">
      <button class="tb-cell tb-back" id="back" title="กลับหน้ารวมโครงการ"><span class="px-logo"><img class="px-full" src="img/performax-logo-white.png" alt="Performax"><img class="px-mark" src="img/performax-mark-white.png" alt="Performax"></span><span class="tb-app"><b>Inspect Recorder</b><small>← โครงการทั้งหมด</small></span></button>
      <div class="tb-cell title"><small class="tb-lbl">โครงการ</small><h2 id="pname"></h2><div class="sub" id="psub"></div></div>
      <div class="tb-cell tb-mode"><div class="mode-seg" id="modeSeg"><button data-mode="overview" title="ภาพรวมโครงการ" class="${S.mode === 'overview' ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg><span>ภาพรวม</span></button><button data-mode="defect" title="ปักตำแหน่งความเสียหาย" class="${S.mode === 'defect' ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg><span>ความเสียหาย</span></button><button data-mode="test" title="ผลการทดสอบ" class="${isTest() ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6l-5.4 9.2A1.9 1.9 0 0 0 6.2 21h11.6a1.9 1.9 0 0 0 1.6-2.8L14 9V3"/><path d="M7.5 15h9"/></svg><span>ผลทดสอบ</span></button></div></div>
      <div class="tb-cell tb-sync"><span data-sync></span></div>
      <div class="tb-cell tb-acts">
      ${sync.REMOTE ? `<button class="btn ghost tb-auth ${canEdit() ? 'editing' : ''}" id="btnAuth" title="${canEdit() ? 'ออกจากโหมดแก้ไข (ตอนนี้แก้ไขได้)' : 'เข้าโหมดแก้ไข'}">${canEdit() ? '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/></svg><span class="lbl">ออกโหมดแก้ไข</span>' : '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span class="lbl">เข้าโหมดแก้ไข</span>'}</button>` : ''}
      <button class="btn edit-only" id="btnTpl" title="${isTest() ? 'ตั้งค่าการทดสอบและเกณฑ์ประเมิน' : 'แก้ไขหัวข้อและตัวเลือกความเสียหาย'}"><span aria-hidden="true">⚙</span><span class="lbl">${isTest() ? 'การทดสอบและเกณฑ์' : 'หัวข้อความเสียหาย'}</span></button>
      <button class="btn tb-win" id="btnWin" title="เลือกแถบที่แสดงบนหน้าจอ"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M3 9h6"/></svg><span class="lbl">หน้าต่าง</span></button>
      <button class="icon-btn" id="btnMore" title="เพิ่มเติม">⋯</button>
      <span class="exp-split"><button class="btn primary" id="btnExport" title="ส่งออกรายงาน"><span aria-hidden="true">⤓</span><span class="lbl">ส่งออก</span></button><button class="btn primary" id="btnExportMenu" title="เลือกรูปแบบไฟล์">▾</button></span>
      </div>
    </div>
    <div class="ws-floors">
      <button class="btn sm edit-only" id="btnImport" title="นำเข้ารูปแปลน (JPG/PNG) หรือ PDF ได้หลายไฟล์ในครั้งเดียว"><span aria-hidden="true">＋</span><span class="lbl">นำเข้าแปลนชั้น</span></button>
      <div class="floor-nav" id="ftabs"></div>
    </div>
    <div class="ws-main">
      <aside class="ws-left ${(localStorage.getItem('dm_left_collapsed') === '1' || isPhone()) ? 'collapsed' : ''}" id="left">
        <button class="ltoggle" id="lToggle" title="ซ่อน/แสดงรายการความเสียหาย ( [ )"></button>
        <div class="lhead"><h4><span class="seg lscope" id="lScope"><button type="button" data-scope="floor" class="${listScope() === 'floor' ? 'on' : ''}">ชั้นนี้</button><button type="button" data-scope="all" class="${listScope() === 'all' ? 'on' : ''}">ทั้งโครงการ</button></span><span class="muted" id="lcount"></span><button type="button" class="btn sm ghost edit-only lrenum" id="lRenum" title="ปิดช่องเลขที่หายไปหลังลบจุด โดยคงลำดับเดิม เช่น ลบจุด 21 แล้ว 22 → 21">⇅ รันเลขใหม่</button></h4>
          <div class="lrow"><input class="inp" id="lfilter" type="text" placeholder="${isTest() ? 'ค้นหารหัส / ชนิดการทดสอบ' : 'ค้นหาเลข / หัวข้อ'}">
          <select class="inp" id="lsort" title="การเรียงรายการ">${(isTest()
            ? [['no', 'เรียงตามรหัส'], ['test', 'จัดกลุ่มตามการทดสอบ']]
            : [['no', 'เรียงตามเลข'], ['cat', 'จัดกลุ่มตามหมวดงาน'], ['title', 'จัดกลุ่มตามหัวข้อ']]).map(([v, l]) => `<option value="${v}" ${listSort() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="dlist" id="dlist"></div>
      </aside>
      <div class="ws-canvas" id="canvas"></div>
      <aside class="ws-right closed" id="right"></aside>
      <div class="dash-wrap" id="dash"></div>
    </div>
    <div class="ws-tools" id="tools"></div>
  </div>`);
  S.root.appendChild(el);
  $('#back').onclick = () => { location.hash = '#/'; };
  $('#btnImport').onclick = importFloors;
  $$('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $('#btnTpl').onclick = async () => {
    if (isTest()) {
      testSettingsEditor(P(), async () => { await touch(P()); refreshAll(); });
      return;
    }
    const { templateEditor } = await import('./tpl-editor.js');
    templateEditor(P(), async () => {
      await touch(P());
      const nb = await loadBundle(P().id); S.defects = nb.defects; S.tests = nb.tests; ensureCodes(P(), S.tests); // option renames may have updated pins
      refreshAll();
    });
  };
  const openExport = async (fmt) => {
    if (fmt === 'dashboard' || (!fmt && S.mode === 'overview')) { if (S.mode !== 'overview') await setMode('overview'); exportDashboardPng(P()); return; }
    if (fmt === 'tests' || (!fmt && isTest())) { const { exportTestsDialog } = await import('./test-export.js'); exportTestsDialog(S.project.id); return; }
    const { exportDialog } = await import('./export.js');
    if (!fmt) fmt = (await db.getMeta('exportPrefs', {})).lastFormat || 'word';
    exportDialog(S.project.id, fmt);
  };
  $('#btnExport').onclick = () => openExport();
  $('#btnExportMenu').onclick = async (e) => {
    const anchor = e.currentTarget;
    const { EXPORT_FORMATS } = await import('./export.js');
    dropdown(anchor, [...EXPORT_FORMATS.map(f => ({
      html: `<span class="fmt-ic" style="background:${f.color}">${f.icon}</span><span class="fmt-txt">${esc(f.label)}<small>${esc(f.desc)}</small></span>`,
      fn: () => openExport(f.id),
    })), '-', {
      html: `<span class="fmt-ic" style="background:#0f766e">T</span><span class="fmt-txt">ผลทดสอบ (Word / CSV / Excel)<small>ตารางผลแยกตามชนิดการทดสอบ พร้อมเกณฑ์</small></span>`,
      fn: () => openExport('tests'),
    }, {
      html: `<span class="fmt-ic" style="background:#2e368e">✎</span><span class="fmt-txt">แบบฟอร์มจดข้อมูลหน้างาน (พิมพ์ / PDF)<small>Rebound · UPV · Hardness · ระดับ · Total Station · Contour</small></span>`,
      fn: async () => { const { fieldFormsDialog } = await import('./fieldforms.js'); fieldFormsDialog({ project: P(), floors: S.floors, tests: S.tests }, S.floorId); },
    }, {
      html: `<span class="fmt-ic" style="background:#7c3aed">▦</span><span class="fmt-txt">ภาพ Dashboard (.png)<small>ภาพรวมโครงการ 1 หน้า สำหรับนำเสนอ</small></span>`,
      fn: () => openExport('dashboard'),
    }]);
  };
  sync.renderStatus();
  if ($('#btnAuth')) $('#btnAuth').onclick = () => {
    const rerender = async () => { renderShell(); await selectFloor(S.floorId); };
    if (canEdit()) { sync.logout(); S.selectedId = S.selectedId; S.tool = 'select'; rerender(); }
    else editLogin(rerender);
  };
  $('#btnMore').onclick = (e) => dropdown(e.currentTarget, [
    ...(canEdit() ? [
      { label: '✎ แก้ไขข้อมูลโครงการ', fn: () => projectDialog(P(), () => { renderTitle(); refreshAll(); }) },
      { label: '#  เรียงเลขลำดับใหม่ทั้งโครงการ (1…n)', fn: renumber },
      '-'] : []),
    { label: `👤 ชื่อผู้บันทึก: ${localStorage.getItem('dm_user') || '(ยังไม่ได้ตั้ง)'}`, fn: async () => { const n = await promptBox('ชื่อผู้บันทึก', localStorage.getItem('dm_user') || '', { label: 'ใช้แสดงในหน้าภาพรวมว่าใครบันทึกจุดไหน' }); if (n) { localStorage.setItem('dm_user', n); toast('บันทึกชื่อแล้ว', 'ok'); } } },
    { label: '⤓ ส่งออกแพ็กข้อมูล / สำรอง (.zip)', fn: async () => { const { exportPack } = await import('./export.js'); exportPack(P().id); } },
    { label: '📐 เตรียมข้อมูลกล้องไว้ใช้หน้างาน (ใช้ได้แม้ไม่มีสัญญาณ)', fn: async () => { toast('กำลังดึงโปรแกรมและข้อมูลกล้อง…'); try { const m = await import('./tscm.js'); await m.prepare(P()); } catch (e) { toast('เตรียมไม่สำเร็จ: ' + e.message, 'error', 5000); } } },
    '-',
    { html: `<span class="wm-ver">ℹ Inspect Recorder ${esc(verText())}</span>`, fn: () => false },
  ]);
  $('#btnWin').onclick = (e) => windowMenu(e.currentTarget);
  $('#lfilter').oninput = (e) => { S.filter = e.target.value; renderList(); };
  if ($('#lRenum')) $('#lRenum').onclick = closeNumberGaps;
  $$('#lScope [data-scope]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('dm_list_scope', b.dataset.scope); } catch { /* */ }
    $$('#lScope button').forEach(x => x.classList.toggle('on', x === b)); renderList();
  });
  $('#lsort').onchange = (e) => { try { localStorage.setItem(isTest() ? 'dm_list_sort_t' : 'dm_list_sort', e.target.value); } catch { /* */ } renderList(); };
  $('#lToggle').onclick = toggleLeft;
  renderTitle();
  renderTools();
  setupCanvas();
  document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
}

async function setMode(m) {
  if (S.reshape) S.reshape = null;
  if (S.mode === m) return;
  S.mode = m; S.selectedId = null; S.draft = null; S.tool = 'select'; S.filter = '';
  try { localStorage.setItem('dm_mode_' + S.project.id, m); } catch { /* */ }
  cancelPending();
  renderShell();
  await selectFloor(S.floorId);
  if (m === 'overview') renderDash();
}

async function renderDash() {
  const box = $('#dash');
  if (!box || S.mode !== 'overview') return;
  const org = await db.getMeta('orgName', 'บริษัท เพอร์ฟอร์มแมกซ์ บิวดิ้ง เซอร์วิซ จำกัด');
  renderDashboard(box, {
    project: P(), floors: S.floors, defects: S.defects, tests: S.tests, editable: canEdit(), org,
    onRefs: () => refsDialog(),
    onOpen3d: () => openBuilding3d({ project: P(), floors: S.floors, defects: S.defects, tests: S.tests, editable: canEdit(),
      onGoto: async (mode, floorId, itemId) => { await setMode(mode); if (floorId && floorId !== S.floorId) await selectFloor(floorId); if (itemId) { select(itemId); const d = selected(); if (d) centerOn(d); } },
      saveView: async (v) => { P().view3d = v; if (canEdit()) await touch(P()); } }),
    onGoto: async (mode, floorId, itemId) => {
      await setMode(mode);
      if (floorId && floorId !== S.floorId) await selectFloor(floorId);
      if (itemId) { select(itemId); const d = selected(); if (d) centerOn(d); }
    },
  });
}

async function whoAmI() {
  let n = localStorage.getItem('dm_user');
  if (!n) {
    n = await promptBox('ชื่อผู้บันทึก', '', { label: 'ชื่อนี้จะแสดงในหน้าภาพรวมว่าใครบันทึกจุดไหน (ถามครั้งเดียว เปลี่ยนได้ที่เมนู ⋯)' }) || 'ไม่ระบุ';
    try { localStorage.setItem('dm_user', n); } catch { /* */ }
  }
  return n;
}

function toggleLeft() {
  const l = $('#left');
  if (winState().list === 'off') { setWin({ list: 'on' }); l.classList.remove('collapsed'); try { localStorage.setItem('dm_left_collapsed', '0'); } catch { /* */ } return; }
  const c = l.classList.toggle('collapsed');
  try { localStorage.setItem('dm_left_collapsed', c ? '1' : '0'); } catch { /* */ }
}

// ---- "หน้าต่าง" menu: which bars are on screen. Kept per device.
const WIN_DEF = { list: 'on', right: 'on', bar: true, floors: true, hint: true };
function winState() { try { return { ...WIN_DEF, ...JSON.parse(localStorage.getItem('dm_win') || '{}') }; } catch { return { ...WIN_DEF }; } }
const rightMini = () => localStorage.getItem('dm_right_mini') === '1';
function winClasses(W = winState()) {
  return [W.list === 'off' && 'win-nolist', W.right === 'off' && 'win-noright', !W.bar && 'win-nobar', !W.floors && 'win-nofloors', !W.hint && 'win-nohint', rightMini() && 'win-rmini'].filter(Boolean).join(' ');
}
function applyWin() {
  const ws = $('.ws'); if (!ws) return;
  ['win-nolist', 'win-noright', 'win-nobar', 'win-nofloors', 'win-nohint', 'win-rmini'].forEach(c => ws.classList.remove(c));
  winClasses().split(' ').filter(Boolean).forEach(c => ws.classList.add(c));
}
function setWin(patch) { try { localStorage.setItem('dm_win', JSON.stringify({ ...winState(), ...patch })); } catch { /* */ } applyWin(); }
function setRightMini(v) { try { localStorage.setItem('dm_right_mini', v ? '1' : '0'); } catch { /* */ } applyWin(); }
function windowMenu(anchor) {
  const W = winState(), L = $('#left');
  const leftShown = W.list !== 'off' && !L?.classList.contains('collapsed');
  const it = (on, label, key, fn) => ({ html: `<span class="wm-box ${on ? 'on' : ''}">${on ? '✓' : ''}</span><span class="wm-txt">${label}</span>${key ? `<kbd class="wm-key">${key}</kbd>` : ''}`, fn });
  const preset = (w, leftCollapsed, rmini) => () => {
    try { localStorage.setItem('dm_win', JSON.stringify({ ...WIN_DEF, ...w })); localStorage.setItem('dm_left_collapsed', leftCollapsed ? '1' : '0'); } catch { /* */ }
    L?.classList.toggle('collapsed', leftCollapsed); setRightMini(rmini);
  };
  dropdown(anchor, [
    { html: '<span class="wm-head">แถบที่แสดงบนหน้าจอ</span>', fn: () => false },
    it(leftShown, 'รายการ<small>แผงซ้าย ย่อได้ด้วยปุ่ม ◀ ที่ขอบแผง</small>', '[', () => { if (leftShown) setWin({ list: 'off' }); else { setWin({ list: 'on' }); L?.classList.remove('collapsed'); try { localStorage.setItem('dm_left_collapsed', '0'); } catch { /* */ } } }),
    it(W.right !== 'off' && !rightMini(), 'รายละเอียดรายการ<small>แผงขวา เปิดเองเมื่อเลือกรายการ ย่อได้ด้วยปุ่ม ▶</small>', ']', () => { if (W.right !== 'off' && !rightMini()) setWin({ right: 'off' }); else { setRightMini(false); setWin({ right: 'on' }); } }),
    it(W.floors, 'แถบชั้น / แปลน<small>สลับชั้น และนำเข้าแปลน</small>', '', () => setWin({ floors: !W.floors })),
    it(W.bar, 'แถบเครื่องมือด้านล่าง<small>เลือก ปักจุด พื้นที่ สเกล ตัวเลือกการปัก</small>', '', () => setWin({ bar: !W.bar })),
    it(W.hint, 'คำแนะนำขั้นตอน<small>บอกว่าต้องคลิกอะไรต่อ และเลขถัดไป</small>', '', () => setWin({ hint: !W.hint })),
    '-',
    { html: '<span class="wm-head">ชุดหน้าจอสำเร็จรูป</span>', fn: () => false },
    { label: '▣ ครบทุกแถบ', fn: preset({}, false, false) },
    { label: '◱ เน้นแปลน — ย่อแผงซ้ายและขวา', fn: preset({ hint: false }, true, true) },
    { label: '☰ ตรวจทาน — เปิดรายการและรายละเอียด ซ่อนแถบเครื่องมือ', fn: preset({ bar: false, hint: false }, false, false) },
  ]);
}

function renderTitle() {
  const p = P();
  $('#pname').textContent = p.name;
  const nm = p.numbering === 'auto' ? 'รันเลขอัตโนมัติ' : 'กำหนดเลขเอง';
  $('#psub').textContent = [p.code, p.client, p.location, nm].filter(Boolean).join(' • ');
  S.root.firstElementChild.style.setProperty('--accent', p.accent);
}

function refreshAll() { renderTabs(); renderList(); renderPins(); renderRight(); if (S.mode === 'overview') renderDash(); }

// "รันเลขใหม่": close the gaps left by deleted pins (defects: number; tests: each test's code), order kept.
// Never automatic — a deleted pin's number may be reused on purpose for a replacement pin.
async function closeNumberGaps() {
  if (!canEdit()) return;
  const test = isTest();
  const items = test ? S.tests : S.defects;
  const values = test ? items.flatMap(st => Object.values(st.codes || {}).concat(Object.keys(st.codes || {}).length ? [] : [st.code])) : items.map(d => d.no);
  const map = compactNumbers(values);
  const dups = dupNumbers(values);
  const dupTxt = dups.size ? `\n\nมีเลขซ้ำ ${dups.size} เลข (${[...dups].slice(0, 6).join(', ')}${dups.size > 6 ? ' …' : ''}) — คงไว้ตามเดิม แก้เองได้ที่ช่องเลขของจุดนั้น` : '';
  if (!map.size) { toast(`เลข${test ? 'รหัส' : 'ลำดับ'}เรียงต่อกันอยู่แล้ว ไม่มีช่องว่าง${dups.size ? ` • มีเลขซ้ำ ${dups.size} เลข` : ''}`, dups.size ? 'error' : 'ok', 4000); return; }
  const pairs = [...map].sort((a, b) => naturalCmp(a[0], b[0]));
  const ex = pairs.slice(0, 10).map(([a, b]) => `${a} → ${b}`).join(', ') + (pairs.length > 10 ? ` และอีก ${pairs.length - 10}` : '');
  if (!(await confirmBox(`รันเลขใหม่ทั้งโครงการ (${test ? 'จุดทดสอบ' : 'ความเสียหาย'}) โดยคงลำดับเดิม — เลขจะเปลี่ยน ${pairs.length} เลข\n${ex}${dupTxt}`))) return;
  let n = 0;
  for (const it of items) {
    let changed = false;
    if (test) {
      for (const [k, c] of Object.entries(it.codes || {})) { const nv = map.get(String(c).trim()); if (nv) { it.codes[k] = nv; changed = true; } }
      const ids = Object.keys(it.tests || {});
      const nc = ids.length ? it.codes[ids[0]] : map.get(String(it.code).trim());
      if (nc && nc !== it.code) { it.code = nc; changed = true; }
    } else {
      const nv = map.get(String(it.no).trim()); if (nv) { it.no = nv; changed = true; }
    }
    if (changed) { it.updatedAt = Date.now(); await db.put('defects', it); n++; }
  }
  await touch(P());
  refreshAll();
  toast(`รันเลขใหม่แล้ว ${n} จุด`, 'ok');
}

async function renumber() {
  if (P().numbering === 'manual' && !(await confirmBox('เรียงเลขใหม่เป็น 1…n ตามลำดับชั้นและเลขเดิม? เลขที่กำหนดเองไว้จะถูกแทนที่'))) return;
  await renumberAll(P(), S.floors, S.defects);
  await touch(P());
  refreshAll();
  toast('เรียงเลขลำดับใหม่แล้ว', 'ok');
}

// ===================================================================== floors
function renderTabs() {
  const box = $('#ftabs');
  box.innerHTML = '';
  if (!S.floors.length) { box.appendChild(h('<span class="muted" style="font-size:13px;padding-left:4px">ยังไม่มีแปลน — กด “นำเข้าแปลนชั้น” เพื่อเริ่ม</span>')); return; }
  const i = Math.max(0, S.floors.findIndex(f => f.id === S.floorId));
  const f = S.floors[i];
  const n = curItems().filter(d => d.floorId === f.id).length;
  const el = h(`<div class="fnav">
    <button class="icon-btn fprev" title="ชั้นก่อนหน้า (Page Up)" ${i === 0 ? 'disabled' : ''}>◀</button>
    <button class="fpick" title="เลือกชั้น / แปลน"><span class="fname">${esc(f.name)}</span><span class="cnt">${n} จุด</span><span class="fpos">${i + 1}/${S.floors.length}</span><span class="caret">▾</span></button>
    <button class="icon-btn fnext" title="ชั้นถัดไป (Page Down)" ${i === S.floors.length - 1 ? 'disabled' : ''}>▶</button>
    ${canEdit() ? '<button class="btn sm ghost fmenu" title="จัดการชั้นนี้">⋮ จัดการชั้น</button>' : ''}
  </div>`);
  $('.fprev', el).onclick = () => stepFloor(-1);
  $('.fnext', el).onclick = () => stepFloor(1);
  $('.fpick', el).onclick = (e) => floorPicker(e.currentTarget);
  $('.fpick', el).ondblclick = () => { if (canEdit()) renameFloor(f); };
  if ($('.fmenu', el)) $('.fmenu', el).onclick = (e) => dropdown(e.currentTarget, [
    { label: '✎ เปลี่ยนชื่อชั้น', fn: () => renameFloor(f) },
    { label: '↔ ตั้งสเกลแปลน', fn: () => setTool('scale') },
    { label: '🖼 เปลี่ยนรูปแปลน (คงตำแหน่งเดิม)', fn: () => replaceFloorImage(f) },
    { label: '⧉ ทำสำเนาชั้น (ใช้แปลนเดียวกัน เช่น ชั้นทั่วไป)', fn: () => duplicateFloor(f) },
    { label: '⬆ ชั้นด้านบน / จัดตำแหน่งแปลนให้ตรงกัน', fn: () => alignDialog(f) },
    { label: '⌖ จุดอ้างอิงร่วม (ภาพอาคาร 3 มิติ)', fn: () => refsDialog(f.id) },
    { label: '〰 ระดับพื้น (Contour) — ปักหมุดพื้นที่สำรวจระดับใหม่', fn: async () => { if (S.floorId !== f.id) await selectFloor(f.id); startContourPin(); } },
    ...(i > 0 ? [{ label: '↑ ย้ายลำดับขึ้น', fn: () => moveFloor(f, -1) }] : []),
    ...(i < S.floors.length - 1 ? [{ label: '↓ ย้ายลำดับลง', fn: () => moveFloor(f, 1) }] : []),
    '-',
    { label: '🗑 ลบชั้นนี้', danger: true, fn: () => deleteFloor(f) },
  ]);
  box.appendChild(el);
}

function stepFloor(dir) {
  const i = S.floors.findIndex(f => f.id === S.floorId) + dir;
  if (i >= 0 && i < S.floors.length) selectFloor(S.floors[i].id);
}

function floorPicker(anchor) {
  $$('.dropdown').forEach(d => d.remove());
  const dd = h(`<div class="dropdown fpicker">
    ${S.floors.length > 6 ? '<input class="inp" type="text" placeholder="ค้นหาชั้น…" style="margin-bottom:6px">' : ''}
    <div class="flist"></div></div>`);
  const list = $('.flist', dd);
  const draw = (q = '') => {
    list.innerHTML = '';
    S.floors.forEach((f, i) => {
      if (q && !f.name.toLowerCase().includes(q.toLowerCase())) return;
      const n = curItems().filter(d => d.floorId === f.id).length;
      const b = h(`<button class="${f.id === S.floorId ? 'on' : ''}"><span class="fi">${i + 1}</span><span class="fn">${esc(f.name)}${refsReady(P()) && !f.notPlan ? (floorPinned(f) ? ' <span class="pin-ok" title="ตรึงจุดอ้างอิงร่วมแล้ว">✓</span>' : '') : ''}</span><span class="cnt">${n}</span></button>`);
      b.onclick = () => { dd.remove(); if (f.id !== S.floorId) selectFloor(f.id); };
      list.appendChild(b);
    });
    if (!list.children.length) list.appendChild(h('<div class="muted" style="padding:8px;font-size:13px">ไม่พบชั้นที่ค้นหา</div>'));
  };
  draw();
  document.body.appendChild(dd);
  const r = anchor.getBoundingClientRect();
  dd.style.left = Math.max(8, Math.min(window.innerWidth - dd.offsetWidth - 8, r.left)) + 'px';
  dd.style.top = (r.bottom + 4) + 'px';
  const inp = $('input', dd);
  if (inp) { inp.oninput = () => draw(inp.value); inp.onkeydown = (e) => { if (e.key === 'Enter') $('.flist button', dd)?.click(); if (e.key === 'Escape') dd.remove(); }; setTimeout(() => inp.focus(), 20); }
  $('.flist button.on', dd)?.scrollIntoView({ block: 'nearest' });
  setTimeout(() => {
    const off = (e) => { if (!dd.contains(e.target)) { dd.remove(); document.removeEventListener('mousedown', off); } };
    document.addEventListener('mousedown', off);
  });
}

async function selectFloor(id, first = false) {
  if (S.reshape) S.reshape = null;
  S.floorId = id;
  S.draft = null; S.relocate = null;
  const f = curFloor();
  if (S.selectedId && selected()?.floorId !== id) S.selectedId = null;
  S.img = null;
  if (f) {
    S.imgUrl = await blobUrl(f.blobId);
    S.img = { w: f.w, h: f.h };
  }
  renderTabs();
  renderList();
  renderCanvasBase();
  fitView();
  renderRight();
  if (first && !S.floors.length) setTool('select');
}

async function renameFloor(f) {
  const n = await promptBox('เปลี่ยนชื่อชั้น / แปลน', f.name, { label: 'ชื่อ' });
  if (!n) return;
  f.name = n; await db.put('floors', f); await touch(P()); renderTabs();
}

async function moveFloor(f, dir) {
  const i = S.floors.indexOf(f), j = i + dir;
  if (j < 0 || j >= S.floors.length) return;
  [S.floors[i], S.floors[j]] = [S.floors[j], S.floors[i]];
  P().floorOrder = S.floors.map(x => x.id);
  await touch(P()); renderTabs();
}

async function deleteFloor(f) {
  const n = S.defects.filter(d => d.floorId === f.id).length, nt = S.tests.filter(d => d.floorId === f.id).length;
  if (!(await confirmBox(`ลบ “${f.name}” ${n ? `พร้อมจุดความเสียหาย ${n} จุด` : ''}${nt ? ` และจุดทดสอบ ${nt} จุด` : ''}? การลบไม่สามารถย้อนกลับได้`, { ok: 'ลบชั้น', danger: true }))) return;
  for (const d of [...S.defects, ...S.tests].filter(d => d.floorId === f.id)) {
    for (const ph of d.photoIds || []) { forgetUrl(ph); await db.delBlob(ph); }
    await db.del('defects', d.id);
  }
  S.defects = S.defects.filter(d => d.floorId !== f.id);
  S.tests = S.tests.filter(d => d.floorId !== f.id);
  await delDisplayIfUnused(f); await delSourceIfUnused(f); await db.del('floors', f.id);
  S.floors = S.floors.filter(x => x.id !== f.id);
  P().floorOrder = S.floors.map(x => x.id);
  await touch(P());
  await selectFloor(S.floors[0]?.id || null);
}

// Plan files can be shared: one PDF by several pages, and duplicated floors share the same picture.
// A file is removed only when no other floor still uses it.
const blobInUse = (id, exceptFloorId) => S.floors.some(x => x.id !== exceptFloorId && (x.blobId === id || x.srcBlobId === id));
async function delSourceIfUnused(f) {
  if (f.srcBlobId && !blobInUse(f.srcBlobId, f.id)) await db.delBlob(f.srcBlobId);
}
async function delDisplayIfUnused(f) {
  if (f.blobId && !blobInUse(f.blobId, f.id)) { forgetUrl(f.blobId); await db.delBlob(f.blobId); }
}

async function duplicateFloor(f) {
  const name = await promptBox('ทำสำเนาชั้น (ใช้แปลนเดียวกัน)', `${f.name} (สำเนา)`, { label: 'ชื่อชั้นใหม่ เช่น ชั้น 5' });
  if (!name) return;
  const nf = { ...f, id: uid(), name, createdAt: Date.now() }; // same picture/PDF and scale, no points copied
  delete nf.upId; delete nf.upAlign; delete nf.sameLevel; // a new level has its own floor above (same sheet → same reference points)
  await db.put('floors', nf);
  const i = S.floors.indexOf(f);
  S.floors.splice(i + 1, 0, nf);
  P().floorOrder = S.floors.map(x => x.id);
  await touch(P());
  await selectFloor(nf.id);
  toast(`สร้าง “${name}” แล้ว — ใช้แปลนเดียวกับ “${f.name}” (ไม่เปลืองพื้นที่เพิ่ม)`, 'ok', 3500);
}

// ---------------------------------------------------------------- floor above + plan alignment
// small pan/zoom plan viewer used to pick reference points
function miniPlan(host, url, floor, onPick) {
  host.innerHTML = `<div class="al-view"><div class="al-stage" style="width:${floor.w}px;height:${floor.h}px"><img src="${url}" draggable="false" alt="">
    <svg viewBox="0 0 ${floor.w} ${floor.h}" width="${floor.w}" height="${floor.h}"></svg></div>
    <div class="al-zoom"><button type="button" data-z="in" title="ซูมเข้า">＋</button><button type="button" data-z="out" title="ซูมออก">－</button><button type="button" data-z="fit" title="พอดีกรอบ">⤢</button></div></div>`;
  const view = $('.al-view', host), stage = $('.al-stage', host), svg = $('svg', host);
  const v = { s: 1, tx: 0, ty: 0 };
  let marks = [];
  const apply = () => { stage.style.transform = `translate(${v.tx}px,${v.ty}px) scale(${v.s})`; draw(); };
  const fit = () => { const W = view.clientWidth, H = view.clientHeight; v.s = Math.min(W / floor.w, H / floor.h) * 0.96; v.tx = (W - floor.w * v.s) / 2; v.ty = (H - floor.h * v.s) / 2; apply(); };
  const zoomAt = (f, cx, cy) => { const ns = Math.max(0.02, Math.min(8, v.s * f)); v.tx = cx - (cx - v.tx) * ns / v.s; v.ty = cy - (cy - v.ty) * ns / v.s; v.s = ns; apply(); };
  const draw = () => {
    const k = 1 / v.s;
    svg.innerHTML = marks.map(m => { const [x, y] = m.pt, r = 11 * k;
      if (m.dot) return `<circle cx="${x}" cy="${y}" r="${3.4 * k}" fill="${m.color}" stroke="#fff" stroke-width="${1.2 * k}"><title>${esc(m.label || '')}</title></circle>`;
      return `<g><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="${5 * k}"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${m.color}" stroke-width="${2.5 * k}"/>
        <path d="M${x - 18 * k} ${y}H${x - 4 * k}M${x + 4 * k} ${y}H${x + 18 * k}M${x} ${y - 18 * k}V${y - 4 * k}M${x} ${y + 4 * k}V${y + 18 * k}" stroke="${m.color}" stroke-width="${2 * k}"/>
        <text x="${x + 14 * k}" y="${y - 14 * k}" font-size="${14 * k}" font-weight="700" fill="${m.color}" stroke="#fff" stroke-width="${3 * k}" paint-order="stroke" font-family="Sarabun, sans-serif">${esc(m.label)}</text></g>`; }).join('');
  };
  $$('[data-z]', host).forEach(b => b.onclick = (e) => { e.stopPropagation(); const W = view.clientWidth / 2, H = view.clientHeight / 2; b.dataset.z === 'fit' ? fit() : zoomAt(b.dataset.z === 'in' ? 1.5 : 1 / 1.5, W, H); });
  view.addEventListener('wheel', (e) => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const ptrs = new Map(); let moved = false, last = null, pinch = null;
  view.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.al-zoom')) return;
    view.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) { moved = false; last = [e.clientX, e.clientY]; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; moved = true; }
  });
  view.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    const r = view.getBoundingClientRect();
    if (ptrs.size === 2 && pinch) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt(d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch.d = d; return;
    }
    const dx = e.clientX - last[0], dy = e.clientY - last[1];
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true; v.tx += dx; v.ty += dy; last = [e.clientX, e.clientY]; apply();
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (!ptrs.size && !moved) {
      const r = view.getBoundingClientRect();
      const x = (e.clientX - r.left - v.tx) / v.s, y = (e.clientY - r.top - v.ty) / v.s;
      if (x >= 0 && y >= 0 && x <= floor.w && y <= floor.h) onPick([x, y]);
    }
    if (ptrs.size === 1) { last = [...ptrs.values()][0]; }
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  requestAnimationFrame(fit);
  return { setMarks: (m) => { marks = m; draw(); }, fit };
}

async function alignDialog(f) {
  const natural = (() => { const i = S.floors.indexOf(f); return S.floors[i + 1] || null; })();
  let upId = upperFloor(S.floors, f)?.id || '';
  const al = f.upAlign && f.upAlign.pairs?.length === 2 ? f.upAlign : null;
  let pairs = al && al.floorId === upId ? JSON.parse(JSON.stringify(al.pairs)) : [[null, null], [null, null]];
  let active = 0; // 0,1 = reference point being placed, 2 = test
  let testPt = null;
  const others = S.floors.filter(x => x.id !== f.id);
  const body = h(`<div>
    <p class="hint" style="margin:0 0 10px">ตำแหน่ง “เหนือศีรษะ” ที่ปักในชั้นนี้ คือท้องพื้น/ท้องคานของชั้นด้านบน ถ้าตั้งค่าโครงการให้แสดงเป็นของชั้นโครงสร้าง โปรแกรมจะย้ายจุดไปแสดงบนแปลนชั้นด้านบน
      จึงต้องรู้ว่าตำแหน่งบนสองแปลนตรงกันอย่างไร</p>
    <div class="row" style="align-items:flex-end;flex-wrap:wrap;gap:10px">
      <label class="fld" style="min-width:220px"><span>ชั้นด้านบนของ “${esc(f.name)}”</span><select class="inp" id="alUp">
        ${others.length ? others.map(x => `<option value="${x.id}" ${x.id === upId ? 'selected' : ''}>${esc(x.name)}${x === natural ? ' (ชั้นถัดไปในรายการ)' : ''}</option>`).join('') : '<option value="">— ยังไม่มีชั้นอื่น —</option>'}</select></label>
      <div class="fld"><span>จุดอ้างอิง (เลือกจุดเดียวกันบนทั้งสองแปลน เช่น จุดตัดกริดมุมอาคาร ให้อยู่ห่างกัน)</span>
        <div class="seg" id="alStep"><button data-s="0">จุดที่ 1</button><button data-s="1">จุดที่ 2</button><button data-s="2">ทดสอบ</button></div></div>
      <button class="btn sm ghost" id="alClear" type="button">ล้างจุดอ้างอิง</button>
    </div>
    <div class="al-grid"><div><div class="al-cap">แปลน${esc(f.name.replace(/^แปลน\s*/, ''))} (ชั้นที่พบ)</div><div id="alL"></div></div>
      <div><div class="al-cap" id="alUpCap"></div><div id="alR"></div></div></div>
    <p class="hint" id="alMsg" style="margin:8px 0 0"></p>
  </div>`);
  const m = modal({ title: 'ชั้นด้านบน / จัดตำแหน่งแปลนให้ตรงกัน', body, wide: true, actions: [
    { label: 'ยกเลิก', value: null },
    { label: 'บันทึก', kind: 'primary', onClick: async () => {
      const done = pairs.every(p => p[0] && p[1]);
      const any = pairs.some(p => p[0] || p[1]);
      if (any && !done) { toast('จุดอ้างอิงยังไม่ครบ 2 คู่ — เลือกให้ครบ หรือกด “ล้างจุดอ้างอิง”', 'error'); return false; }
      if (done && !similarity(pairs)) { toast('จุดอ้างอิงทั้งสองอยู่ตำแหน่งเดียวกัน — เลือกจุดที่ห่างกัน', 'error'); return false; }
      if (upId && upId !== natural?.id) f.upId = upId; else delete f.upId;
      if (done && upId) f.upAlign = { floorId: upId, pairs }; else delete f.upAlign;
      await db.put('floors', f); await touch(P());
      toast(done ? 'บันทึกชั้นด้านบนและจุดอ้างอิงแล้ว' : 'บันทึกชั้นด้านบนแล้ว (ไม่มีจุดอ้างอิง — ถือว่าสองแปลนใช้กรอบแบบเดียวกัน)', 'ok', 3500);
      renderRight(true);
    } },
  ] });
  let L = null, R = null;
  const COLORS = ['#e11d48', '#2563eb'];
  const mapPt = (pt) => { const T = similarity(pairs); return T ? [T.a * pt[0] - T.b * pt[1] + T.tx, T.b * pt[0] + T.a * pt[1] + T.ty] : null; };
  const refresh = () => {
    $$('#alStep [data-s]', body).forEach(b => { b.classList.toggle('on', +b.dataset.s === active); b.disabled = b.dataset.s === '2' && !pairs.every(p => p[0] && p[1]); });
    const mk = (side) => pairs.flatMap((p, i) => p[side] ? [{ pt: p[side], label: String(i + 1), color: COLORS[i] }] : []);
    const lm = mk(0), rm = mk(1);
    if (active === 2 && testPt) { lm.push({ pt: testPt, label: 'ทดสอบ', color: '#0f766e' }); const q = mapPt(testPt); if (q) rm.push({ pt: q, label: 'ทดสอบ', color: '#0f766e' }); }
    L?.setMarks(lm); R?.setMarks(rm);
    const T = pairs.every(p => p[0] && p[1]) ? similarity(pairs) : null;
    $('#alMsg', body).innerHTML = active === 2 ? 'คลิกตำแหน่งใดก็ได้บนแปลนซ้าย แล้วดูว่าจุด “ทดสอบ” บนแปลนขวาตรงตำแหน่งเดียวกันหรือไม่'
      : T ? `จับคู่ครบแล้ว — มาตราส่วนชั้นบน/ชั้นนี้ ${T.scale.toFixed(3)} เท่า, หมุน ${T.rot.toFixed(1)}° • กด “ทดสอบ” เพื่อตรวจ หรือ “บันทึก”`
      : `คลิกจุดที่ ${active + 1} บนแปลน${pairs[active][0] ? 'ขวา (ชั้นด้านบน)' : 'ซ้าย (ชั้นนี้)'} • เลื่อนแปลนด้วยการลาก ซูมด้วยล้อเมาส์/สองนิ้ว • ถ้าไม่ใส่จุดอ้างอิง โปรแกรมถือว่าสองแปลนใช้กรอบแบบเดียวกัน`;
  };
  const pick = (side) => (pt) => {
    if (!canEdit()) return;
    if (active === 2) { if (side === 0) { testPt = pt; refresh(); } return; }
    pairs[active][side] = pt;
    if (pairs[active][0] && pairs[active][1] && active === 0 && !(pairs[1][0] && pairs[1][1])) active = 1;
    refresh();
  };
  const loadUp = async () => {
    const uf = S.floors.find(x => x.id === upId);
    $('#alUpCap', body).textContent = uf ? `${uf.name} (ชั้นด้านบน)` : '';
    if (uf) R = miniPlan($('#alR', body), await blobUrl(uf.blobId), uf, pick(1)); else { $('#alR', body).innerHTML = '<p class="muted">ยังไม่มีชั้นด้านบน</p>'; R = null; }
    refresh();
  };
  L = miniPlan($('#alL', body), await blobUrl(f.blobId), f, pick(0));
  $('#alUp', body).onchange = (e) => { upId = e.target.value; pairs = (al && al.floorId === upId) ? JSON.parse(JSON.stringify(al.pairs)) : [[null, null], [null, null]]; active = 0; testPt = null; loadUp(); };
  $$('#alStep [data-s]', body).forEach(b => b.onclick = () => { active = +b.dataset.s; refresh(); });
  $('#alClear', body).onclick = () => { pairs = [[null, null], [null, null]]; active = 0; testPt = null; refresh(); };
  await loadUp();
  return m;
}

// ---------------------------------------------------------------- shared reference points (3D building view)
// Two points that exist on every floor (e.g. grid intersections) put all plans into one building frame.
async function refsDialog(focusId = null) {
  if (!S.floors.length) { toast('ยังไม่มีแปลน', 'error'); return; }
  const r0 = refsOf(P());
  const st = { names: [...r0.names], dist: r0.dist || '', storyH: r0.storyH };
  // working copies per floor
  const W = new Map(S.floors.map(f => [f.id, { pts: f.ref?.pts?.length === 2 ? JSON.parse(JSON.stringify(f.ref.pts)) : [null, null], sameLevel: !!f.sameLevel, notPlan: !!f.notPlan }]));
  let cur = (S.floors.find(f => f.id === (focusId || S.floorId)) || S.floors[0]).id;
  let active = 0;
  const editable = canEdit();
  const COLORS = ['#e11d48', '#2563eb'];
  const nm = (i) => st.names[i].trim() || `R${i + 1}`;
  const body = h(`<div class="refs-dlg">
    <p class="hint" style="margin:0 0 8px">เลือกจุด 2 จุดที่อยู่ตรงกันทุกชั้น เช่น จุดตัดกริดที่มุมอาคาร 2 มุม (ให้อยู่ห่างกันมากที่สุด) แล้วคลิกตรึงจุดนั้นบนแปลนทุกแผ่น
      โปรแกรมใช้จุดนี้วางแปลนทุกชั้นซ้อนกันในภาพอาคาร 3 มิติ และใช้เทียบตำแหน่งเหนือศีรษะระหว่างชั้นด้วย</p>
    <div class="row" style="flex-wrap:wrap;gap:10px;align-items:flex-end">
      <label class="fld" style="width:130px"><span>ชื่อจุดที่ 1</span><input class="inp" id="rfN0" placeholder="เช่น A-1" value="${esc(st.names[0])}"></label>
      <label class="fld" style="width:130px"><span>ชื่อจุดที่ 2</span><input class="inp" id="rfN1" placeholder="เช่น F-8" value="${esc(st.names[1])}"></label>
      <label class="fld" style="width:170px"><span>ระยะจริงระหว่าง 2 จุด (ม.)</span><input class="inp" id="rfD" type="number" min="0" step="0.01" inputmode="decimal" value="${st.dist}"></label>
      <label class="fld" style="width:150px"><span>ความสูงชั้น (ม.) ทุกชั้น</span><input class="inp" id="rfH" type="number" min="0.5" step="0.1" inputmode="decimal" value="${st.storyH}"></label>
    </div>
    <div class="refs-grid">
      <div class="refs-list"></div>
      <div class="refs-plan">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px">
          <b id="rfCap"></b><span class="seg" id="rfStep"><button type="button" data-s="0"></button><button type="button" data-s="1"></button></span>
          <button class="btn sm ghost" id="rfClear" type="button">ล้างจุดชั้นนี้</button>
          <select class="inp" id="rfCopy" style="width:auto;padding:3px 8px"></select>
        </div>
        <label class="ck" style="margin:0 0 4px"><input type="checkbox" id="rfSame"><span>เป็นแปลนแยกโซนของชั้นก่อนหน้า (วางที่ระดับเดียวกัน)</span></label>
        <label class="ck" style="margin:0 0 6px"><input type="checkbox" id="rfNot"><span>ไม่ใช่แปลนพื้น (รูปด้าน / รูปตัด / แบบขยาย) — ไม่นำไปซ้อนในภาพ 3 มิติ</span></label>
        <div id="rfPlan"></div>
        <p class="hint" id="rfMsg" style="margin:6px 0 0"></p>
      </div>
    </div>
  </div>`);
  const pinnedW = (id) => { const w = W.get(id); return !w.notPlan && w.pts.every(Boolean); };
  const drawList = () => {
    const list = $('.refs-list', body); list.innerHTML = '';
    const n = S.floors.filter(f => !W.get(f.id).notPlan).length, k = S.floors.filter(f => pinnedW(f.id)).length;
    list.appendChild(h(`<div class="refs-sum">ตรึงแล้ว <b>${k}</b> / ${n} แปลน</div>`));
    S.floors.forEach((f, i) => {
      const w = W.get(f.id);
      const b = h(`<button type="button" class="${f.id === cur ? 'on' : ''}"><span class="st ${w.notPlan ? 'np' : pinnedW(f.id) ? 'ok' : ''}">${w.notPlan ? '–' : pinnedW(f.id) ? '✓' : '○'}</span><span class="fn">${w.sameLevel && !w.notPlan ? '↳ ' : ''}${esc(f.name)}</span></button>`);
      b.onclick = () => { cur = f.id; active = W.get(cur).pts[0] ? (W.get(cur).pts[1] ? 0 : 1) : 0; drawList(); loadPlan(); };
      list.appendChild(b);
      if (f.id === cur) requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest' }));
    });
  };
  let mp = null;
  const refresh = () => {
    const w = W.get(cur), f = S.floors.find(x => x.id === cur);
    $$('#rfStep [data-s]', body).forEach(b => { const i = +b.dataset.s; b.textContent = `${w.pts[i] ? '✓ ' : ''}${nm(i)}`; b.classList.toggle('on', i === active); b.disabled = w.notPlan; });
    $('#rfCap', body).textContent = f.name;
    $('#rfSame', body).checked = w.sameLevel; $('#rfNot', body).checked = w.notPlan;
    $('#rfSame', body).disabled = !editable || S.floors.indexOf(f) === 0 || w.notPlan;
    $('#rfNot', body).disabled = !editable;
    mp?.setMarks(w.pts.flatMap((p, i) => p ? [{ pt: p, label: nm(i), color: COLORS[i] }] : []));
    const twins = S.floors.filter(x => x.id !== cur && pinnedW(x.id));
    $('#rfCopy', body).innerHTML = `<option value="">คัดลอกจุดจากชั้น…</option>${twins.map(x => `<option value="${x.id}">${esc(x.name)}${x.blobId === f.blobId ? ' (แปลนเดียวกัน)' : ''}</option>`).join('')}`;
    $('#rfCopy', body).style.display = twins.length && editable && !w.notPlan ? '' : 'none';
    $('#rfMsg', body).innerHTML = w.notPlan ? 'แผ่นนี้ไม่นำไปซ้อนในภาพ 3 มิติ'
      : w.pts.every(Boolean) ? 'ตรึงครบแล้ว — คลิกปุ่มชื่อจุดแล้วคลิกบนแปลนเพื่อแก้ตำแหน่ง หรือเลือกชั้นถัดไปจากรายการด้านซ้าย'
      : `คลิกตำแหน่งจุด <b>${esc(nm(active))}</b> บนแปลน • เลื่อนแปลนด้วยการลาก ซูมด้วยล้อเมาส์/สองนิ้ว`;
  };
  const loadPlan = async () => {
    const f = S.floors.find(x => x.id === cur);
    mp = miniPlan($('#rfPlan', body), await blobUrl(f.blobId), f, (pt) => {
      const w = W.get(cur);
      if (!editable || w.notPlan) return;
      w.pts[active] = pt;
      if (active === 0 && !w.pts[1]) active = 1;
      else if (w.pts.every(Boolean)) {
        // jump to the next floor that is not pinned yet
        const nxt = S.floors.slice(S.floors.indexOf(f) + 1).find(x => !W.get(x.id).notPlan && !pinnedW(x.id));
        if (nxt) { setTimeout(() => { cur = nxt.id; active = 0; drawList(); loadPlan(); }, 450); }
      }
      drawList(); refresh();
    });
    refresh();
  };
  $('#rfN0', body).oninput = (e) => { st.names[0] = e.target.value; refresh(); };
  $('#rfN1', body).oninput = (e) => { st.names[1] = e.target.value; refresh(); };
  $$('#rfStep [data-s]', body).forEach(b => b.onclick = () => { active = +b.dataset.s; refresh(); });
  $('#rfClear', body).onclick = () => { if (!editable) return; W.get(cur).pts = [null, null]; active = 0; drawList(); refresh(); };
  $('#rfCopy', body).onchange = (e) => { const src = W.get(e.target.value); if (src) { W.get(cur).pts = JSON.parse(JSON.stringify(src.pts)); drawList(); refresh(); } };
  $('#rfSame', body).onchange = (e) => { W.get(cur).sameLevel = e.target.checked; drawList(); };
  $('#rfNot', body).onchange = (e) => { W.get(cur).notPlan = e.target.checked; drawList(); refresh(); };
  if (!editable) $$('input', body).forEach(i => { i.disabled = true; });
  const m = modal({ title: 'จุดอ้างอิงร่วม (ภาพอาคาร 3 มิติ)', body, wide: true, actions: editable ? [
    { label: 'ยกเลิก', value: null },
    { label: 'บันทึก', kind: 'primary', onClick: async () => {
      const dist = parseFloat($('#rfD', body).value), storyH = parseFloat($('#rfH', body).value) || 3;
      const names = st.names.map(x => x.trim());
      const anyPin = [...W.values()].some(w => w.pts.some(Boolean));
      if (anyPin && (!names[0] || !names[1])) { toast('ตั้งชื่อจุดอ้างอิงให้ครบ 2 จุด', 'error'); return false; }
      if (anyPin && !(dist > 0)) { toast('ใส่ระยะจริงระหว่าง 2 จุด (เมตร)', 'error'); return false; }
      for (const f of S.floors) {
        const w = W.get(f.id);
        if (w.pts.some(Boolean) && !w.pts.every(Boolean)) { toast(`“${f.name}” ตรึงจุดไว้แค่จุดเดียว — ตรึงให้ครบ หรือกด “ล้างจุดชั้นนี้”`, 'error'); cur = f.id; drawList(); loadPlan(); return false; }
        if (w.pts.every(Boolean) && !similarity([[w.pts[0], [0, 0]], [w.pts[1], [1, 0]]])) { toast(`“${f.name}” จุดทั้งสองอยู่ตำแหน่งเดียวกัน`, 'error'); return false; }
      }
      // floors that share the same sheet and were left empty get the same points
      for (const f of S.floors) {
        const w = W.get(f.id);
        if (!w.notPlan && !w.pts.some(Boolean)) { const twin = S.floors.find(x => x.id !== f.id && x.blobId === f.blobId && pinnedW(x.id)); if (twin) w.pts = JSON.parse(JSON.stringify(W.get(twin.id).pts)); }
      }
      let changed = 0;
      for (const f of S.floors) {
        const w = W.get(f.id);
        const before = JSON.stringify([f.ref || null, !!f.sameLevel, !!f.notPlan]);
        if (w.pts.every(Boolean)) f.ref = { pts: w.pts.map(p => p.map(v => Math.round(v * 10) / 10)) }; else delete f.ref;
        if (w.sameLevel) f.sameLevel = true; else delete f.sameLevel;
        if (w.notPlan) f.notPlan = true; else delete f.notPlan;
        if (JSON.stringify([f.ref || null, !!f.sameLevel, !!f.notPlan]) !== before) { await db.put('floors', f); changed++; }
      }
      P().refs = { names, dist: dist > 0 ? dist : null, storyH };
      await touch(P());
      const ck = checklist(P(), S.floors);
      toast(ck.ready ? `บันทึกแล้ว — ตรึงครบ ${ck.pinned}/${ck.plans} แปลน เปิดภาพอาคาร 3 มิติได้ที่หน้าภาพรวม` : `บันทึกแล้ว — ตรึงแล้ว ${ck.pinned}/${ck.plans} แปลน (ต้องตั้งชื่อจุด ระยะ และตรึงอย่างน้อย 2 แปลน)`, 'ok', 4500);
      renderRight(true); if (S.mode === 'overview') renderDash();
      return true;
    } },
  ] : [{ label: 'ปิด', value: null }] });
  $('.modal', m.el)?.classList.add('xwide');
  drawList();
  await loadPlan();
  return m;
}

// ---------------------------------------------------------------- ระดับพื้น (Contour) on the plan
// each level-survey pin (test station, tests.levelCt = { data, refs [{id, pt}], fit, opacity, sum }) is one area; see contour.js
function contourTool() {
  const f = curFloor();
  if (!f || (!canEdit() && !sourcesOf(f).length)) return '';
  const ready = contourReady(f);
  return `<span class="ct-split"><button class="tool tog ${showOnPlan() && ready ? 'on' : ''}" id="tCt" title="แสดง/ซ่อนเส้นชั้นความสูง (Contour) บนแปลน${ready ? '' : ' — ยังไม่พร้อม'}">${ICON.contour}<span>Contour${ready ? '' : ' ○'}</span><kbd>G</kbd></button><button class="tool ct-more" id="tCtMenu" title="ตัวเลือก Contour">▾</button></span>`;
}
function bindContourTool(bar) {
  const t = $('#tCt', bar); if (!t) return;
  t.onclick = toggleContour;
  $('#tCtMenu', bar).onclick = (e) => {
    const f = curFloor(); if (!f) return;
    const ed = canEdit(), all = sourcesOf(f, { withEmpty: true });
    const op = all.length ? contourOpacity(all[0]) : 0.45;
    const label = (s) => s.station ? (s.station.codes?.[CT_TEST] || s.station.code) : 'ข้อมูลเดิมของชั้น';
    dropdown(e.currentTarget, [
      ...(ed ? [{ label: '＋ ปักหมุดพื้นที่สำรวจระดับ (Contour) ใหม่', fn: startContourPin }] : []),
      ...all.flatMap(s => ['-', { label: `〰 ${label(s)}: ${ed ? 'กรอก / แก้ข้อมูลสำรวจระดับ' : 'ดูข้อมูลสำรวจระดับ'}`, fn: () => openContour(s) },
        ...(ed && s.contour?.data ? [{ label: `📍 ${label(s)}: จุดอ้างอิงบนแปลน`, fn: () => contourRefsDialog(s) }] : [])]),
      ...(ed && all.some(s => s.contour?.data) ? ['-', ...[[0, 'ไม่ระบายสี'], [0.3, 'ระบายสีอ่อน (30%)'], [0.45, 'ระบายสีปานกลาง (45%)'], [0.65, 'ระบายสีเข้ม (65%)']].map(([v, l]) => ({
        label: `${Math.abs(op - v) < 0.01 ? '● ' : '○ '}${l}`, fn: async () => { for (const s of all) await saveContour(s, { opacity: v }, { quiet: true }); await touch(P()); renderContour(); } }))] : []),
    ]);
  };
}
function contourProblem(f0) {
  const f = sourcesOf(f0)[0];
  if (!f) return sourcesOf(f0, { withEmpty: true }).length ? 'หมุด Contour ในชั้นนี้ยังไม่มีข้อมูลสำรวจระดับ — กดที่หมุดแล้วเลือก “กรอก / แก้ข้อมูลสำรวจระดับ”' : 'ชั้นนี้ยังไม่มีหมุดพื้นที่สำรวจระดับ — เมนู ▾ ข้าง Contour → “ปักหมุดพื้นที่สำรวจระดับใหม่”';
  const m = contourOf(f);
  if (!m.S.T.length) return 'ข้อมูลสำรวจยังสร้างพื้นผิวไม่ได้ (ต้องมีจุดที่มีพิกัดและค่าอ่านไม้อย่างน้อย 3 จุด)';
  if (!m.F) return 'ยังไม่ได้ปักจุดอ้างอิง Contour บนแปลน (อย่างน้อย 2 จุด แนะนำ 3 จุด)';
  if (!m.S.levels.length) return 'ไม่มีเส้นชั้นความสูงในช่วงที่ตั้งไว้ — ลองลดช่วงความสูงเส้นชั้น';
  return '';
}
function toggleContour() {
  const f = curFloor();
  const on = !showOnPlan();
  setShowOnPlan(on); renderTools(); renderContour(); renderPins();
  if (on && f && !contourReady(f)) toast(contourProblem(f), 'error', 4500);
  else toast(on ? 'แสดงเส้นชั้นความสูงบนแปลน' : 'ซ่อนเส้นชั้นความสูง');
}
function renderContour() {
  const g = $('#ctLines'), fills = $('#ctFills');
  if (!g) return;
  g.innerHTML = ''; fills.innerHTML = '';
  const f = curFloor();
  if (!f || !showOnPlan()) return;
  const tok = S.ctTok = {};
  for (const src of sourcesOf(f)) drawContourSvg(src, g, fills, tok);
}
function drawContourSvg(f, g, fills, tok) {
  const m = contourOf(f);
  if (!m?.ready) return;
  for (const lv of m.lines) {
    const d = lv.lines.map(ln => 'M' + ln.pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + (ln.closed ? 'Z' : '')).join('');
    svgEl('path', { d, fill: 'none', stroke: lv.major ? CT_COLOR.major : CT_COLOR.minor, 'stroke-width': lv.major && m.S.major > 1 ? 2 : 1, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, g);
  }
  const op = contourOpacity(f);
  if (op > 0) {
    fillUrl(m).then(u => {
      if (S.ctTok !== tok || !u || !m.fill) return;
      const img = svgEl('image', { preserveAspectRatio: 'none' }, fills);
      img.setAttribute('href', u); img.setAttribute('x', m.fill.x); img.setAttribute('y', m.fill.y);
      img.setAttribute('width', m.fill.w); img.setAttribute('height', m.fill.h);
      img.style.opacity = op; img.style.imageRendering = 'pixelated'; img.style.display = '';
    });
  }
}
function renderContourTop() {
  const g = $('#ctTop');
  if (!g) return;
  g.innerHTML = '';
  const f0 = curFloor();
  if (!f0 || !showOnPlan() || !S.img) return;
  for (const src of sourcesOf(f0)) drawContourTop(src, g);
}
function drawContourTop(f, g) {
  const m = contourOf(f);
  if (!m?.ready) return;
  const k = 1 / S.view.s;
  for (const l of labelSpots(m, S.view.s, 110, 420)) {
    const t = svgEl('text', { transform: `translate(${l.x} ${l.y}) rotate(${(l.ang * 180 / Math.PI).toFixed(1)})`, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 12 * k, 'font-weight': 700, fill: CT_COLOR.major, stroke: '#fff', 'stroke-width': 3.5 * k, 'paint-order': 'stroke', 'font-family': 'Sarabun, sans-serif' }, g);
    t.textContent = l.text;
  }
  if (m.datumPt) {
    const [x, y] = m.datumPt, r = 7 * k;
    svgEl('path', { d: `M${x - 2 * r} ${y}H${x + 2 * r}M${x} ${y - 2 * r}V${y + 2 * r}`, stroke: CT_COLOR.datum, 'stroke-width': 2 * k }, g);
    svgEl('circle', { cx: x, cy: y, r, fill: 'none', stroke: CT_COLOR.datum, 'stroke-width': 2.2 * k }, g);
    const t = svgEl('text', { x: x + r * 1.5, y: y - r, 'font-size': 12 * k, 'font-weight': 700, fill: CT_COLOR.datum, stroke: '#fff', 'stroke-width': 3.5 * k, 'paint-order': 'stroke', 'font-family': 'Sarabun, sans-serif' }, g);
    t.textContent = `±0.000 (${m.S.datum})${f.station ? ' · ' + (f.station.codes?.[CT_TEST] || f.station.code) : ''}`;
  }
}
let ctRaf = 0;
function contourHover(e) {
  if (ctRaf) return;
  const ev = { clientX: e.clientX, clientY: e.clientY };
  ctRaf = requestAnimationFrame(() => {
    ctRaf = 0;
    const tag = $('#ctTag'), f = curFloor();
    if (!tag) return;
    if (!f || !showOnPlan() || !contourReady(f)) { tag.style.display = 'none'; return; }
    const w = toWorld(ev), r = levelAt(f, w.x, w.y);
    if (!r) { tag.style.display = 'none'; return; }
    tag.textContent = `${r.src?.station && sourcesOf(f).length > 1 ? (r.src.station.codes?.[CT_TEST] || r.src.station.code) + ' · ' : ''}ระดับ ≈ ${sgn(r.z)} ม. · ความชัน ${r.slope.toFixed(1)}%`;
    tag.style.display = '';
  });
}
// a contour source is a level-survey pin (pinSource) or, for older projects, the floor itself (floor.contour)
const freshSource = (src) => {
  if (src.station) { const st = S.tests.find(x => x.id === src.station.id) || src.station; const fl = S.floors.find(x => x.id === st.floorId); return fl ? pinSource(fl, st, st.codes?.[CT_TEST] || st.code) : src; }
  return S.floors.find(x => x.id === src.id) || src;
};
function ctSummary(c) {
  try {
    const Sv = computeSurvey(fixData(JSON.parse(JSON.stringify(c.data))));
    const F = floorFit(c, Sv);
    return { n: Sv.Z.length, zmin: Sv.Z.length ? +Sv.zmin.toFixed(4) : null, zmax: Sv.Z.length ? +Sv.zmax.toFixed(4) : null, iv: Sv.iv, fitted: !!F, ready: !!(F && Sv.T.length && Sv.levels.length) };
  } catch { return null; }
}
async function saveContour(src0, patch, { quiet = false } = {}) {
  const src = freshSource(src0);
  if (src.station) {
    const st = src.station;
    const v = { ...(st.tests[CT_TEST] || {}), ...patch };
    if (v.data) v.sum = ctSummary(v);
    v.at = Date.now();
    st.tests[CT_TEST] = v; st.updatedAt = Date.now();
    await db.put('defects', st);
  } else {
    const cur = S.floors.find(x => x.id === src.id) || src;
    cur.contour = { ...(cur.contour || {}), ...patch };
    await db.put('floors', cur);
  }
  if (!quiet) await touch(P());
}
async function openContour(src0) {
  if (!src0.station && !src0.legacy && !src0.contour?.data) { const l = sourcesOf(src0, { withEmpty: true }); if (!l.length) { startContourPin(); return; } src0 = l[0]; }
  const f = freshSource(src0);
  const { openContourEditor } = await import('./contour-editor.js');
  openContourEditor({
    floor: f, projectName: P().name, editable: canEdit(),
    onSave: async (data) => {
      await saveContour(f, { data });
      renderContour(); renderPins(); renderTools(); if (f.station && S.selectedId === f.station.id) renderRight(true);
    },
    onRefs: () => contourRefsDialog(f),
  });
}
// "＋ ปักหมุดพื้นที่สำรวจระดับ": test mode, set = [levelCt], place tool
async function startContourPin() {
  const ts = settingsOf(P());
  if (!(ts.lastSet?.length === 1 && ts.lastSet[0] === CT_TEST)) S.ctPrevSet = ts.lastSet; // back to the usual set after this pin
  ts.lastSet = [CT_TEST];
  if (!isTest()) await setMode('test');
  setTool('point'); renderTools();
  toast('คลิกบนแปลนที่พื้นที่สำรวจระดับ แล้วกด “กรอก / แก้ข้อมูลสำรวจระดับ” ในการ์ดของหมุด', 'ok', 4500);
}
// older projects: the floor's single survey becomes a pin (one pin = one surveyed area)
async function migrateFloorContours() {
  if (!canEdit()) return;
  const p = P();
  let n = 0;
  for (const f of S.floors) {
    if (!f.contour?.data) continue;
    const c = f.contour;
    const pts = c.refs?.length ? [[c.refs.reduce((a, r) => a + r.pt[0], 0) / c.refs.length, c.refs.reduce((a, r) => a + r.pt[1], 0) / c.refs.length]] : [[f.w / 2, f.h / 2]];
    const code = nextCode(p, S.tests, typePrefix(p, CT_TEST));
    const v = { data: c.data, refs: c.refs || [], fit: c.fit, opacity: c.opacity, at: Date.now() };
    v.sum = ctSummary(v);
    const st = { id: uid(), projectId: p.id, floorId: f.id, layer: 'test', shape: 'point', pts, code, codes: { [CT_TEST]: code }, role: '', element: 'พื้น', place: '',
      tests: { [CT_TEST]: v }, photoIds: [], createdAt: Date.now(), createdBy: localStorage.getItem('dm_user') || '' };
    await db.put('defects', st); S.tests.push(st);
    delete f.contour; await db.put('floors', f);
    n++;
  }
  if (n) { await touch(p); toast(`ย้ายข้อมูล Contour เดิม ${n} ชั้น เป็นหมุดพื้นที่สำรวจระดับ (โหมดทดสอบ) แล้ว`, 'ok', 5000); }
}
// pick 2–3 survey points on the plan → survey coordinates ↔ plan pixels (least squares, with residuals)
async function contourRefsDialog(f0) {
  if (!f0.station && !f0.legacy && !f0.contour?.data) { // called with a floor: pick its survey pin
    const list = sourcesOf(f0);
    if (!list.length) { toast('ชั้นนี้ยังไม่มีหมุดพื้นที่สำรวจระดับที่มีข้อมูล — ปักหมุด Contour ในโหมดทดสอบแล้วกรอกข้อมูลก่อน', 'error', 5000); return; }
    f0 = list[0];
  }
  const f = freshSource(f0);
  const c = f.contour;
  if (!c?.data) { toast('ยังไม่มีข้อมูลสำรวจระดับ — กด “กรอก / แก้ข้อมูลสำรวจระดับ” ก่อน', 'error', 4500); return; }
  const Sv = computeSurvey(fixData(JSON.parse(JSON.stringify(c.data))));
  const ids = [...Sv.coords.keys()];
  if (ids.length < 2) { toast('ต้องมีจุดสำรวจที่มีพิกัดอย่างน้อย 2 จุด', 'error'); return; }
  const P0 = (id) => Sv.coords.get(id);
  let refs = [0, 1, 2].map(i => ({ id: c.refs?.[i]?.id || '', pt: c.refs?.[i]?.pt ? [...c.refs[i].pt] : null }));
  if (!refs.some(r => r.id)) { // suggest three well-spread points
    const a = ids.reduce((b, id) => (P0(id).x + P0(id).y < P0(b).x + P0(b).y ? id : b), ids[0]);
    const d2 = (u, v) => (P0(u).x - P0(v).x) ** 2 + (P0(u).y - P0(v).y) ** 2;
    const b = ids.reduce((m, id) => (d2(a, id) > d2(a, m) ? id : m), ids[0]);
    const ar = (id) => Math.abs((P0(b).x - P0(a).x) * (P0(id).y - P0(a).y) - (P0(b).y - P0(a).y) * (P0(id).x - P0(a).x));
    const cc = ids.length > 2 ? ids.filter(id => id !== a && id !== b).reduce((m, id) => (ar(id) > ar(m) ? id : m)) : '';
    refs = [a, b, cc].map(id => ({ id, pt: null }));
  }
  let mode = c.fit === 'aff' ? 'aff' : 'sim', active = Math.max(0, refs.findIndex(r => r.id && !r.pt)), showAll = true;
  const editable = canEdit();
  const COLORS = ['#e11d48', '#2563eb', '#0f766e'];
  const opt = (sel) => `<option value="">— เลือกจุด —</option>${ids.map(id => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(id)}  (E ${P0(id).x.toFixed(3)}, N ${P0(id).y.toFixed(3)})</option>`).join('')}`;
  const body = h(`<div class="cr-dlg">
    <p class="hint" style="margin:0 0 8px">เลือกจุดสำรวจที่ชี้ตำแหน่งบนแปลนได้ชัด (เช่น มุมเสา มุมผนัง) ให้อยู่ห่างกันและไม่อยู่ในแนวเส้นตรงเดียวกัน แล้วคลิกตำแหน่งของจุดนั้นบนแปลน
      · ปักอย่างน้อย 2 จุด แนะนำ 3 จุด เพราะจุดที่ 3 ใช้ตรวจว่าปักถูก · ซูมเข้าก่อนคลิกเพื่อให้ปักได้แม่นขึ้น</p>
    <div class="cr-slots">${refs.map((r, i) => `<div class="cr-slot" data-s="${i}"><b style="color:${COLORS[i]}">จุดที่ ${i + 1}</b>
      <select class="inp" data-id="${i}" ${editable ? '' : 'disabled'}>${opt(r.id)}</select>
      <button type="button" class="btn sm" data-pick="${i}" ${editable ? '' : 'disabled'}></button></div>`).join('')}</div>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center;margin:8px 0 4px">
      <span class="seg" style="width:auto" id="crMode"><button type="button" data-m="sim">คงรูป: เลื่อน หมุน ย่อขยาย (แนะนำ)</button><button type="button" data-m="aff">Affine (แปลนสแกนที่สเกล X, Y ไม่เท่ากัน · ต้อง 3 จุด)</button></span>
      <label class="ck" style="margin:0"><input type="checkbox" id="crAll" checked><span>แสดงจุดสำรวจทุกจุดบนแปลน (ใช้ตรวจตำแหน่ง)</span></label>
      <button type="button" class="btn sm ghost" id="crClear" ${editable ? '' : 'disabled'}>ล้างตำแหน่งที่ปัก</button>
    </div>
    <p class="cr-msg" id="crMsg"></p>
    <div id="crPlan"></div>
  </div>`);
  let mp = null, F = null;
  const pairs = () => refs.filter(r => r.id && r.pt && Sv.coords.has(r.id)).map(r => ({ id: r.id, src: [P0(r.id).x, P0(r.id).y], pt: r.pt }));
  const refresh = () => {
    const pr = pairs();
    F = pr.length >= 2 ? fitPlan(pr, mode === 'aff' && pr.length >= 3 ? 'aff' : 'sim') : null;
    refs.forEach((r, i) => { const b = $(`[data-pick="${i}"]`, body); b.textContent = r.pt ? '✓ ปักแล้ว · ปักใหม่' : 'ปักบนแปลน'; b.classList.toggle('primary', i === active); $(`[data-s="${i}"]`, body).classList.toggle('on', i === active); });
    $$('#crMode [data-m]', body).forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    const marks = [];
    if (F && showAll) for (const [id, p] of Sv.coords) { if (refs.some(r => r.id === id && r.pt)) continue; marks.push({ pt: F.f(p.x, p.y), color: '#e8590c', dot: true, label: id }); }
    refs.forEach((r, i) => { if (r.pt) marks.push({ pt: r.pt, label: `${i + 1}: ${r.id}`, color: COLORS[i] }); });
    mp?.setMarks(marks);
    const msg = $('#crMsg', body);
    if (!F) { msg.className = 'cr-msg'; msg.innerHTML = `เลือกจุด แล้วกด “ปักบนแปลน” และคลิกตำแหน่งบนแปลน · ตอนนี้กำลังปัก <b style="color:${COLORS[active]}">จุดที่ ${active + 1}${refs[active].id ? ' (' + esc(refs[active].id) + ')' : ''}</b>`; return; }
    const bad = F.resid.some(r => r.d > 0.05);
    const sc = f.scale ? Math.abs(F.pxPerM * f.scale - 1) * 100 : null;
    msg.className = 'cr-msg' + (bad ? ' bad' : '');
    msg.innerHTML = `มาตราส่วน ${F.pxPerM.toFixed(1)} พิกเซล/ม. · หมุน ${F.rot.toFixed(1)}°${mode === 'aff' && F.mode !== 'aff' ? ' · (Affine ต้องปักครบ 3 จุด ตอนนี้ใช้แบบคงรูป)' : ''}<br>` +
      (F.check ? `ค่าคลาดเคลื่อน: ${F.resid.map(r => `${esc(r.id)} ${(r.d * 1000).toFixed(0)} มม.`).join(' · ')}${bad ? ' — <b>เกิน 50 มม. ตรวจว่าเลือกจุดหรือปักตำแหน่งถูกหรือไม่</b>' : ' — ใช้ได้'}`
        : 'ยังไม่มีจุดตรวจสอบ — ปักจุดที่ 3 เพื่อให้ระบบตรวจว่าปักถูก') +
      (sc != null ? `<br>เทียบสเกลแปลนที่ตั้งไว้: ต่างกัน ${sc.toFixed(1)}%${sc > 2 ? ' — ตรวจสเกลแปลนหรือจุดที่ปัก' : ''}` : '');
  };
  $$('[data-id]', body).forEach(s => s.onchange = () => { const i = +s.dataset.id; refs[i].id = s.value; refs[i].pt = null; active = i; refresh(); });
  $$('[data-pick]', body).forEach(b => b.onclick = () => { active = +b.dataset.pick; refresh(); });
  $$('#crMode [data-m]', body).forEach(b => b.onclick = () => { if (editable) { mode = b.dataset.m; refresh(); } });
  $('#crAll', body).onchange = (e) => { showAll = e.target.checked; refresh(); };
  $('#crClear', body).onclick = () => { refs.forEach(r => { r.pt = null; }); active = 0; refresh(); };
  const m = modal({ title: `จุดอ้างอิง Contour บนแปลน · ${f.name}`, body, wide: true, actions: editable ? [
    { label: 'ยกเลิก', value: null },
    { label: 'บันทึก', kind: 'primary', onClick: async () => {
      const pr = pairs();
      if (pr.length === 1) { toast('ปักอย่างน้อย 2 จุด หรือกด “ล้างตำแหน่งที่ปัก”', 'error'); return false; }
      if (pr.length >= 2 && !F) { toast('จุดที่ปักซ้อนกันหรืออยู่แนวเดียวกัน — เลือกจุดที่อยู่ห่างกัน', 'error'); return false; }
      if (new Set(pr.map(p => p.id)).size !== pr.length) { toast('เลือกจุดสำรวจซ้ำกัน', 'error'); return false; }
      await saveContour(f, { refs: refs.filter(r => r.id && r.pt).map(r => ({ id: r.id, pt: r.pt.map(v => Math.round(v * 10) / 10) })), fit: mode });
      if (pr.length >= 2) setShowOnPlan(true);
      renderTools(); renderContour(); renderPins(); if (f.station && S.selectedId === f.station.id) renderRight(true);
      toast(pr.length >= 2 ? 'บันทึกจุดอ้างอิงแล้ว — แสดง Contour บนแปลน' : 'ล้างจุดอ้างอิงแล้ว', 'ok', 3500);
      return true;
    } },
  ] : [{ label: 'ปิด', value: null }] });
  $('.modal', m.el)?.classList.add('xwide');
  mp = miniPlan($('#crPlan', body), await blobUrl(f.blobId), f, (pt) => {
    if (!editable) return;
    if (!refs[active].id) { toast(`เลือกจุดสำรวจของจุดที่ ${active + 1} ก่อน`, 'error'); return; }
    refs[active].pt = pt;
    const nx = refs.findIndex((r, i) => i !== active && r.id && !r.pt);
    if (nx >= 0) active = nx;
    refresh();
  });
  refresh();
  return m;
}

async function fileToPlanImages(file, onProgress, onlyPage = null) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const base = file.name.replace(/\.[^.]+$/, '');
  if (!isPdf) {
    // keep the original file for sharp exports; the working copy is resized for the screen
    const r = await compressImage(file, 4500, 0.92);
    const keepSrc = r.blob !== file;
    return [{ name: base, ...r, src: keepSrc ? { blob: file, type: 'image', key: file } : null }];
  }
  const pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    if (onlyPage && i !== onlyPage) continue;
    onProgress && onProgress(`กำลังแปลง PDF หน้า ${i}/${doc.numPages}`);
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(6, 4500 / Math.max(v1.width, v1.height));
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    out.push({ name: doc.numPages > 1 ? `${base} - หน้า ${i}` : base, blob, w: c.width, h: c.height, src: { blob: file, type: 'pdf', page: i, key: file } });
    c.width = c.height = 0;
  }
  return out;
}

async function importFloors() {
  const files = await pickFiles({ accept: 'image/*,.pdf,application/pdf', multiple: true });
  if (!files.length) return;
  const m = modal({ title: 'กำลังนำเข้าแปลน', body: '<p id="impMsg">กำลังเตรียมไฟล์…</p><div class="progress"><div id="impBar"></div></div>', dismissable: false });
  let firstNew = null, done = 0;
  try {
    for (const file of files) {
      const imgs = await fileToPlanImages(file, (t) => { $('#impMsg', m.body).textContent = t; });
      let srcId = null;
      for (const im of imgs) {
        if (im.src && !srcId) srcId = await db.putBlob(im.src.blob instanceof File ? new Blob([im.src.blob], { type: im.src.blob.type || (im.src.type === 'pdf' ? 'application/pdf' : 'image/png') }) : im.src.blob);
        const f = { id: uid(), projectId: P().id, name: im.name, blobId: await db.putBlob(im.blob), w: im.w, h: im.h, scale: null, createdAt: Date.now(),
          ...(im.src ? { srcBlobId: srcId, srcType: im.src.type, pdfPage: im.src.page || null } : {}) };
        await db.put('floors', f);
        S.floors.push(f);
        firstNew = firstNew || f.id;
      }
      done++;
      $('#impBar', m.body).style.width = (done / files.length * 100) + '%';
    }
    P().floorOrder = S.floors.map(x => x.id);
    await touch(P());
    m.close();
    toast(`นำเข้าแปลนแล้ว ${S.floors.length} ชั้น — เปลี่ยนชื่อชั้นได้ที่ “⋮ จัดการชั้น”`, 'ok', 4000);
    await selectFloor(firstNew);
  } catch (e) {
    console.error(e); m.close(); toast('นำเข้าแปลนไม่สำเร็จ: ' + e.message, 'error', 5000);
    renderTabs();
  }
}

async function replaceFloorImage(f) {
  const [file] = await pickFiles({ accept: 'image/*,.pdf,application/pdf' });
  if (!file) return;
  let pageNo = 1;
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    const n = (await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise).numPages;
    if (n > 1) {
      const v = await promptBox('เลือกหน้าของ PDF', String(f.pdfPage && f.pdfPage <= n ? f.pdfPage : 1), { label: `ไฟล์นี้มี ${n} หน้า — ใช้หน้าที่เท่าไรเป็นแปลนของ “${f.name}”` });
      if (!v) return;
      pageNo = Math.min(n, Math.max(1, parseInt(v, 10) || 1));
    }
  }
  const im = (await fileToPlanImages(file, null, pageNo))[0];
  if (!im) return;
  const sx = im.w / f.w, sy = im.h / f.h;
  for (const d of [...S.defects, ...S.tests].filter(d => d.floorId === f.id)) {
    d.pts = d.pts.map(([x, y]) => [x * sx, y * sy]);
    await db.put('defects', d);
  }
  if (f.scale) f.scale = f.scale / sx;
  await delDisplayIfUnused(f);
  await delSourceIfUnused(f);
  f.blobId = await db.putBlob(im.blob); f.w = im.w; f.h = im.h;
  if (im.src) { f.srcBlobId = await db.putBlob(new Blob([im.src.blob], { type: im.src.blob.type || (im.src.type === 'pdf' ? 'application/pdf' : 'image/png') })); f.srcType = im.src.type; f.pdfPage = im.src.page || null; }
  else { delete f.srcBlobId; delete f.srcType; delete f.pdfPage; }
  await db.put('floors', f); await touch(P());
  await selectFloor(f.id);
  toast('เปลี่ยนรูปแปลนแล้ว (ปรับตำแหน่งจุดตามสัดส่วน)', 'ok');
}

// ===================================================================== list
// left list: this floor or the whole project, plain or grouped
const listScope = () => (localStorage.getItem('dm_list_scope') === 'all' ? 'all' : 'floor');
const listSort = () => localStorage.getItem(isTest() ? 'dm_list_sort_t' : 'dm_list_sort') || 'no';
const scopeItems = () => (listScope() === 'all' ? curItems().filter(d => S.floors.some(f => f.id === d.floorId)) : floorDefects());
const floorName = (id) => S.floors.find(f => f.id === id)?.name || '';
// work category of a defect for grouping: structural form → งานโครงสร้าง, general form → its หมวดงาน
function workCat(d) {
  if ((d.type || 'structural') === 'structural') return 'งานโครงสร้าง';
  const f = fieldByRole(tplOf(d), 'element');
  return (f && d.data?.[f.key]) || 'ไม่ระบุหมวดงาน';
}
// split a list into [{label, items}] following the chosen grouping (one unlabeled group when not grouping)
function groupList(list, keyOf, labelOf, orderOf = () => 0) {
  const m = new Map();
  for (const d of list) { const k = keyOf(d); if (!m.has(k)) m.set(k, { label: labelOf(d, k), items: [], ord: orderOf(d, k) }); m.get(k).items.push(d); }
  return [...m.values()].sort((a, b) => a.ord - b.ord || naturalCmp(a.items[0].no ?? a.items[0].code, b.items[0].no ?? b.items[0].code));
}
async function openItem(d) {
  if (isPhone()) $('#left')?.classList.add('collapsed');
  if (d.floorId !== S.floorId) await selectFloor(d.floorId);
  select(d.id); centerOn(d);
}
function groupHead(box, g) {
  box.appendChild(h(`<div class="lgroup"><span>${esc(g.label)}</span><span class="muted">${g.items.length}</span></div>`));
}

function renderList() {
  if (isTest()) return renderTestList();
  const box = $('#dlist');
  const all = scopeItems();
  const wide = listScope() === 'all';
  const dups = dupNumbers(S.defects.map(d => d.no));
  $('#lcount').innerHTML = esc(`${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} ชั้น` : ''}`) + (dups.size ? ` <span class="dupnote" title="${esc([...dups].join(', '))}">• เลขซ้ำ ${dups.size}</span>` : '');
  const q = S.filter.trim().toLowerCase();
  const list = all.filter(d => !q || `${d.no} ${defectTitle(P(), d)} ${wide ? floorName(d.floorId) : ''}`.toLowerCase().includes(q))
    .sort((a, b) => naturalCmp(a.no, b.no));
  box.innerHTML = '';
  const mode = listSort();
  const catOrder = (d, k) => (k === 'งานโครงสร้าง' ? 0 : /ระบบ|ไฟฟ้า|สุขาภิบาล|ประปา|ปรับอากาศ|อัคคีภัย|ลิฟต์/.test(k) ? 1 : k === 'ไม่ระบุหมวดงาน' ? 3 : 2);
  const groups = mode === 'cat' ? groupList(list, workCat, (d, k) => k, catOrder)
    : mode === 'title' ? groupList(list, (d) => groupKey(P(), d), (d) => defectTitle(P(), d))
      : [{ label: '', items: list }];
  for (const g of groups) {
    if (g.label) groupHead(box, g);
  for (const d of g.items) {
    const tpl = tplOf(d);
    const col = defectColor(P(), d);
    const elf = fieldByRole(tpl, 'element'), sf = fieldByRole(tpl, 'severity');
    const meta = [wide ? floorName(d.floorId) : '', isOverhead(d) ? '⬆ เหนือศีรษะ' : '', elf && d.data?.[elf.key], sf && d.data?.[sf.key], d.photoIds?.length ? `📷 ${d.photoIds.length}` : ''].filter(Boolean).join(' • ');
    const it = h(`<div class="ditem ${d.id === S.selectedId ? 'on' : ''}">
      <span class="badge ${d.shape !== 'point' ? 'area' : ''} ${dups.has(normNo(d.no)) ? 'dup' : ''}" style="background:${col};color:${textOn(col)}" ${dups.has(normNo(d.no)) ? 'title="เลขซ้ำกับจุดอื่น"' : ''}>${esc(d.no)}</span>
      <div class="txt"><div class="t1">${esc(defectTitle(P(), d))}</div><div class="t2">${esc(meta || TYPE_LABELS[d.type])}</div></div></div>`);
    it.onclick = () => openItem(d);
    box.appendChild(it);
  }
  }
  if (!all.length) box.appendChild(h(`<div class="muted" style="font-size:13px;padding:10px">${S.floors.length ? (wide ? 'ยังไม่มีจุดในโครงการนี้' : 'ยังไม่มีจุดในชั้นนี้ เลือกเครื่องมือ “ปักจุด” หรือ “พื้นที่” ด้านล่าง') : ''}</div>`));
  const on = $('.ditem.on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function renderTestList() {
  const box = $('#dlist');
  const all = scopeItems();
  const wide = listScope() === 'all';
  const tdups = dupNumbers(S.tests.flatMap(st => Object.values(st.codes || {})));
  $('#lcount').innerHTML = esc(`${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} ชั้น` : ''}`) + (tdups.size ? ` <span class="dupnote" title="${esc([...tdups].join(', '))}">• รหัสซ้ำ ${tdups.size}</span>` : '');
  const q = S.filter.trim().toLowerCase();
  const list = all.filter(d => !q || `${stationLabel(d)} ${Object.keys(d.tests || {}).map(id => typeDef(P(), id)?.short).join(' ')} ${d.element || ''} ${d.place || ''} ${wide ? floorName(d.floorId) : ''}`.toLowerCase().includes(q))
    .sort((a, b) => naturalCmp(a.code, b.code));
  box.innerHTML = '';
  let groups = [{ label: '', items: list }];
  if (listSort() === 'test') {
    // a station with several tests is listed under each of its tests
    const types = allTypes(P(), { includeHidden: true });
    groups = types.map(t => ({ label: t.short, items: list.filter(d => d.tests?.[t.id]).sort((a, b) => naturalCmp(codeOf(a, t.id), codeOf(b, t.id))) })).filter(g => g.items.length);
    const none = list.filter(d => !Object.keys(d.tests || {}).length);
    if (none.length) groups.push({ label: 'ยังไม่เลือกการทดสอบ', items: none });
  }
  for (const g of groups) {
    if (g.label) groupHead(box, g);
  for (const d of g.items) {
    const lv = stationLevel(P(), d);
    const meta = [wide ? floorName(d.floorId) : '', isOverhead(d) ? '⬆ เหนือศีรษะ' : '', d.element, d.place, d.role === 'baseline' ? 'จุดอ้างอิง' : d.role === 'targeted' ? 'จุดเจาะจง' : ''].filter(Boolean).join(' • ');
    const it = h(`<div class="ditem ${d.id === S.selectedId ? 'on' : ''}">
      <span class="badge tbadge" style="background:${levelColor(lv)};color:${lv === 'none' ? 'var(--ink)' : '#fff'}">◆</span>
      <div class="txt"><div class="t1">${esc(stationLabel(d))}${Object.values(d.codes || {}).some(c => tdups.has(normNo(c))) ? ' <span class="dupnote">รหัสซ้ำ</span>' : ''}${meta ? ` <span class="t2" style="font-weight:400">${esc(meta)}</span>` : ''}</div><div class="tchips">${stationChips(P(), d)}</div></div></div>`);
    it.onclick = () => openItem(d);
    box.appendChild(it);
  }
  }
  if (!all.length) box.appendChild(h(`<div class="muted" style="font-size:13px;padding:10px">${S.floors.length ? wide ? 'ยังไม่มีจุดทดสอบในโครงการนี้' : 'ยังไม่มีจุดทดสอบในชั้นนี้ เลือกเครื่องมือ “ปักจุดทดสอบ” ด้านล่าง' : ''}</div>`));
  const on = $('.ditem.on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}

// ===================================================================== tools
function renderTools() {
  const bar = $('#tools');
  const tool = (id, label, key) => `<button class="tool ${S.tool === id ? 'on' : ''}" data-tool="${id}" title="${esc(TOOL_HINT[id])}">${ICON[id]}<span>${label}</span><kbd>${key}</kbd></button>`;
  if (!canEdit()) {
    bar.innerHTML = `${tool('select', 'เลื่อน/ดู', 'V')}
      <button class="tool tog ${S.showLabels ? 'on' : ''}" id="tLabels" title="แสดง/ซ่อนเลขบนแปลน">${ICON.label}<span>แสดงเลข</span><kbd>L</kbd></button>
      ${contourTool()}
      <span class="hint" style="margin-left:10px">โหมดดูอย่างเดียว — กด “🔒 เข้าโหมดแก้ไข” ด้านบนเพื่อแก้ไข</span>`;
    $('[data-tool]', bar).onclick = () => setTool('select');
    $('#tLabels').onclick = () => { S.showLabels = !S.showLabels; renderTools(); renderPins(); };
    bindContourTool(bar);
    updateZoomLabel();
    return;
  }
  const common = `
    <button class="tool tog ${S.overhead ? 'on' : ''}" id="tOver" title="เมื่อเปิด จุดใหม่จะเป็นตำแหน่งเหนือศีรษะ (ท้องพื้น/ท้องคานของชั้นถัดไป) — ใช้กับความเสียหายโครงสร้างและจุดทดสอบ">${ICON.up}<span>เหนือศีรษะ</span><kbd>U</kbd></button>
    <button class="tool tog ${S.confirm ? 'on' : ''}" id="tConfirm" title="ให้กดยืนยันก่อนปักทุกครั้ง (กันกดผิด)">${ICON.check}<span>ยืนยันก่อนปัก</span><kbd>K</kbd></button>
    <button class="tool tog ${S.showOther ? 'on' : ''}" id="tOther" title="แสดงจุดของอีกชั้นข้อมูลแบบจาง ๆ">${ICON.layers}<span>${isTest() ? 'แสดงความเสียหาย' : 'แสดงจุดทดสอบ'}</span><kbd>O</kbd></button>
    ${contourTool()}`;
  if (isTest()) {
    const set = (settingsOf(P()).lastSet || []).map(id => typeDef(P(), id)?.short).filter(Boolean);
    bar.innerHTML = `
      ${tool('select', 'เลือก/เลื่อน', 'V')}
      <span class="tsep"></span>
      ${tool('point', 'ปักจุดทดสอบ', 'P')}
      <button class="tool tset-btn" id="tSet" title="เลือกชนิดการทดสอบของจุดที่จะปัก">${ICON.flask}<span class="tset-lbl">${esc(set.join(' + ') || 'เลือกชนิด')} ▾</span><kbd>T</kbd></button>
      <span class="tsep"></span>${common}
      ${tool('scale', 'ตั้งสเกล', 'S')}
      <button class="tool tog ${S.showLabels ? 'on' : ''}" id="tLabels" title="แสดง/ซ่อนรหัสบนแปลน">${ICON.label}<span>แสดงรหัส</span><kbd>L</kbd></button>`;
    $('#tSet').onclick = (e) => pickTypeSet(e.currentTarget, P(), () => { if (S.tool !== 'point') setTool('point'); else { renderTools(); updateHint(); } touch(P()); });
  } else bar.innerHTML = `
    ${tool('select', 'เลือก/เลื่อน', 'V')}
    <span class="tsep"></span>
    ${tool('point', 'ปักจุด', 'P')}
    ${tool('line', 'เส้น', 'I')}
    ${tool('area', 'พื้นที่', 'A')}
    ${tool('rect', 'สี่เหลี่ยม', 'R')}
    <span class="tsep"></span>
    ${common}
    <button class="tool tog ${S.copyPrev ? 'on' : ''}" id="tCopy" title="เมื่อเปิด จุดใหม่จะคัดลอกรายละเอียด (ไม่รวมรูป) จากจุดล่าสุด">${ICON.copy}<span>ใช้รายละเอียดเดิม</span><kbd>C</kbd></button>
    ${tool('scale', 'ตั้งสเกล', 'S')}
    <button class="tool tog ${S.showLabels ? 'on' : ''}" id="tLabels" title="แสดง/ซ่อนเลขบนแปลน">${ICON.label}<span>แสดงเลข</span><kbd>L</kbd></button>
`;
  $$('[data-tool]', bar).forEach(b => b.onclick = () => setTool(b.dataset.tool));
  if ($('#tCopy')) $('#tCopy').onclick = () => { S.copyPrev = !S.copyPrev; renderTools(); };
  $('#tConfirm').onclick = toggleConfirm;
  $('#tOver').onclick = toggleOverhead;
  $('#tOther').onclick = toggleOther;
  bindContourTool(bar);
  $('#tLabels').onclick = () => { S.showLabels = !S.showLabels; renderTools(); renderPins(); };
  updateZoomLabel();
}

function toggleConfirm() { S.confirm = !S.confirm; try { localStorage.setItem('dm_confirm', S.confirm ? '1' : '0'); } catch { /* */ } renderTools(); toast(S.confirm ? 'เปิด: ต้องกดยืนยันก่อนปักทุกครั้ง' : 'ปิด: ปักทันทีเมื่อคลิก'); }
function toggleOverhead() {
  S.overhead = !S.overhead;
  try { localStorage.setItem('dm_over', S.overhead ? '1' : '0'); } catch { /* */ }
  renderTools(); updateHint();
  if (!S.overhead) { toast('ปิด: จุดใหม่อยู่ในพื้นที่ชั้นนี้'); return; }
  const up = upperFloor(S.floors, S.floors.find(f => f.id === S.floorId));
  toast(up ? `เปิด: จุดใหม่เป็นตำแหน่งเหนือศีรษะ (${joinName('โครงสร้าง', up.name)})${isTest() ? '' : ' • ใช้กับความเสียหายแบบตรวจสอบโครงสร้าง'}`
    : 'เปิด: จุดใหม่เป็นตำแหน่งเหนือศีรษะ — แต่ชั้นนี้ยังไม่มีชั้นด้านบนในโครงการ', up ? 'ok' : 'error', 4000);
}
function toggleOther() { S.showOther = !S.showOther; try { localStorage.setItem('dm_show_other', S.showOther ? '1' : '0'); } catch { /* */ } renderTools(); renderPins(); }

function setTool(t) {
  if (!canEdit()) t = 'select';
  if (isTest() && (t === 'area' || t === 'rect' || t === 'line')) t = 'point';
  if (S.reshape && t !== S.reshape.to) S.reshape = null;
  cancelPending();
  S.relocate = null;
  S.tool = t;
  S.draft = null;
  renderTools();
  const c = $('#canvas');
  c.className = 'ws-canvas tool-' + t;
  renderPins();
  updateHint();
}

function updateHint() {
  const hint = $('#cHint');
  if (!hint) return;
  if (S.relocate) { showRelocateHint(); return; }
  if (S.reshape && S.img) { const d0 = S.defects.find(x => x.id === S.reshape.id); hint.textContent = `⇄ เปลี่ยนจุดที่ ${d0?.no ?? ''} เป็น${SHAPE_NAME[S.reshape.to]}: ${RESHAPE_HOW[S.reshape.to]}ตรงไหนก็ได้ (รูปเดิมแสดงจาง ๆ) • Esc ยกเลิก`; hint.style.display = ''; return; }
  if (!S.img || S.tool === 'select') { hint.style.display = 'none'; return; }
  let t = TOOL_HINT[S.tool];
  if (isTest() && S.tool === 'point') {
    const ids = settingsOf(P()).lastSet || [];
    const nx = []; ids.forEach(id => nx.push(nextCode(P(), S.tests, typePrefix(P(), id), nx)));
    t = `คลิกบนแปลนเพื่อปักจุดทดสอบ (${ids.map(id => typeDef(P(), id)?.short).filter(Boolean).join(' + ')})  •  รหัสถัดไป: ${nx.join(' / ')}`;
  } else if (['point', 'line', 'area', 'rect'].includes(S.tool)) t += `  •  เลขถัดไป: ${suggestNo(P(), S.defects)}`;
  if (S.confirm && ['point', 'line', 'area', 'rect'].includes(S.tool)) t += '  •  ต้องกดยืนยันก่อนปัก';
  if (S.overhead && ['point', 'line', 'area', 'rect'].includes(S.tool)) t += '  •  ⬆ จุดใหม่เป็นตำแหน่งเหนือศีรษะ';
  hint.textContent = t;
  hint.style.display = '';
}

// ===================================================================== canvas
const SVGNS = 'http://www.w3.org/2000/svg';
// fingers need bigger targets than a mouse pointer
const PIN_SCALE = matchMedia('(pointer: coarse)').matches ? 1.3 : 1;
const isPhone = () => matchMedia('(max-width: 700px)').matches;
function setupCanvas() {
  const c = $('#canvas');
  c.className = 'ws-canvas tool-' + S.tool;
  c.innerHTML = `<svg id="svg"><g id="world"><image id="plan" preserveAspectRatio="none"></image><g id="ctl" style="pointer-events:none"><g id="ctFills"></g><g id="ctLines"></g><g id="ctTop"></g></g><g id="pins"></g><g id="draft"></g></g></svg>
    <div class="canvas-hint" id="cHint" style="display:none"></div><div class="scale-tag" id="scaleTag" style="display:none"></div><div class="ct-tag" id="ctTag" style="display:none"></div>
    <div class="zoomer" id="zoomer" role="group" aria-label="ซูมแปลน">
      <button type="button" id="zIn" title="ซูมเข้า (+)" aria-label="ซูมเข้า"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      <button type="button" id="zVal" class="zval" title="กลับเป็น 100%">100%</button>
      <button type="button" id="zOut" title="ซูมออก (−)" aria-label="ซูมออก"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
      <button type="button" id="zFit" class="zfit" title="พอดีหน้าจอ (F)" aria-label="พอดีหน้าจอ"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>
    </div>
    <div class="canvas-empty" id="cEmpty" style="display:none"><div class="box"><h3>เริ่มจากนำเข้าแปลนพื้น</h3>
      <p class="muted">รองรับไฟล์รูป (JPG, PNG) และ PDF หลายหน้า — แต่ละหน้า/ไฟล์จะกลายเป็น 1 ชั้น</p>
      <button class="btn primary" id="emptyImport">＋ นำเข้าแปลนชั้น</button></div></div>`;
  $('#emptyImport').onclick = importFloors;
  $('#zIn').onclick = () => zoomAt(1.25); $('#zOut').onclick = () => zoomAt(0.8); $('#zFit').onclick = fitView;
  $('#zVal').onclick = () => zoomAt((S.fitS || 1) / S.view.s);
  const svg = $('#svg');
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', onUp);
  svg.addEventListener('pointercancel', onUp);
  svg.addEventListener('dblclick', onDbl);
  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('pointermove', contourHover);
  svg.addEventListener('pointerleave', () => { const t = $('#ctTag'); if (t) t.style.display = 'none'; });
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  let last = null;
  new ResizeObserver(() => {
    if (!S || !document.body.contains(c)) return;
    const W = c.clientWidth, H = c.clientHeight;
    if (last && W > 0 && H > 0) { S.view.tx += (W - last.W) / 2; S.view.ty += (H - last.H) / 2; applyView(); }
    if (W > 0 && H > 0) last = { W, H };
  }).observe(c);
}

function renderCanvasBase() {
  const f = curFloor();
  $('#cEmpty').style.display = f ? 'none' : '';
  const img = $('#plan');
  if (f) {
    img.setAttribute('href', S.imgUrl);
    img.setAttribute('width', f.w); img.setAttribute('height', f.h);
    img.style.display = '';
  } else img.style.display = 'none';
  const tag = $('#scaleTag');
  if (f && f.scale) { tag.style.display = ''; tag.textContent = `สเกล: 1 ม. ≈ ${(1 / f.scale).toFixed(1)} px`; }
  else tag.style.display = 'none';
  renderTools();
  renderContour();
  renderPins();
  updateHint();
}

function applyView() {
  const { tx, ty, s } = S.view;
  $('#world').setAttribute('transform', `translate(${tx},${ty}) scale(${s})`);
  updateZoomLabel();
}
function updateZoomLabel() { const z = $('#zVal'); if (z) z.textContent = Math.round(S.view.s * 100 * (S.fitS ? 1 / S.fitS : 1)) + '%'; }

function fitView() {
  const c = $('#canvas');
  if (!c || !S.img) { applyView(); return; }
  const W = c.clientWidth, H = c.clientHeight, pad = 24;
  if (W <= pad * 2 || H <= pad * 2) { S.needFit = true; return; } // canvas hidden (overview) — fit when shown
  const s = Math.min((W - pad * 2) / S.img.w, (H - pad * 2) / S.img.h);
  S.view = { s, tx: (W - S.img.w * s) / 2, ty: (H - S.img.h * s) / 2 };
  S.fitS = s; S.userMoved = false;
  applyView(); renderPins();
}

function zoomAt(factor, sx, sy) {
  const c = $('#canvas');
  if (sx == null) { sx = c.clientWidth / 2; sy = c.clientHeight / 2; }
  const v = S.view;
  const ns = Math.max((S.fitS || 1) * 0.3, Math.min((S.fitS || 1) * 40, v.s * factor));
  const k = ns / v.s;
  v.tx = sx - (sx - v.tx) * k; v.ty = sy - (sy - v.ty) * k; v.s = ns;
  S.userMoved = true;
  applyView(); scheduleRender();
}

let rafPending = false;
function scheduleRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => { rafPending = false; renderPins(); });
}

function toWorld(e) {
  const r = $('#svg').getBoundingClientRect();
  const sx = e.clientX - r.left, sy = e.clientY - r.top;
  return { sx, sy, x: (sx - S.view.tx) / S.view.s, y: (sy - S.view.ty) / S.view.s };
}
const clampPt = (x, y) => [Math.max(0, Math.min(S.img.w, x)), Math.max(0, Math.min(S.img.h, y))];

function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function badge(parent, x, y, text, color, k, square, selectedFlag, over) {
  const fs = 12 * k;
  const w = Math.max(24, 9 + String(text).length * 7.4) * k, hh = 24 * k;
  const g = svgEl('g', { class: 'pin' }, parent);
  if (over) svgEl('rect', { x: x - w / 2 - 5 * k, y: y - hh / 2 - 5 * k, width: w + 10 * k, height: hh + 10 * k, rx: square ? 8 * k : (hh + 10 * k) / 2, fill: 'rgba(255,255,255,.7)', stroke: '#1f3a5f', 'stroke-width': 1.8 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, g);
  if (selectedFlag) svgEl('rect', { x: x - w / 2 - 4 * k, y: y - hh / 2 - 4 * k, width: w + 8 * k, height: hh + 8 * k, rx: square ? 7 * k : (hh + 8 * k) / 2, fill: 'none', stroke: '#1f3a5f', 'stroke-width': 2.5 * k }, g);
  svgEl('rect', { x: x - w / 2, y: y - hh / 2, width: w, height: hh, rx: square ? 5 * k : hh / 2, fill: color, stroke: '#fff', 'stroke-width': 2 * k, style: 'filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.45))' }, g);
  if (S.showLabels) {
    const t = svgEl('text', { x, y: y + fs * 0.36, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: textOn(color), 'font-family': 'Sarabun, sans-serif' }, g);
    t.textContent = text;
  }
  return g;
}

function renderPins() {
  const layer = $('#pins');
  if (!layer || S.mode === 'overview') return;
  if (S.needFit && $('#canvas')?.clientWidth > 48) { S.needFit = false; fitView(); return; }
  layer.innerHTML = '';
  $('#draft').innerHTML = '';
  renderContourTop();
  if (!S.img) return;
  const k = PIN_SCALE / S.view.s;
  if (S.showOther) {
    const other = (isTest() ? S.defects : S.tests).filter(d => d.floorId === S.floorId);
    const og = svgEl('g', { opacity: 0.35, style: 'pointer-events:none' }, layer);
    if (isTest()) drawDefects(og, other, k, false); else drawTests(og, other, k, false);
  }
  const list = floorDefects().sort((a, b) => (a.id === S.selectedId) - (b.id === S.selectedId));
  if (isTest()) drawTests(layer, list, k, true); else drawDefects(layer, list, k, true);
  renderDraft();
}

function drawTests(layer, list, k, interactive) {
  for (const d of list) {
    const [x, y] = d.pts[0];
    const lv = stationLevel(P(), d);
    const col = levelColor(lv);
    const sel = interactive && d.id === S.selectedId;
    const g = svgEl('g', interactive ? { 'data-id': d.id, style: 'cursor:pointer' } : {}, layer);
    const r = 9 * k;
    if (isOverhead(d)) svgEl('circle', { cx: x, cy: y, r: r * 1.95, fill: 'rgba(255,255,255,.7)', stroke: '#1f3a5f', 'stroke-width': 1.8 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, g);
    if (sel) svgEl('rect', { x: x - r - 5 * k, y: y - r - 5 * k, width: 2 * r + 10 * k, height: 2 * r + 10 * k, transform: `rotate(45 ${x} ${y})`, fill: 'none', stroke: '#1f3a5f', 'stroke-width': 2.5 * k }, g);
    svgEl('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, transform: `rotate(45 ${x} ${y})`, fill: col, stroke: lv === 'none' ? '#1f3a5f' : '#fff', 'stroke-width': 2 * k, style: 'filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.45))' }, g);
    if (S.showLabels) {
      const label = stationLabel(d);
      const fs = 11 * k, tw = (String(label).length * 6.6 + 10) * k, th = 17 * k, lx = x + 13 * k, ly = y - 22 * k;
      svgEl('rect', { x: lx, y: ly, width: tw, height: th, rx: 4 * k, fill: '#fff', stroke: col === '#ffffff' ? '#1f3a5f' : col, 'stroke-width': 1.5 * k }, g);
      const t = svgEl('text', { x: lx + tw / 2, y: ly + th * 0.7, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: '#16202c', 'font-family': 'Sarabun, sans-serif' }, g);
      t.textContent = label;
    }
  }
}

function drawDefects(layer, list, k, interactive) {
  // areas first, then lines, then points on top
  const passOf = (d) => d.shape === 'point' ? 'point' : d.shape === 'line' ? 'line' : 'area';
  for (const pass of ['area', 'line', 'point']) {
    for (const d of list) {
      if (passOf(d) !== pass) continue;
      const col = defectColor(P(), d);
      const sel = interactive && d.id === S.selectedId;
      const ghost = interactive && S.reshape?.id === d.id;
      const g = svgEl('g', interactive && !ghost ? { 'data-id': d.id, style: 'cursor:pointer' } : {}, layer);
      if (ghost) { g.setAttribute('opacity', '.35'); g.setAttribute('pointer-events', 'none'); }
      if (pass === 'point') {
        const [x, y] = d.pts[0];
        badge(g, x, y, d.no, col, k, false, sel && !ghost, isOverhead(d));
        continue;
      }
      const ptsAttr = d.pts.map(p => p.join(',')).join(' ');
      if (pass === 'line') {
        svgEl('polyline', { points: ptsAttr, fill: 'none', stroke: 'transparent', 'stroke-width': 16 * k, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g); // easier to tap
        svgEl('polyline', { points: ptsAttr, fill: 'none', stroke: col, 'stroke-width': (sel ? 4.5 : 3.5) * k, 'stroke-dasharray': sel ? `${8 * k} ${4 * k}` : '', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      } else {
        svgEl('polygon', { points: ptsAttr, fill: col, 'fill-opacity': sel ? 0.38 : 0.26,
          stroke: col, 'stroke-width': (sel ? 3 : 2) * k, 'stroke-dasharray': sel ? `${8 * k} ${4 * k}` : '', 'stroke-linejoin': 'round' }, g);
      }
      const [cx, cy] = anchorPt(d);
      badge(g, cx, cy, d.no, col, k, true, sel && !ghost, isOverhead(d));
      if (sel && !ghost && S.tool === 'select') {
        d.pts.forEach((p, i) => svgEl('circle', { cx: p[0], cy: p[1], r: 6 * k, fill: '#fff', stroke: '#1f3a5f', 'stroke-width': 2 * k, 'data-vertex': i, 'data-id': d.id, style: 'cursor:move' }, layer));
      }
    }
  }
}

function renderDraft() {
  const g = $('#draft');
  g.innerHTML = '';
  const k = 1 / S.view.s;
  const col = '#ff5a4e';
  if (S.pending) {
    const pts = S.pending.pts;
    if (pts.length === 1) {
      const [x, y] = pts[0];
      svgEl('circle', { cx: x, cy: y, r: 16 * k, fill: col, 'fill-opacity': .18, stroke: col, 'stroke-width': 2 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, g);
      svgEl('path', { d: `M${x - 10 * k} ${y}H${x + 10 * k}M${x} ${y - 10 * k}V${y + 10 * k}`, stroke: col, 'stroke-width': 2 * k }, g);
    } else svgEl('polygon', { points: pts.map(p => p.join(',')).join(' '), fill: col, 'fill-opacity': .2, stroke: col, 'stroke-width': 2.5 * k, 'stroke-dasharray': `${6 * k} ${4 * k}` }, g);
    positionConfirm();
  }
  const dr = S.draft;
  renderDrawBar();
  if (!dr) return;
  if (dr.kind === 'line' && dr.pts.length) {
    const pts = dr.hover ? [...dr.pts, dr.hover] : dr.pts;
    svgEl('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: col, 'stroke-width': 3 * k, 'stroke-dasharray': `${6 * k} ${4 * k}`, 'stroke-linecap': 'round' }, g);
    dr.pts.forEach((p, i) => svgEl('circle', { cx: p[0], cy: p[1], r: (i === dr.pts.length - 1 ? 7 : 5) * k, fill: i === dr.pts.length - 1 ? col : '#fff', stroke: col, 'stroke-width': 2 * k }, g));
  }
  if (dr.kind === 'area' && dr.pts.length) {
    const pts = dr.hover ? [...dr.pts, dr.hover] : dr.pts;
    svgEl('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: col, 'fill-opacity': .15, stroke: col, 'stroke-width': 2 * k, 'stroke-dasharray': `${6 * k} ${4 * k}` }, g);
    dr.pts.forEach((p, i) => svgEl('circle', { cx: p[0], cy: p[1], r: (i === 0 ? 7 : 5) * k, fill: i === 0 ? col : '#fff', stroke: col, 'stroke-width': 2 * k }, g));
  }
  if (dr.kind === 'rect' && dr.a && dr.b) {
    const [x1, y1] = dr.a, [x2, y2] = dr.b;
    svgEl('rect', { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), fill: col, 'fill-opacity': .15, stroke: col, 'stroke-width': 2 * k }, g);
  }
  if (dr.kind === 'scale' && dr.a) {
    const b = dr.b || dr.hover || dr.a;
    svgEl('line', { x1: dr.a[0], y1: dr.a[1], x2: b[0], y2: b[1], stroke: '#0f766e', 'stroke-width': 3 * k }, g);
    [dr.a, b].forEach(p => svgEl('circle', { cx: p[0], cy: p[1], r: 5 * k, fill: '#0f766e' }, g));
  }
}

// ---------- pointer handling ----------
const ptrs = new Map();
let gesture = null; // {type:'pan'|'move'|'vertex'|'rect'|'pinch', ...}

function onDown(e) {
  if (!S.img) return;
  $('#svg').setPointerCapture(e.pointerId);
  const w = toWorld(e);
  ptrs.set(e.pointerId, { sx: w.sx, sy: w.sy });
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    gesture = { type: 'pinch', d0: Math.hypot(a.sx - b.sx, a.sy - b.sy), s0: S.view.s, tx0: S.view.tx, ty0: S.view.ty, mx: (a.sx + b.sx) / 2, my: (a.sy + b.sy) / 2 };
    return;
  }
  const target = e.target.closest('[data-id]');
  const base = { sx0: w.sx, sy0: w.sy, x0: w.x, y0: w.y, moved: false, tx0: S.view.tx, ty0: S.view.ty };
  if (e.button === 1 || e.button === 2 || spaceDown) { gesture = { type: 'pan', ...base }; return; }
  if (S.tool === 'select' && target && (!canEdit() || S.relocate)) { gesture = { type: 'pan', clickTarget: target, ...base }; return; }
  if (S.tool === 'select' && target) {
    const d = curItems().find(x => x.id === target.dataset.id);
    if (!d) { gesture = { type: 'pan', ...base }; return; }
    if (target.dataset.vertex != null) gesture = { type: 'vertex', d, vi: +target.dataset.vertex, orig: d.pts.map(p => [...p]), ...base };
    else gesture = { type: 'move', d, orig: d.pts.map(p => [...p]), ...base };
    return;
  }
  if (S.tool === 'rect') { S.draft = { kind: 'rect', a: clampPt(w.x, w.y), b: null }; gesture = { type: 'rect', ...base }; return; }
  gesture = { type: 'pan', clickTarget: target, ...base };
}

function onMove(e) {
  if (!S.img) return;
  const w = toWorld(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { sx: w.sx, sy: w.sy });
  if (gesture?.type === 'pinch' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.sx - b.sx, a.sy - b.sy);
    const ns = gesture.s0 * d / gesture.d0, k = ns / gesture.s0;
    const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2;
    S.view.s = ns;
    S.view.tx = mx - (gesture.mx - gesture.tx0) * k;
    S.view.ty = my - (gesture.my - gesture.ty0) * k;
    S.userMoved = true; applyView(); scheduleRender();
    return;
  }
  if (!gesture) {
    if (S.draft && (S.draft.kind === 'area' || S.draft.kind === 'line' || (S.draft.kind === 'scale' && !S.draft.b))) { S.draft.hover = clampPt(w.x, w.y); renderDraft(); }
    return;
  }
  const dx = w.sx - gesture.sx0, dy = w.sy - gesture.sy0;
  if (!gesture.moved && Math.hypot(dx, dy) > 4) gesture.moved = true;
  if (!gesture.moved) return;
  if (gesture.type === 'pan') {
    S.view.tx = gesture.tx0 + dx; S.view.ty = gesture.ty0 + dy; S.userMoved = true;
    $('#canvas').classList.add('panning'); applyView();
  } else if (gesture.type === 'move') {
    const ddx = dx / S.view.s, ddy = dy / S.view.s;
    gesture.d.pts = gesture.orig.map(([x, y]) => clampPt(x + ddx, y + ddy));
    scheduleRender();
  } else if (gesture.type === 'vertex') {
    const d = gesture.d, p = clampPt(w.x, w.y);
    if (d.shape === 'rect') {
      const o = gesture.orig[(gesture.vi + 2) % 4];
      d.pts = rectPts(o, p);
      gesture.vi = d.pts.findIndex(q => q[0] === p[0] && q[1] === p[1]);
      if (gesture.vi < 0) gesture.vi = 0;
    } else d.pts[gesture.vi] = p;
    scheduleRender();
  } else if (gesture.type === 'rect') {
    S.draft.b = clampPt(w.x, w.y); renderDraft();
  }
}

function rectPts(a, b) {
  const x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]), y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
  return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
}

async function onUp(e) {
  ptrs.delete(e.pointerId);
  $('#canvas').classList.remove('panning');
  const g = gesture;
  if (g?.type === 'pinch') { if (ptrs.size === 0) gesture = null; return; }
  gesture = null;
  if (!g || !S.img) return;
  const w = toWorld(e);
  if (g.type === 'move' || g.type === 'vertex') {
    if (g.moved) { if (g.type === 'vertex' && !isTest()) autoSize(g.d); await moved(g.d, g.orig); }
    else select(g.d.id);
    return;
  }
  if (g.type === 'rect') {
    const dr = S.draft; S.draft = null;
    if (dr?.a && dr?.b && Math.abs(dr.a[0] - dr.b[0]) * S.view.s > 6 && Math.abs(dr.a[1] - dr.b[1]) * S.view.s > 6) {
      await place('rect', rectPts(dr.a, dr.b));
    } else renderPins();
    return;
  }
  if (g.type === 'pan' && !g.moved) {
    if (S.pending && S.pending.pts.length > 1) return; // waiting for confirmation of an area
    const p = clampPt(w.x, w.y);
    const inside = w.x >= 0 && w.y >= 0 && w.x <= S.img.w && w.y <= S.img.h;
    if (S.relocate) { if (inside) await relocateTo(p); return; }
    if (S.tool === 'select') {
      if (g.clickTarget) select(g.clickTarget.dataset.id); else select(null);
    } else if (S.tool === 'point') {
      if (!inside) return;
      if (S.pending && S.pending.pts.length === 1) { S.pending.pts = [p]; renderDraft(); return; } // adjust before confirming
      await place('point', [p]);
    } else if (S.tool === 'area') {
      if (!inside) return;
      if (!S.draft) S.draft = { kind: 'area', pts: [] };
      const first = S.draft.pts[0];
      if (first && S.draft.pts.length >= 3 && Math.hypot(first[0] - p[0], first[1] - p[1]) * S.view.s < 12) { await finishArea(); return; }
      S.draft.pts.push(p); renderDraft();
    } else if (S.tool === 'line') {
      if (!inside) return;
      if (!S.draft) S.draft = { kind: 'line', pts: [] };
      const last = S.draft.pts[S.draft.pts.length - 1];
      if (last && S.draft.pts.length >= 2 && Math.hypot(last[0] - p[0], last[1] - p[1]) * S.view.s < 12) { await finishLine(); return; }
      S.draft.pts.push(p); renderDraft();
    } else if (S.tool === 'scale') {
      if (!inside) return;
      if (!S.draft || S.draft.b) S.draft = { kind: 'scale', a: p };
      else { S.draft.b = p; renderDraft(); await finishScale(); }
      renderDraft();
    }
  }
}

function onDbl(e) {
  if (S.tool === 'area' && S.draft?.pts?.length >= 3) { e.preventDefault(); finishArea(true); }
  if (S.tool === 'line' && S.draft?.pts?.length >= 2) { e.preventDefault(); finishLine(true); }
}

async function finishLine(fromDbl = false) {
  const dr = S.draft;
  if (!dr || dr.kind !== 'line' || dr.pts.length < 2) return;
  let pts = dr.pts;
  if (fromDbl) pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) * S.view.s > 3);
  S.draft = null;
  if (pts.length < 2) { renderPins(); return; }
  await place('line', pts);
}

// floating ✓ / ↶ / ✕ while drawing a line or an area (touch screens have no Enter key)
function renderDrawBar() {
  const c = $('#canvas'); if (!c) return;
  let bar = $('#drawBar');
  const dr = S.draft;
  const show = dr && (dr.kind === 'line' || dr.kind === 'area') && dr.pts.length > 0;
  if (!show) { bar?.remove(); return; }
  if (!bar) {
    bar = h(`<div class="draw-bar" id="drawBar"><span class="db-txt"></span><button class="btn sm primary" data-done>✓ เสร็จ</button><button class="btn sm" data-back title="ลบจุดล่าสุด">↶</button><button class="btn sm" data-cancel title="ยกเลิก">✕</button></div>`);
    bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    $('[data-done]', bar).onclick = () => (S.draft?.kind === 'line' ? finishLine() : finishArea());
    $('[data-back]', bar).onclick = () => { S.draft?.pts.pop(); if (S.draft && !S.draft.pts.length) S.draft = null; renderDraft(); };
    $('[data-cancel]', bar).onclick = () => { S.draft = null; renderPins(); };
    c.appendChild(bar);
  }
  const need = dr.kind === 'line' ? 2 : 3, n = dr.pts.length;
  $('.db-txt', bar).textContent = n < need ? `${dr.kind === 'line' ? 'เส้น' : 'พื้นที่'}: ${n}/${need} จุดขั้นต่ำ` : `${dr.kind === 'line' ? 'เส้น' : 'พื้นที่'}: ${n} จุด`;
  $('[data-done]', bar).disabled = n < need;
}

async function finishArea(fromDbl = false) {
  const dr = S.draft;
  if (!dr || dr.pts.length < 3) return;
  let pts = dr.pts;
  // a double-click also adds a duplicate last point via the two clicks: drop near-duplicates
  if (fromDbl) pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) * S.view.s > 3);
  S.draft = null;
  if (pts.length < 3) { renderPins(); return; }
  await place('area', pts);
}

async function finishScale() {
  const { a, b } = S.draft;
  const px = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const v = await promptBox('ตั้งสเกลแปลน', '', { label: `ระยะจริงของเส้นที่วาด (เมตร) — ยาว ${px.toFixed(0)} px บนแปลน`, placeholder: 'เช่น 8.00' });
  S.draft = null;
  const m = parseFloat(String(v || '').replace(/,/g, ''));
  if (m > 0 && px > 0) {
    const f = curFloor();
    f.scale = m / px;
    await db.put('floors', f);
    toast(`ตั้งสเกล “${f.name}” แล้ว — พื้นที่ที่วาดจะคำนวณ ตร.ม. ให้อัตโนมัติ`, 'ok', 3500);
    renderCanvasBase(); renderRight(true);
    setTool('select');
  } else renderPins();
}

function onWheel(e) {
  if (!S.img) return;
  e.preventDefault();
  const w = toWorld(e);
  const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
  zoomAt(f, w.sx, w.sy);
}

let spaceDown = false;
function onKey(e) {
  if (!S || !document.body.contains($('#canvas'))) { document.removeEventListener('keydown', onKey); return; }
  if (document.querySelector('.modal-back, .report-view, .ct-ed')) return;
  if (S.mode === 'overview') return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (S.pending && !typing) {
    if (e.key === 'Enter') { e.preventDefault(); S.pending.resolve(true); return; }
    if (e.key === 'Escape') { S.pending.resolve(false); return; }
  }
  if (e.key === 'Escape') {
    if (typing) { document.activeElement.blur(); return; }
    if (S.relocate) { cancelRelocate(); return; }
    if (S.draft) { S.draft = null; renderPins(); return; }
    if (S.reshape) { S.reshape = null; setTool('select'); toast('ยกเลิกการเปลี่ยนรูปแบบ'); return; }
    if (S.tool !== 'select') { setTool('select'); return; }
    select(null); return;
  }
  if (typing) return;
  if (!canEdit() && !['f', 'l', 'g', '+', '=', '-', ' ', '[', 'pageup', 'pagedown'].includes(e.key.toLowerCase())) return;
  if (e.key === ' ') { spaceDown = true; e.preventDefault(); window.addEventListener('keyup', (ev) => { if (ev.key === ' ') spaceDown = false; }, { once: true }); return; }
  if (S.draft?.kind === 'line') {
    if (e.key === 'Enter') { finishLine(); return; }
    if (e.key === 'Backspace') { S.draft.pts.pop(); renderDraft(); e.preventDefault(); return; }
  }
  if (S.draft?.kind === 'area') {
    if (e.key === 'Enter') { finishArea(); return; }
    if (e.key === 'Backspace') { S.draft.pts.pop(); renderDraft(); e.preventDefault(); return; }
  }
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'k') toggleConfirm();
  else if (k === 'u') toggleOverhead();
  else if (k === 'o') toggleOther();
  else if (k === 't' && isTest()) $('#tSet')?.click();
  else if (k === 'v') setTool('select');
  else if (k === 'p') setTool('point');
  else if (k === 'i' && !isTest()) setTool('line');
  else if (k === 'a') setTool('area');
  else if (k === 'r') setTool('rect');
  else if (k === 's') setTool('scale');
  else if (k === 'c' && !isTest()) { S.copyPrev = !S.copyPrev; renderTools(); }
  else if (k === 'l') { S.showLabels = !S.showLabels; renderTools(); renderPins(); }
  else if (k === 'g') toggleContour();
  else if (k === '[') toggleLeft();
  else if (k === ']') { if (winState().right === 'off') { setRightMini(false); setWin({ right: 'on' }); } else setRightMini(!rightMini()); }
  else if (e.key === 'PageUp') { e.preventDefault(); stepFloor(-1); }
  else if (e.key === 'PageDown') { e.preventDefault(); stepFloor(1); }
  else if (k === 'f') fitView();
  else if (k === '+' || k === '=') zoomAt(1.25);
  else if (k === '-') zoomAt(0.8);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) deleteDefect(selected());
}

function centerOn(d) {
  if (!S.img) return;
  const c = $('#canvas');
  const [x, y] = anchorPt(d);
  S.view.tx = c.clientWidth / 2 - x * S.view.s;
  S.view.ty = c.clientHeight / 2 - y * S.view.s;
  S.userMoved = true;
  applyView(); renderPins();
}

// ===================================================================== placing (with optional confirmation)
function cancelPending() { if (S?.pending) S.pending.resolve(false); }
function positionConfirm() {
  const box = $('#placeConfirm');
  if (!box || !S.pending) return;
  const pts = S.pending.pts;
  const [x, y] = pts.length === 1 ? pts[0] : centroid(pts);
  const c = $('#canvas');
  let sx = x * S.view.s + S.view.tx, sy = y * S.view.s + S.view.ty;
  sx = Math.max(110, Math.min(c.clientWidth - 110, sx)); sy = Math.max(10, Math.min(c.clientHeight - 70, sy + 26));
  box.style.left = sx + 'px'; box.style.top = sy + 'px';
}
function confirmPlace(pts) {
  if (!S.confirm) return Promise.resolve(pts);
  cancelPending();
  return new Promise((resolve) => {
    const box = h(`<div class="place-confirm" id="placeConfirm"><span>${isTest() ? 'ปักจุดทดสอบตรงนี้?' : 'ปักตำแหน่งตรงนี้?'}</span>
      <button class="btn sm primary" data-ok>✓ ยืนยัน</button><button class="btn sm" data-no>✕</button></div>`);
    $('#canvas').appendChild(box);
    const done = (v) => { if (!S.pending) return; const final = S.pending.pts; S.pending = null; box.remove(); renderDraft(); resolve(v ? final : null); };
    S.pending = { pts, resolve: done };
    $('[data-ok]', box).onclick = () => done(true);
    $('[data-no]', box).onclick = () => done(false);
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    renderDraft();
  });
}
async function place(shape, pts) {
  if (!canEdit()) return;
  const ok = await confirmPlace(pts);
  if (!ok) { renderPins(); return; }
  pts = ok; // the point may have been moved before confirming
  if (S.reshape && !isTest()) { await applyReshape(shape, pts); return; }
  if (isTest()) await createTest(pts.length === 1 ? pts : [centroid(pts)]);
  else await createDefect(shape, pts);
}

async function createTest(pts) {
  const p = P();
  const ids = (settingsOf(p).lastSet || ['upv']).filter(id => typeDef(p, id));
  const createdBy = await whoAmI();
  const tests = {}, codes = {};
  ids.forEach(id => { tests[id] = {}; codes[id] = nextCode(p, S.tests, typePrefix(p, id), Object.values(codes)); });
  const d = { id: uid(), projectId: p.id, floorId: S.floorId, layer: 'test', shape: 'point', pts,
    code: codes[ids[0]], codes, role: '', element: '', place: '', tests, photoIds: [], createdAt: Date.now(), createdBy };
  if (S.overhead) d.pos = 'above';
  if (S.ctPrevSet && ids.includes(CT_TEST)) { settingsOf(p).lastSet = S.ctPrevSet; S.ctPrevSet = null; }
  await db.put('defects', d);
  S.tests.push(d);
  await touch(p);
  S.selectedId = d.id;
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// ===================================================================== defects
async function createDefect(shape, pts) {
  if (!canEdit()) return;
  const p = P();
  const prev = S.defects.find(d => d.id === S.lastCreatedId) || selected();
  const createdBy = await whoAmI();
  const d = {
    id: uid(), projectId: p.id, floorId: S.floorId,
    no: suggestNo(p, S.defects), shape, pts,
    type: p.defaultType || 'structural', data: {}, photoIds: [], createdAt: Date.now(), createdBy,
  };
  if (S.copyPrev && prev) { d.type = prev.type; d.data = JSON.parse(JSON.stringify(prev.data || {})); }
  if (S.overhead && canOverhead(d)) d.pos = 'above';
  autoSize(d);
  await db.put('defects', d);
  S.defects.push(d);
  S.lastCreatedId = d.id;
  await touch(p);
  S.selectedId = d.id;
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// area drawn on a scaled plan → size field in ตร.ม. (kept editable; stops following the shape once edited by hand)
function autoSize(d) {
  const sf = fieldByRole(tplOf(d), 'size');
  if (d.shape === 'point') { // a point has no size from the plan: clear a value that was only following the old shape
    if (sf && d.sizeAuto && d.data?.[sf.key]) { d.data[sf.key] = ''; d.sizeAuto = false; return true; }
    return false;
  }
  const floor = S.floors.find(f => f.id === d.floorId);
  const a = floor ? (d.shape === 'line' ? defectLenM(floor, d) : defectAreaM2(floor, d)) : null;
  if (a == null || !sf) return false;
  const cur = d.data?.[sf.key] || '';
  if (cur && !d.sizeAuto) return false;
  const next = fmtQty(a, d.shape === 'line' ? 'ม.' : 'ตร.ม.');
  if (cur === next) return false;
  d.data = d.data || {}; d.data[sf.key] = next; d.sizeAuto = true;
  return true;
}

// ---------------------------------------------------------------- change a defect's shape (point ⇄ line ⇄ area ⇄ rect)
// the new shape is drawn freely anywhere (the old one stays faint as a reference); number, details, photos and size rule carry over
const SHAPE_NAME = { point: 'จุด', line: 'เส้น', area: 'พื้นที่', rect: 'สี่เหลี่ยม' };
const RESHAPE_HOW = { point: 'แตะวางจุด', line: 'วาดเส้น', area: 'วาดพื้นที่', rect: 'ลากสี่เหลี่ยม' };
function startReshape(d, to) {
  if (!canEdit() || isTest() || d.shape === to) return;
  setTool(to);
  S.reshape = { id: d.id, to };
  renderPins(); updateHint();
}
async function applyReshape(shape, pts) {
  const d = S.defects.find(x => x.id === S.reshape?.id);
  S.reshape = null;
  if (!d) { setTool('select'); return; }
  const before = { shape: d.shape, pts: d.pts.map(q => [...q]), data: JSON.parse(JSON.stringify(d.data || {})), sizeAuto: d.sizeAuto };
  d.shape = shape; d.pts = pts;
  autoSize(d);
  await db.put('defects', d); await touch(P());
  S.selectedId = d.id; S.lastCreatedId = d.id;
  setTool('select');
  renderList(); renderPins(); renderRight();
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('<div id="toasts"></div>'); document.body.appendChild(wrap); }
  const t = h(`<div class="toast ok has-action">เปลี่ยนจุดที่ ${esc(d.no)} จาก${SHAPE_NAME[before.shape]}เป็น${SHAPE_NAME[shape]}แล้ว <button class="btn sm" style="margin-left:8px">ย้อนกลับ</button></div>`);
  wrap.appendChild(t);
  $('button', t).onclick = async () => {
    t.remove();
    if (!canEdit()) return;
    d.shape = before.shape; d.pts = before.pts; d.data = before.data; d.sizeAuto = before.sizeAuto;
    await db.put('defects', d); await touch(P());
    renderList(); renderPins(); renderRight(true);
    toast('ย้อนกลับรูปแบบเดิมแล้ว', 'ok');
  };
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 8000);
}

// ---------------------------------------------------------------- move a placed pin
// tap-to-move: pick "ย้ายตำแหน่ง" then tap the new spot (areas are shifted so their centre lands there)
function startRelocate(d) {
  if (!canEdit()) return;
  if (S.tool !== 'select') setTool('select');
  S.relocate = { id: d.id };
  showRelocateHint();
  toast(`แตะตำแหน่งใหม่ของ${isTest() ? 'จุด ' + stationLabel(d) : 'จุดที่ ' + d.no} บนแปลน • Esc เพื่อยกเลิก`, 'info', 3500);
}
function showRelocateHint() {
  const hint = $('#cHint');
  if (!hint) return;
  if (!S.relocate) { updateHint(); return; }
  const d = curItems().find(x => x.id === S.relocate.id);
  hint.textContent = `✥ ย้ายตำแหน่ง${d ? (isTest() ? ' ' + stationLabel(d) : ' จุดที่ ' + d.no) : ''}: แตะจุดใหม่บนแปลน  •  Esc ยกเลิก`;
  hint.style.display = '';
}
function cancelRelocate() { S.relocate = null; showRelocateHint(); }
async function relocateTo(p) {
  const d = curItems().find(x => x.id === S.relocate?.id);
  S.relocate = null;
  if (!d) { updateHint(); return; }
  const before = d.pts.map(q => [...q]);
  const c = anchorPt(d);
  const dx = p[0] - c[0], dy = p[1] - c[1];
  d.pts = d.pts.map(([x, y]) => clampPt(x + dx, y + dy));
  await moved(d, before);
  updateHint();
}
// after any move: save, redraw and offer undo
async function moved(d, before) {
  await db.put('defects', d); await touch(P());
  S.lastMove = { id: d.id, pts: before };
  S.selectedId = d.id;
  renderList(); renderPins(); renderRight(true);
  undoToast(d);
}
function undoToast(d) {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('<div id="toasts"></div>'); document.body.appendChild(wrap); }
  const t = h(`<div class="toast ok has-action">ย้ายตำแหน่ง${isTest() ? ' ' + esc(stationLabel(d)) : 'จุดที่ ' + esc(d.no)} แล้ว <button class="btn sm" style="margin-left:8px">ย้อนกลับ</button></div>`);
  wrap.appendChild(t);
  $('button', t).onclick = async () => { t.remove(); await undoMove(); };
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 6000);
}
async function undoMove() {
  const m = S.lastMove; S.lastMove = null;
  const d = m && curItems().find(x => x.id === m.id);
  if (!d || !canEdit()) return;
  d.pts = m.pts;
  if (!isTest()) autoSize(d);
  await db.put('defects', d); await touch(P());
  renderList(); renderPins(); renderRight(true);
  toast('ย้อนกลับตำแหน่งเดิมแล้ว', 'ok');
}

// move a pin or test station to another floor, keeping its position on the plan (scaled to that plan's size)
function changeFloor(d, anchor) {
  if (!canEdit()) return;
  const floor = S.floors.find(f => f.id === d.floorId);
  const others = S.floors.filter(f => f.id !== d.floorId);
  if (!others.length) { toast('ยังไม่มีชั้นอื่น'); return; }
  dropdown(anchor, others.map(f => ({ label: f.name, fn: async () => {
    const sx = f.w / floor.w, sy = f.h / floor.h;
    d.pts = d.pts.map(([x, y]) => [x * sx, y * sy]); d.floorId = f.id;
    await db.put('defects', d); await touch(P()); await selectFloor(f.id); S.selectedId = d.id; refreshAll();
    toast(`ย้าย${isTest() ? ' ' + stationLabel(d) : 'จุดที่ ' + d.no} ไป “${f.name}” แล้ว (ตำแหน่งบนแปลนเท่าเดิม)`, 'ok');
  } })));
}

function select(id) {
  S.selectedId = id;
  if (id) S.lastCreatedId = id;
  renderList(); renderPins(); renderRight();
}

async function deleteDefect(d) {
  if (!canEdit()) return;
  if (!(await confirmBox(d.layer === 'test' ? `ลบจุดทดสอบ ${stationLabel(d)} พร้อมค่าที่บันทึกไว้?` : `ลบจุดที่ ${d.no}?`, { ok: 'ลบ', danger: true }))) return;
  for (const ph of d.photoIds || []) { forgetUrl(ph); await db.delBlob(ph); }
  await db.del('defects', d.id);
  S.defects = S.defects.filter(x => x.id !== d.id);
  S.tests = S.tests.filter(x => x.id !== d.id);
  if (S.selectedId === d.id) S.selectedId = null;
  await touch(P());
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

export function defectLenM(floor, d) {
  if (!floor?.scale || d.shape !== 'line') return null;
  return polyLen(d.pts) * floor.scale;
}
export function defectAreaM2(floor, d) {
  if (!floor?.scale || !isPoly(d)) return null;
  return polyArea(d.pts) * floor.scale * floor.scale;
}
export function rectDims(floor, d) {
  if (!floor?.scale || d.shape !== 'rect') return null;
  const xs = d.pts.map(p => p[0]), ys = d.pts.map(p => p[1]);
  return [(Math.max(...xs) - Math.min(...xs)) * floor.scale, (Math.max(...ys) - Math.min(...ys)) * floor.scale];
}

// ===================================================================== right panel
const saveSel = debounce(async (d) => { if (!sync.canEdit()) return; await db.put('defects', d); touch(P()); }, 350);

function renderRight(keepScroll = false) {
  renderRightInner(keepScroll);
  const box = $('#right'); if (!box || box.classList.contains('closed')) return;
  const d = selected();
  const tab = h(`<button class="rtab" title="แสดงรายละเอียด ( ] )">◀ รายละเอียด ${esc(d ? (d.layer === 'test' ? stationLabel(d) : d.no) : '')}</button>`);
  tab.onclick = () => setRightMini(false);
  const fold = h('<button class="rfold" title="ย่อแผงรายละเอียด ( ] )" aria-label="ย่อแผงรายละเอียด">▶</button>');
  fold.onclick = () => setRightMini(true);
  box.prepend(fold); box.prepend(tab);
}
function renderRightInner(keepScroll = false) {
  const box = $('#right');
  const d = selected();
  if (!d) { box.classList.add('closed'); box.innerHTML = ''; return; }
  const scroll = keepScroll ? $('.rbody', box)?.scrollTop : 0;
  box.classList.remove('closed');
  if (d.layer === 'test') {
    box.innerHTML = '';
    buildTestPanel(box, {
      project: P(), station: d, floor: S.floors.find(f => f.id === d.floorId), editable: canEdit(), stations: S.tests,
      onSave: async (st) => { if (!canEdit()) return; await db.put('defects', st); touch(P()); },
      onDelete: (st) => deleteDefect(st),
      onClose: () => select(null),
      onCodeChange: () => { renderList(); renderPins(); updateHint(); },
      onPhotos: () => { renderPhotos(d); renderList(); renderPins(); },
      onContour: (st, id, mode) => { const f = S.floors.find(x => x.id === st.floorId); if (!f) return; const src = pinSource(f, st, st.codes?.[id] || st.code); if (mode === 'refs') contourRefsDialog(src); else openContour(src); },
    });
    mountPosSeg(box, d, $('#roleSeg', box)?.closest('.fld'));
    const delBtn = $('#rDel', box);
    if (delBtn) { const rb = h('<button class="btn sm edit-only" id="rMove" title="ย้ายจุดนี้ไปอยู่ชั้นอื่น ตำแหน่งบนแปลนเท่าเดิม">เปลี่ยนชั้น</button>'); delBtn.after(rb); rb.onclick = (e) => changeFloor(d, e.currentTarget); }
    renderPhotos(d);
    if (scroll) $('.rbody', box).scrollTop = scroll;
    return;
  }
  const p = P();
  const tpl = tplOf(d);
  const floor = S.floors.find(f => f.id === d.floorId);
  const auto = p.numbering === 'auto';
  const shapeTxt = { point: 'จุด', line: 'เส้น', area: 'พื้นที่ (หลายเหลี่ยม)', rect: 'พื้นที่ (สี่เหลี่ยม)' }[d.shape];
  const len = defectLenM(floor, d);
  const area = defectAreaM2(floor, d);
  const dims = rectDims(floor, d);

  box.innerHTML = '';
  const el = h(`<div style="display:contents">
    <div class="rhead"><h4>รายละเอียดความเสียหาย</h4><button class="icon-btn" id="rClose" title="ปิด (Esc)">✕</button></div>
    <div class="rbody">
      <div class="fld" id="noWrap"><span>ลำดับที่ ${auto ? '(รันอัตโนมัติ — แก้เลขได้)' : ''}</span>
        <div class="num-input"><input type="text" id="fNo" value="${esc(d.no)}" ${canEdit() ? '' : 'readonly'}>
        <span class="hint">${esc(shapeTxt)} • ${esc(floor?.name || '')}</span></div>
        <span class="err" id="noErr"></span></div>
      ${area != null ? `<div class="area-line">พื้นที่จากแปลน ≈ <b>${area.toFixed(2)} ตร.ม.</b>${dims ? ` (${dims[0].toFixed(2)} × ${dims[1].toFixed(2)} ม.)` : ''}
        <button class="btn sm ghost" id="useArea" style="padding:0 6px">ใส่ในช่องขนาด</button></div>` :
        len != null ? `<div class="area-line">ความยาวจากแปลน ≈ <b>${len.toFixed(2)} ม.</b> <button class="btn sm ghost" id="useLen" style="padding:0 6px">ใส่ในช่องขนาด</button></div>` :
        (d.shape !== 'point' && !floor?.scale ? `<div class="area-line">ตั้งสเกลแปลนก่อน เพื่อให้คำนวณ${d.shape === 'line' ? 'ความยาว (ม.)' : ' ตร.ม.'} อัตโนมัติ</div>` : '')}
      ${canEdit() ? `<div class="fld reshape"><span>รูปแบบบนแปลน <small class="hint">— เลือกแบบใหม่แล้ววาดได้ทุกที่ ข้อมูลย้ายตามครบ</small></span>
        <div class="seg shape-seg">${['point', 'line', 'area', 'rect'].map(t => `<button data-reshape="${t}" class="${d.shape === t ? 'on' : ''}" title="${d.shape === t ? 'รูปแบบปัจจุบัน' : 'เปลี่ยนเป็น' + SHAPE_NAME[t]}">${ICON[t]}<span>${SHAPE_NAME[t]}</span></button>`).join('')}</div></div>` : ''}
      <div class="fld"><span>ประเภทการตรวจสอบ</span>
        <div class="seg">${Object.keys(TYPE_LABELS).map(t => `<button data-type="${t}" class="${d.type === t ? 'on' : ''}">${TYPE_LABELS[t]}</button>`).join('')}</div></div>
      <div id="fields"></div>
      <div class="sec-title">ภาพประกอบ</div>
      <div class="photos" id="photos"></div>
      <p class="hint" style="margin-top:6px">รูปแรกจะใช้เป็นรูปหลักในรายงาน • คลิกเพื่อขยาย</p>
    </div>
    <div class="rfoot">
      <button class="btn sm danger edit-only" id="rDel">ลบจุดนี้</button>
      <button class="btn sm edit-only" id="rRelocate" title="เลือกแล้วแตะตำแหน่งใหม่บนแปลน (หรือลากหมุดด้วยเครื่องมือ เลือก/เลื่อน)">✥ ย้ายตำแหน่ง</button>
      <button class="btn sm edit-only" id="rMove" title="ย้ายจุดนี้ไปอยู่ชั้นอื่น">เปลี่ยนชั้น</button>
      <span class="spacer"></span>
      <button class="btn sm edit-only" id="rCopyPrev" title="คัดลอกรายละเอียดจากจุดอื่น">คัดลอกจาก…</button>
      <button class="btn sm primary" id="rDone">${canEdit() ? 'เสร็จ' : 'ปิด'}</button>
    </div></div>`);
  box.appendChild(el);
  $('#rClose').onclick = $('#rDone').onclick = () => select(null);
  $('#rDel').onclick = () => deleteDefect(d);
  $('#rRelocate').onclick = () => startRelocate(d);
  $('#rMove').onclick = (e) => changeFloor(d, e.currentTarget);
  $('#rCopyPrev').onclick = async () => {
    const no = await promptBox('คัดลอกรายละเอียดจากจุดอื่น', '', { label: 'เลขลำดับของจุดต้นทาง (ไม่คัดลอกรูป)' });
    if (!no) return;
    const src = S.defects.find(x => x.id !== d.id && String(x.no).trim().toLowerCase() === no.toLowerCase());
    if (!src) { toast('ไม่พบเลขลำดับนี้', 'error'); return; }
    d.type = src.type; d.data = JSON.parse(JSON.stringify(src.data || {}));
    await db.put('defects', d); renderRight(); renderList(); renderPins();
  };
  $$('[data-reshape]', box).forEach(b => b.onclick = () => startReshape(d, b.dataset.reshape));
  if ($('#useLen')) $('#useLen').onclick = () => {
    const sf = fieldByRole(tpl, 'size');
    if (!sf) return;
    d.data[sf.key] = fmtQty(len, 'ม.'); d.sizeAuto = true;
    saveSel(d); renderRight(true);
  };
  if ($('#useArea')) $('#useArea').onclick = () => {
    const sf = fieldByRole(tpl, 'size');
    if (!sf) return;
    d.data[sf.key] = fmtQty(area, 'ตร.ม.'); d.sizeAuto = true;
    saveSel(d); renderRight(true);
  };
  $$('[data-type]', box).forEach(b => b.onclick = () => {
    if (d.type === b.dataset.type) return;
    d.type = b.dataset.type; saveSel(d); renderRight(); renderList(); renderPins();
  });

  // number
  const noIn = $('#fNo');
  // duplicates are allowed (e.g. a replacement pin takes the number of a deleted one) — warned, not blocked
  const noWarn = () => { const dup = isDuplicateNo(S.defects, d.no, d.id); $('#noErr').textContent = dup ? `เลข “${d.no}” ซ้ำกับจุดอื่น — บันทึกได้ แก้ภายหลังได้` : ''; $('#noErr').classList.toggle('warn', dup); };
  if (canEdit()) {
    noIn.oninput = () => {
      const v = noIn.value.trim();
      if (!v) { $('#noErr').textContent = 'กรุณาใส่เลขลำดับ'; $('#noErr').classList.remove('warn'); $('#noWrap').classList.add('invalid'); return; }
      $('#noWrap').classList.remove('invalid');
      d.no = v; saveSel(d); renderList(); renderPins(); updateHint(); noWarn();
    };
    noIn.onblur = () => { if (!noIn.value.trim()) { noIn.value = d.no; $('#noWrap').classList.remove('invalid'); noWarn(); } };
  }
  noWarn();

  if (canOverhead(d)) mountPosSeg(box, d, $('[data-type]', box)?.closest('.fld'));
  renderFields($('#fields'), d, tpl);
  renderPhotos(d);
  if (!canEdit()) $$('input, select, textarea, .seg button, #useArea, .listed button, #fields .btn', $('.rbody', box)).forEach(x => { x.disabled = true; });
  if (scroll) $('.rbody', box).scrollTop = scroll;
}

// "in the floor" vs "overhead (structure of the floor above)" picker, inserted after `after`
function mountPosSeg(box, d, after) {
  if (!after) return;
  const found = S.floors.find(f => f.id === d.floorId);
  const up = upperFloor(S.floors, found);
  const el = h(`<div class="fld"><span>ตำแหน่งที่พบ</span>
    <div class="seg" id="posSeg"><button data-pos="" class="${d.pos !== 'above' ? 'on' : ''}">ในพื้นที่ชั้น</button><button data-pos="above" class="${d.pos === 'above' ? 'on' : ''}">⬆ เหนือศีรษะ</button></div>
    ${d.pos === 'above' ? `<span class="hint">${up ? `ท้องพื้น/ท้องคาน = ${esc(joinName('โครงสร้าง', up.name))} • ${esc(joinName('ในรายงานแสดงที่', overheadView(P()) === 'structure' ? up.name : (found?.name || 'ชั้นที่พบ')))} (ตั้งค่าได้ที่ “แก้ไขข้อมูลโครงการ”)` : '⚠ ชั้นนี้ยังไม่มีชั้นด้านบนในโครงการ — จะแสดงในชั้นที่พบ'}</span>` : ''}</div>`);
  after.after(el);
  $$('[data-pos]', el).forEach(b => b.onclick = async () => {
    if (!canEdit()) return;
    const v = b.dataset.pos;
    if ((d.pos || '') === v) return;
    if (v) d.pos = v; else delete d.pos;
    await db.put('defects', d); touch(P());
    renderRight(true); renderList(); renderPins();
  });
  if (!canEdit()) $$('button', el).forEach(x => { x.disabled = true; });
}

function renderFields(box, d, tpl) {
  d.data = d.data || {};
  const changed = (redraw) => { saveSel(d); if (redraw) { renderList(); renderPins(); } };
  let lastSec = null;
  for (const f of tpl.fields) {
    if (f.hidden) continue;
    const v = d.data[f.key];
    let el;
    const lab = `<span>${esc(f.label)}</span>`;
    const isCore = ['element', 'title', 'severity'].includes(f.role);
    if (f.kind === 'select') {
      el = h(`<label class="fld">${lab}<select><option value="">— เลือก —</option>${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        ${v && !f.options.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select></label>`);
      $('select', el).onchange = (e) => { d.data[f.key] = e.target.value; changed(isCore || f.role === 'urgency'); };
    } else if (f.kind === 'severity') {
      el = h(`<div class="fld">${lab}<div class="sev-pick">${f.options.map(o => `<label class="chip ${o.label === v ? 'on' : ''}"><input type="radio" name="sev_${f.key}" value="${esc(o.label)}" ${o.label === v ? 'checked' : ''}><span class="dot" style="background:${o.color}"></span>${esc(o.label)}</label>`).join('')}</div></div>`);
      $$('input', el).forEach(inp => inp.onchange = () => {
        d.data[f.key] = inp.value; $$('.chip', el).forEach(c => c.classList.toggle('on', $('input', c).checked)); changed(true);
      });
      $$('.chip', el).forEach(c => c.addEventListener('click', (e) => {
        const inp = $('input', c);
        if (inp.checked && d.data[f.key] === inp.value) { e.preventDefault(); inp.checked = false; d.data[f.key] = ''; c.classList.remove('on'); changed(true); }
      }));
    } else if (f.kind === 'choice' || f.kind === 'checks') {
      const arr = f.kind === 'checks' ? (Array.isArray(v) ? v : []) : [v];
      el = h(`<div class="fld">${lab}<div class="checks">${f.options.map(o => `<label class="chip ${arr.includes(o) ? 'on' : ''}"><input type="checkbox" value="${esc(o)}" ${arr.includes(o) ? 'checked' : ''}>${f.kind === 'checks' ? (arr.includes(o) ? '☑' : '☐') : (arr.includes(o) ? '◉' : '○')} ${esc(o)}</label>`).join('')}</div></div>`);
      $$('input', el).forEach(inp => inp.onchange = () => {
        if (f.kind === 'checks') {
          const cur = new Set(Array.isArray(d.data[f.key]) ? d.data[f.key] : []);
          inp.checked ? cur.add(inp.value) : cur.delete(inp.value);
          d.data[f.key] = f.options.filter(o => cur.has(o)).concat([...cur].filter(o => !f.options.includes(o)));
        } else d.data[f.key] = inp.checked ? inp.value : '';
        changed(true);
        const nb = h('<div></div>'); el.replaceWith(nb); // re-render this field only
        const tmp = h('<div></div>'); renderFields(tmp, d, { fields: [f] }); nb.replaceWith(tmp.firstElementChild);
      });
    } else if (f.role === 'size' && (f.kind === 'text' || f.kind === 'qty')) {
      // number + unit (ตร.ม. / ม.); stored as text "0.45 ตร.ม."
      const q = parseQty(v);
      let unit = q.u || 'ตร.ม.';
      const legacy = q.raw && q.v == null ? q.raw : '';
      el = h(`<div class="fld">${lab}<div class="qty-row"><input type="text" inputmode="decimal" data-kp="1" class="qty-num" value="${q.v != null ? +q.v.toFixed(2) : ''}" placeholder="0.00">
        <div class="seg qty-unit">${QTY_UNITS.map(u => `<button type="button" data-u="${u}" class="${u === unit ? 'on' : ''}">${u}</button>`).join('')}</div></div>
        ${legacy ? `<span class="hint">ค่าเดิมที่พิมพ์ไว้: “${esc(legacy)}” — กรอกตัวเลขใหม่เพื่อแทนที่</span>` : ''}
        ${d.sizeAuto ? '<span class="hint">ค่าจากพื้นที่ที่วาดบนแปลน — แก้ตัวเลขได้ตามดุลยพินิจ</span>' : ''}
        <span class="hint qty-repair"></span></div>`);
      const inp = $('input', el);
      const repairHint = () => {
        const n = parseFloat(inp.value);
        $('.qty-repair', el).textContent = isFinite(n) && n > 0 && n < 1 ? `คิดงานซ่อม ${repairQty(n)} ${unit} (น้อยกว่า 1 คิดเป็น 1 ต่อตำแหน่ง)` : '';
      };
      const save = () => {
        const t = inp.value.trim(), n = parseFloat(t.replace(/,/g, ''));
        if (!t) d.data[f.key] = '';
        else if (isFinite(n)) d.data[f.key] = fmtQty(n, unit);
        repairHint(); changed(false);
      };
      inp.oninput = () => { inp.value = inp.value.replace(/[^\d.,]/g, ''); delete d.sizeAuto; save(); };
      $$('[data-u]', el).forEach(b => b.onclick = () => { unit = b.dataset.u; $$('[data-u]', el).forEach(x => x.classList.toggle('on', x === b)); if (inp.value.trim()) { delete d.sizeAuto; save(); } else repairHint(); });
      repairHint();
    } else if (f.kind === 'text') {
      const dl = f.role === 'title' ? titleSuggestions(d, f) : (f.suggestions || []);
      const lid = 'dl_' + f.key;
      el = h(`<label class="fld">${lab}<input type="text" value="${esc(v || '')}" ${dl.length ? `list="${lid}"` : ''}>${dl.length ? `<datalist id="${lid}">${dl.map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : ''}
        ${f.role === 'title' ? '<span class="hint">จุดที่มีหัวข้อ (และโครงสร้าง/หมวด) เดียวกัน จะถูกรวมเป็นหัวข้อเดียวในรายงาน</span>' : ''}</label>`);
      $('input', el).oninput = (e) => { d.data[f.key] = e.target.value; changed(isCore); };
    } else if (f.kind === 'textarea') {
      el = h(`<label class="fld">${lab}<textarea rows="3">${esc(v || '')}</textarea></label>`);
      $('textarea', el).oninput = (e) => { d.data[f.key] = e.target.value; changed(false); };
    } else if (f.kind === 'list') {
      el = h(`<div class="fld">${lab}<div class="listed"></div><button class="btn sm ghost" type="button" style="align-self:flex-start">＋ เพิ่มข้อ</button></div>`);
      const wrap = $('.listed', el);
      const items = Array.isArray(v) ? [...v] : (v ? String(v).split('\n') : []);
      const draw = () => {
        wrap.innerHTML = '';
        items.forEach((it, i) => {
          const li = h(`<div class="li"><span class="n">${i + 1}.</span><textarea class="inp" rows="1">${esc(it)}</textarea><button class="icon-btn" title="ลบข้อ">✕</button></div>`);
          $('textarea', li).oninput = (e) => { items[i] = e.target.value; d.data[f.key] = [...items]; changed(false); };
          $('button', li).onclick = () => { items.splice(i, 1); d.data[f.key] = [...items]; changed(false); draw(); };
          wrap.appendChild(li);
        });
      };
      draw();
      $(':scope > button', el).onclick = () => { items.push(''); draw(); const tas = $$('textarea', wrap); tas.at(-1)?.focus(); };
    }
    if (!el) continue;
    if (f.kind === 'list' && lastSec !== 'more') { box.appendChild(h('<div class="sec-title">การแก้ไข</div>')); lastSec = 'more'; }
    box.appendChild(el);
  }
}

function titleSuggestions(d, f) {
  const set = new Set(f.suggestions || []);
  S.defects.forEach(x => { if (x.type === d.type && x.data?.[f.key]) set.add(x.data[f.key]); });
  return [...set];
}

async function renderPhotos(d) {
  const box = $('#photos');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 0; i < d.photoIds.length; i++) {
    const id = d.photoIds[i];
    const u = await blobUrl(id);
    const ph = h(`<div class="photo" style="background-image:url('${u}')">${i === 0 ? '<span class="first">รูปหลัก</span>' : ''}
      <div class="acts">${i > 0 ? '<button data-a="first" title="ตั้งเป็นรูปหลัก">★</button>' : ''}<button data-a="del" title="ลบรูป">✕</button></div></div>`);
    ph.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'del') { e.stopPropagation(); removePhoto(d, id); }
      else if (a === 'first') { e.stopPropagation(); d.photoIds.splice(i, 1); d.photoIds.unshift(id); saveSel.flush(d); renderPhotos(d); renderList(); }
      else lightbox(u);
    };
    box.appendChild(ph);
  }
  const add = h('<div class="photo add">＋<br>เพิ่มรูป</div>');
  add.onclick = async () => {
    const files = await pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    add.textContent = 'กำลังบันทึก…';
    for (const f of files) {
      const { blob } = await compressImage(f, 1600, 0.85);
      d.photoIds.push(await db.putBlob(blob));
    }
    await db.put('defects', d); await touch(P());
    renderPhotos(d); renderList();
  };
  box.appendChild(add);
}

async function removePhoto(d, id) {
  if (!(await confirmBox('ลบรูปนี้?', { ok: 'ลบรูป', danger: true }))) return;
  d.photoIds = d.photoIds.filter(x => x !== id);
  forgetUrl(id); await db.delBlob(id); await db.put('defects', d);
  renderPhotos(d); renderList();
}

function lightbox(url) {
  const lb = h(`<div class="lightbox"><img src="${url}"></div>`);
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
