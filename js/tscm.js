// Total Station — ระบบบันทึกพิกัดรอยร้าว / การแอ่นตัวคาน ฝังในจุดทดสอบ
//
// ระบบกล้องเป็นเว็บแอป Apps Script แยกต่างหาก (ระบบบันทึกพิกัดรอยร้าว · บัญชี siriphong10)
// หน้านี้ดึงหน้าเว็บของระบบนั้นมาเปิดในหน้าต่างเต็มจอ แล้วต่อข้อมูลผ่าน API ของระบบนั้น
//   - 1 จุดทดสอบ = 1 พื้นผิว (รอยร้าว) หรือ 1 ชุดการวัด (คาน)
//   - โครงการในระบบกล้องชื่อ ir_<รหัสโครงการ> แยกจากโครงการที่ลงไว้เดิม (เช่น แมกโนเลีย) ซึ่ง API แก้ไม่ได้
//   - การแก้ไขต้องใช้รหัสแก้ไขของแอปนี้ (ระบบกล้องตรวจรหัสกับเซิร์ฟเวอร์ของแอปนี้อีกชั้น)
//   - ปิดหน้าต่างแล้ว สรุปผล (และแบบรูปรอยร้าว) จะถูกเก็บไว้ที่จุดทดสอบ ใช้ในรายการ รายงาน และไฟล์ส่งออก
import { TSCM_URL } from './config.js';
import * as sync from './sync.js';
import { db } from './db.js';
import { $, h, esc, toast, modal } from './utils.js';

export const SURF_OF = { 'ผนัง': 'wall', 'พื้น': 'floor', 'ท้องพื้น': 'ceiling' };
const SURF_TH = { wall: 'ผนัง', floor: 'พื้น', ceiling: 'ท้องพื้น' };
const rid = (p) => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const safeId = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '');

export function linkOf(kind, project, st) {
  const pid = 'ir_' + safeId(project.id);
  return kind === 'beam'
    ? { kind, pid, sid: 'q_' + safeId(st.id), proj: `bprojects/${pid}`, item: `bprojects/${pid}/sets/q_${safeId(st.id)}`, scope: [`bprojects/${pid}`] }
    : { kind, pid, sid: 's_' + safeId(st.id), proj: `projects/${pid}`, item: `projects/${pid}/surfaces/s_${safeId(st.id)}`, scope: [`projects/${pid}`] };
}

// ---------------------------------------------------------------- API ของระบบกล้อง
async function api(fn, args, scope) {
  const r = await fetch(TSCM_URL, { method: 'POST', body: JSON.stringify({ fn, args, key: sync.getKey(), scope }), redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.error) throw new Error(j.error === 'auth' ? 'รหัสแก้ไขไม่ถูกต้อง' : j.error);
  return j.result;
}
let pageCache = null;
async function pageHtml() {
  if (!pageCache) {
    pageCache = fetch(TSCM_URL + '?raw=1', { redirect: 'follow' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => { if (!/TSCore/.test(t)) throw new Error('โหลดหน้าระบบกล้องไม่สำเร็จ'); return t; });
    pageCache.catch(() => { pageCache = null; });
  }
  return pageCache;
}

// ---------------------------------------------------------------- สร้างเอกสารในระบบกล้อง (ครั้งแรกที่เปิดจุดนี้)
async function ensureDocs(L, project, st, editable) {
  const res = await api('listDocs', [0], L.scope);
  const have = {};
  (res.docs || []).forEach(d => { if (!d.deleted) have[d.path] = d.json; });
  if (have[L.item]) return true;
  if (!editable) return false;
  const name = (st.codes?.[L.kind === 'beam' ? 'tsBeam' : 'tsCrack'] || st.code || '') + (st.place ? ' · ' + st.place : '');
  if (L.kind === 'beam') {
    if (!have[L.proj]) await api('putDoc', [L.proj, JSON.stringify({ id: L.pid, name: project.name + ' (Inspect Recorder)', created: Date.now(), settings: { type: 'general', vMode: 'zenith', haDir: 'HR', limit: 360, warn: 480, lenTol: 20, sLo: 0.45, sHi: 0.55, offTol: 10 } }), whoName()], L.scope);
    const beam = () => ({ id: rid('b'), name: '1', group: '', Lnom: '', aim: '', note: '', p: [0, 1, 2].map(() => ({ ha: ['', '', ''], v: ['', '', ''], sd: '' })) });
    await api('putDoc', [L.item, JSON.stringify({ id: L.sid, pid: L.pid, name: name || 'ชุด 1', created: Date.now(), date: st.date || today(), surveyor: whoName(), instrument: '', serial: '', station: st.place || '', load: 'มีน้ำหนักบรรทุก', aim: 'top', note: '', beams: [beam()] }), whoName()], L.scope);
  } else {
    if (!have[L.proj]) await api('putDoc', [L.proj, JSON.stringify({ id: L.pid, name: project.name + ' (Inspect Recorder)', created: Date.now(), settings: { vMode: 'zenith', haDir: 'HR', fit: 'level', tol: 5, offTol: 15 }, rounds: [{ id: rid('r'), name: 'รอบที่ 1', date: st.date || today() }] }), whoName()], L.scope);
    const type = SURF_OF[st.element] || 'wall';
    const refs = ['R1', 'R2', 'R3', 'R4'].map(l => ({ id: rid('f'), label: l }));
    await api('putDoc', [L.item, JSON.stringify({ id: L.sid, pid: L.pid, name: name || 'พื้นผิว', type, desc: '', refs, originRef: refs[0].id, axisMode: type === 'wall' ? 'horizontal' : 'ref', axisRef: refs[1].id, flip: false, defSetup: null, lines: {}, created: Date.now() }), whoName()], L.scope);
  }
  return true;
}
const whoName = () => localStorage.getItem('tscm-editor') || localStorage.getItem('dm_user') || 'ไม่ระบุชื่อ';

// ---------------------------------------------------------------- หน้าที่ฝัง (shim แทน google.script.run)
function shim(cfg) {
  return `<script>(function(){var C=${JSON.stringify(cfg)},pend=0,W={putDoc:1,putMany:1,revertLog:1,saveFile:1};
window.__tscmPending=function(){return pend};
function call(fn,a,ok,fail){if(C.ro&&W[fn]){setTimeout(function(){fail&&fail(new Error('ดูอย่างเดียว'))},0);return}
pend++;fetch(C.url,{method:'POST',body:JSON.stringify({fn:fn,args:a,key:C.key,scope:C.scope}),redirect:'follow'}).then(function(r){return r.json()}).then(function(j){pend--;if(j.error)fail&&fail(new Error(j.error==='auth'?'รหัสแก้ไขไม่ถูกต้อง':j.error));else ok&&ok(j.result)})['catch'](function(e){pend--;fail&&fail(e)})}
function R(ok,fail){var o={withSuccessHandler:function(f){return R(f,fail)},withFailureHandler:function(f){return R(ok,f)},withUserObject:function(){return o}};
['listDocs','putDoc','putMany','getHistory','revertLog','saveFile'].forEach(function(n){o[n]=function(){call(n,[].slice.call(arguments),ok,fail)}});return o}
window.google={script:{run:R()}};
document.addEventListener('DOMContentLoaded',function(){document.body.classList.add('ir-embed');if(C.ro)document.body.classList.add('ir-ro')});
})();<\/script><style>
.ir-embed #projSel,.ir-embed [data-act=new-project],.ir-embed [data-act=backup],.ir-embed #modeSw,.ir-embed #nav .ctx:first-child,
.ir-embed #bNav .ctx,.ir-embed [data-ba=del-set]{display:none!important}
.ir-ro #view :is(input,select,textarea,button[data-act]:not([data-act=toggle-setup]):not([data-act^=exp]):not([data-act=fit])),
.ir-ro #beamRoot :is(input,select,textarea,button[data-ba]:not([data-ba=copy]):not([data-ba=csv])){pointer-events:none;opacity:.75}
</style>`;
}

// ---------------------------------------------------------------- สรุปผลจากหน้าที่ฝัง
function crackSummary(w) {
  const c = w.__tscmCtx && w.__tscmCtx();
  if (!c || !c.surf) return null;
  const res = c.res || {}, rounds = (c.rounds || []).filter(r => res.rounds && res.rounds[r.id] && Object.keys(res.rounds[r.id].lines || {}).length);
  const isCrack = (name) => (c.surf.lines?.[name]?.type || 'crack') !== 'outline';
  const stat = (r) => {
    const st = res.rounds[r.id].stats || {};
    const names = Object.keys(st).filter(isCrack);
    const len = names.reduce((s, n) => s + (st[n].length || 0), 0);
    const ws = names.map(n => st[n].maxW).filter(x => isFinite(x));
    const pts = names.reduce((s, n) => s + (st[n].n || 0), 0);
    return { n: names.length, len, maxW: ws.length ? Math.max(...ws) : null, pts };
  };
  const out = { surf: SURF_TH[c.surf.type] || c.surf.type, ready: !!res.frame, err: res.frame ? '' : (res.err || '') };
  if (rounds.length) {
    const last = rounds[rounds.length - 1], first = rounds[0], s = stat(last);
    Object.assign(out, { rounds: rounds.length, round: last.name + (last.date ? ' (' + last.date + ')' : ''), n: s.n, len: +(s.len / 1000).toFixed(2), maxW: s.maxW, pts: s.pts });
    if (rounds.length > 1) { const f = stat(first); if (s.maxW != null && f.maxW != null) out.dW = +(s.maxW - f.maxW).toFixed(2); out.dLen = +((s.len - f.len) / 1000).toFixed(2); }
  }
  return out;
}
function beamSummary(w, L) {
  const B = w.__tscmBeam; if (!B) return null;
  const docs = B.docs(), set = docs[L.item], pj = docs[L.proj];
  if (!set) return null;
  const s = Object.assign({}, B.DEF, pj?.settings || {});
  const rs = (set.beams || []).map(b => ({ b, r: B.calc(b, s) })).filter(x => x.r.ok);
  const out = { nAll: (set.beams || []).length, n: rs.length, limit: s.limit };
  if (rs.length) {
    const worst = rs.slice().sort((a, b) => Math.abs(b.r.d) - Math.abs(a.r.d))[0];
    Object.assign(out, { worst: worst.b.name, d: +worst.r.d.toFixed(1), ratio: isFinite(worst.r.ratio) ? Math.round(worst.r.ratio) : null,
      fail: rs.filter(x => !x.r.pass).length, warn: rs.filter(x => x.r.cls === 'y').length, retake: rs.filter(x => !x.r.qc).length });
  }
  return out;
}
async function planPng(w) {
  const p = w.__tscmPlanSvg && w.__tscmPlanSvg(1800);
  if (!p) return null;
  const url = URL.createObjectURL(new Blob([p.svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const c = document.createElement('canvas'); c.width = p.W; c.height = p.H;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, p.W, p.H);
    return await new Promise(ok => c.toBlob(ok, 'image/png'));
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- เลือกชนิดพื้นผิว (ถ้าชิ้นส่วนยังไม่ใช่ ผนัง/พื้น/ท้องพื้น)
function askSurface(st) {
  return modal({
    title: 'พื้นผิวที่จะวัดพิกัด',
    body: `<p class="hint">ชิ้นส่วนของจุดนี้${st.element ? ` (“${esc(st.element)}”)` : ''} ยังไม่ระบุว่าเป็นผนัง พื้น หรือท้องพื้น — ใช้กำหนดแนวแกนของแบบรูปรอยร้าว</p>
      <div class="seg" style="margin-top:8px">${Object.keys(SURF_OF).map(k => `<button data-s="${k}">${k}</button>`).join('')}</div>`,
    actions: [{ label: 'ยกเลิก', value: null }],
  });
}

// ---------------------------------------------------------------- เปิดหน้าต่างเต็มจอ
// ctx: { project, station, typeId, kind:'crack'|'beam', editable, onDone() }
export async function openTS({ project, station: st, typeId, kind, editable, onSave, onPhotos }) {
  if (!TSCM_URL) { toast('ยังไม่ได้ตั้งค่าที่อยู่ระบบกล้อง (TSCM_URL)', 'error'); return; }
  const v = (st.tests[typeId] ||= {});
  if (kind === 'crack' && editable && !v.link && !SURF_OF[st.element]) {
    const m = askSurface(st);
    const pick = await new Promise(res => { m.body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { m.close(); res(b.dataset.s); }); m.done.then(() => res(null)); });
    if (!pick) return;
    st.element = pick; await onSave(st);
  }
  const L = linkOf(kind, project, st);
  const ov = h(`<div class="ts-ov"><div class="ts-bar"><b>📐 ${kind === 'beam' ? 'การแอ่นตัวคาน' : 'พิกัดรอยร้าว'} · Total Station</b><span class="ts-code">${esc(st.codes?.[typeId] || st.code || '')}${st.place ? ' · ' + esc(st.place) : ''}</span>
    ${editable ? '' : '<span class="ts-ro">ดูอย่างเดียว — ใส่รหัสแก้ไขเพื่อบันทึกค่า</span>'}<span class="spacer"></span><span class="ts-st"></span>
    <button class="btn sm primary" data-done>✓ เสร็จ · กลับไปที่แปลน</button></div><div class="ts-body"><div class="ts-wait">กำลังเปิดระบบบันทึกพิกัด…</div></div></div>`);
  document.body.appendChild(ov);
  const stEl = $('.ts-st', ov), body = $('.ts-body', ov);
  let frame = null, closing = false;
  const close = async () => {
    if (closing) return; closing = true;
    const btn = $('[data-done]', ov); btn.disabled = true;
    try {
      if (frame?.contentWindow) {
        const w = frame.contentWindow;
        stEl.textContent = 'กำลังบันทึกค่าที่ค้าง…';
        for (let i = 0; i < 60 && (w.__tscmPending?.() || 0) > 0; i++) await new Promise(r => setTimeout(r, 250));
        stEl.textContent = 'กำลังสรุปผล…';
        const sum = kind === 'beam' ? beamSummary(w, L) : crackSummary(w);
        if (sum && editable) {
          v.link = { pid: L.pid, sid: L.sid };
          v.sum = sum; v.at = Date.now();
          if (kind === 'crack') {
            const png = sum.n ? await planPng(w) : null;
            st.photoIds ||= [];
            if (v.imgId) { st.photoIds = st.photoIds.filter(x => x !== v.imgId); try { await db.delBlob(v.imgId); } catch { /* */ } delete v.imgId; }
            if (png) { v.imgId = await db.putBlob(png); st.photoIds.unshift(v.imgId); }
          }
          await onSave(st);
          onPhotos && onPhotos();
        }
      }
    } catch (e) { console.warn(e); toast('สรุปผลไม่สำเร็จ: ' + e.message, 'error'); }
    ov.remove(); document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.ts-ov iframe')) close(); };
  document.addEventListener('keydown', onKey);
  $('[data-done]', ov).onclick = close;
  try {
    const [html, ok] = await Promise.all([pageHtml(), ensureDocs(L, project, st, editable)]);
    if (!ok) { body.innerHTML = '<div class="ts-wait">จุดนี้ยังไม่มีข้อมูลกล้อง — ต้องใส่รหัสแก้ไขก่อนจึงจะเริ่มบันทึกได้</div>'; return; }
    try {
      localStorage.setItem('tscm-mode', JSON.stringify(kind));
      if (kind === 'beam') localStorage.setItem('tscm-beam-ui', JSON.stringify({ pid: L.pid, sid: L.sid, tab: 'field' }));
      else localStorage.setItem('tscm-ui', JSON.stringify({ pid: L.pid, sid: L.sid, rid: null, tab: 'field' }));
      if (!localStorage.getItem('tscm-editor') && localStorage.getItem('dm_user')) localStorage.setItem('tscm-editor', localStorage.getItem('dm_user'));
    } catch { /* */ }
    const cfg = { url: TSCM_URL, key: editable ? sync.getKey() : null, scope: L.scope, ro: !editable };
    const doc = html.replace(/<head>/i, '<head>' + shim(cfg));
    frame = document.createElement('iframe');
    frame.className = 'ts-frame'; frame.title = 'ระบบบันทึกพิกัด Total Station';
    frame.srcdoc = doc;
    body.innerHTML = ''; body.appendChild(frame);
  } catch (e) {
    body.innerHTML = `<div class="ts-wait">เปิดระบบบันทึกพิกัดไม่สำเร็จ: ${esc(e.message)}<br><span class="hint">ตรวจอินเทอร์เน็ต แล้วลองใหม่</span></div>`;
  }
}
