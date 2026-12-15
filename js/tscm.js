// Total Station — ระบบบันทึกพิกัดรอยร้าว / การแอ่นตัวคาน ฝังในจุดทดสอบ
//
// ระบบกล้องเป็นเว็บแอป Apps Script แยกต่างหาก (ระบบบันทึกพิกัดรอยร้าว · บัญชี siriphong10)
// หน้านี้นำหน้าเว็บของระบบนั้นมาเปิดในหน้าต่างเต็มจอ แล้วต่อข้อมูลผ่าน API ของระบบนั้น
//   - 1 จุดทดสอบ = 1 พื้นผิว (รอยร้าว) หรือ 1 ชุดการวัด (คาน)
//   - โครงการในระบบกล้องชื่อ ir_<รหัสโครงการ> แยกจากโครงการเดิม (เช่น แมกโนเลีย) ซึ่ง API แก้ไม่ได้
//   - การแก้ไขต้องใช้รหัสแก้ไขของแอปนี้
//
// ออกแบบให้ใช้หน้างานที่สัญญาณไม่ดีได้ (ออฟไลน์ก่อน):
//   - หน้าโปรแกรมเก็บไว้ในเครื่อง (Cache Storage) ตรวจรุ่นใหม่ในเบื้องหลัง
//   - ข้อมูลกล้องของโครงการเก็บไว้ในเครื่อง เปิดได้ทันที แล้วค่อยดึงส่วนที่เปลี่ยนมาเพิ่ม
//   - ทุกการบันทึกเข้า "กล่องรอส่ง" ในเครื่องก่อน (ไม่หายแม้ปิดแอป) แล้วส่งเองเบื้องหลังเมื่อมีสัญญาณ
//   - ส่งแบบตรวจรุ่น: ถ้ามีคนแก้เอกสารเดียวกันไปก่อน จะรวมค่ารายจุด (3-way merge) แทนการเขียนทับทั้งชุด
import { TSCM_URL } from './config.js';
import * as sync from './sync.js';
import { db } from './db.js';
import { $, h, esc, toast, modal } from './utils.js';

export const SURF_OF = { 'ผนัง': 'wall', 'พื้น': 'floor', 'ท้องพื้น': 'ceiling' };
const SURF_TH = { wall: 'ผนัง', floor: 'พื้น', ceiling: 'ท้องพื้น' };
const rid = (p) => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const safeId = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '');
const POLL_MIN_MS = 20000;   // ดึงข้อมูลใหม่จากเซิร์ฟเวอร์ไม่ถี่กว่านี้ (ประหยัดเน็ตมือถือ)
const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const whoName = () => localStorage.getItem('tscm-editor') || localStorage.getItem('dm_user') || 'ไม่ระบุชื่อ';

export function linkOf(kind, project, st) {
  const pid = 'ir_' + safeId(project.id);
  return kind === 'beam'
    ? { kind, pid, sid: 'q_' + safeId(st.id), proj: `bprojects/${pid}`, item: `bprojects/${pid}/sets/q_${safeId(st.id)}`, scope: [`bprojects/${pid}`] }
    : { kind, pid, sid: 's_' + safeId(st.id), proj: `projects/${pid}`, item: `projects/${pid}/surfaces/s_${safeId(st.id)}`, scope: [`projects/${pid}`] };
}

// ================================================================ API ของระบบกล้อง
async function api(fn, args, scope, timeoutMs = 25000) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(TSCM_URL, { method: 'POST', body: JSON.stringify({ fn, args, key: sync.getKey(), scope }), redirect: 'follow', signal: ctl.signal });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { net: true });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error(j.error === 'auth' ? 'รหัสแก้ไขไม่ถูกต้อง' : j.error), { auth: j.error === 'auth' });
    return j.result;
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError) e.net = true;
    throw e;
  } finally { clearTimeout(tm); }
}

// ================================================================ หน้าโปรแกรม (เก็บในเครื่อง)
const PAGE_KEY = 'https://tscm.local/page';
async function pageGet() {
  try { if (window.caches) { const c = await caches.open('tscm'); const r = await c.match(PAGE_KEY); if (r) return { html: await r.text(), ver: r.headers.get('x-ver') || '' }; } } catch { /* */ }
  return null;
}
async function pagePut(html, ver) {
  try { if (window.caches) { const c = await caches.open('tscm'); await c.put(PAGE_KEY, new Response(html, { headers: { 'content-type': 'text/html', 'x-ver': ver || '' } })); } } catch { /* */ }
}
async function pageFetch() {
  const [html, ver] = await Promise.all([
    fetch(TSCM_URL + '?raw=1', { redirect: 'follow' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }),
    fetch(TSCM_URL + '?ver=1', { redirect: 'follow' }).then(r => r.text()).catch(() => ''),
  ]);
  if (!/TSCore/.test(html)) throw new Error('โหลดหน้าระบบกล้องไม่สำเร็จ');
  await pagePut(html, ver.trim());
  return html;
}
let pageCheck = null;
function pageRefresh(curVer) {   // ตรวจรุ่นใหม่ในเบื้องหลัง ใช้ในครั้งถัดไป
  if (pageCheck || !navigator.onLine) return;
  pageCheck = fetch(TSCM_URL + '?ver=1', { redirect: 'follow' }).then(r => r.text()).then(v => (v.trim() && v.trim() !== curVer ? pageFetch() : null)).catch(() => null).finally(() => { setTimeout(() => { pageCheck = null; }, 60000); });
}
async function pageHtml() {
  const c = await pageGet();
  if (c) { pageRefresh(c.ver); return c.html; }
  return pageFetch();
}

// ================================================================ ข้อมูลกล้องในเครื่อง (สำเนาจากเซิร์ฟเวอร์) + กล่องรอส่ง
const CK = (root) => 'tscm-cache:' + root;            // { now, at, docs:{ path:{ json, updated, deleted } } }
const rootOf = (path) => path.split('/').slice(0, 2).join('/');
function cacheGet(root) { return ls.get(CK(root), { now: 0, at: 0, docs: {} }); }
function cacheMerge(root, res) {
  const c = cacheGet(root);
  (res.docs || []).forEach(d => { if (rootOf(d.path) === root) c.docs[d.path] = { json: d.json, updated: d.updated, deleted: !!d.deleted }; });
  c.now = Math.max(c.now || 0, res.now || 0); c.at = Date.now();
  if (!ls.set(CK(root), c)) console.warn('เก็บข้อมูลกล้องในเครื่องไม่ได้ (พื้นที่เต็ม)');
  return c;
}
function cacheSet(path, json, updated) {
  const root = rootOf(path), c = cacheGet(root);
  c.docs[path] = { json, updated, deleted: json == null }; ls.set(CK(root), c);
}

const OB = 'tscm-outbox';       // [{ path, json, editor, base, baseU, t, err }]
const outbox = () => ls.get(OB, []);
const listeners = new Set();
const emit = () => listeners.forEach(f => { try { f(); } catch { /* */ } });
export const pendingCount = () => outbox().length;
export const onPending = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

function enqueue(path, json, editor) {
  const box = outbox(), i = box.findIndex(x => x.path === path), t = Date.now() + Math.random();
  if (i >= 0) { box[i].json = json; box[i].editor = editor || box[i].editor; box[i].t = t; delete box[i].err; }
  else { const s = cacheGet(rootOf(path)).docs[path]; box.push({ path, json, editor, base: s && !s.deleted ? s.json : null, baseU: s ? s.updated : 0, t }); }
  if (!ls.set(OB, box)) throw new Error('พื้นที่ในเครื่องเต็ม บันทึกไม่ได้');
  emit(); kick(400);
}

// ---------------------------------------------------------------- รวมค่า 3 ทาง (ฐานเดิม / ของเรา / ของคนอื่น)
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const idArr = (a) => Array.isArray(a) && a.length && a.every(x => isObj(x) && x.id != null);
export function merge3(b, m, t) {
  if (same(m, t)) return m;
  if (b !== undefined && same(m, b)) return t;
  if (b !== undefined && same(t, b)) return m;
  if (m === undefined) return t;
  if (t === undefined) return m;
  if (isObj(m) && isObj(t)) {
    const out = {}, bb = isObj(b) ? b : undefined;
    new Set([...Object.keys(t), ...Object.keys(m)]).forEach(k => {
      const v = merge3(bb ? bb[k] : undefined, m[k], t[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  if ((idArr(m) || !m.length) && (idArr(t) || !t.length) && Array.isArray(m) && Array.isArray(t)) {
    const B = new Map((Array.isArray(b) ? b : []).filter(isObj).map(x => [x.id, x])), M = new Map(m.map(x => [x.id, x])), T = new Map(t.map(x => [x.id, x]));
    const out = [];
    const take = (id) => {
      const bi = B.get(id), mi = M.get(id), ti = T.get(id);
      if (mi && ti) return merge3(bi, mi, ti);
      if (mi && !ti) return bi && same(mi, bi) ? undefined : mi;   // คนอื่นลบ ถ้าเราไม่ได้แก้ก็ลบตาม
      if (ti && !mi) return bi && same(ti, bi) ? undefined : ti;   // เราลบ ถ้าคนอื่นไม่ได้แก้ก็ลบตาม
      return undefined;
    };
    m.forEach(x => { const v = take(x.id); if (v !== undefined) out.push(v); });
    t.forEach(x => { if (!M.has(x.id)) { const v = take(x.id); if (v !== undefined) out.push(v); } });
    return out;
  }
  return b === undefined || b === null ? t : m;   // ค่าเดี่ยวที่แก้ทั้งคู่: ของเราชนะ (ถ้าไม่มีฐาน ใช้ของเดิมบนเซิร์ฟเวอร์)
}
const parse = (s) => { if (s == null) return undefined; try { return JSON.parse(s); } catch { return undefined; } };

// ---------------------------------------------------------------- ตัวส่งเบื้องหลัง
let sending = false, timer = null, backoff = 5000, lastErr = '';
export const lastError = () => lastErr;
function kick(ms = 0) { clearTimeout(timer); timer = setTimeout(pump, ms); }
async function pump() {
  if (sending) return;
  if (!outbox().length) { lastErr = ''; emit(); return; }
  if (!sync.getKey() && sync.REMOTE) { lastErr = 'ต้องเข้าโหมดแก้ไขก่อน ข้อมูลยังเก็บอยู่ในเครื่อง'; emit(); return; }
  sending = true;
  try {
    for (let guard = 0; guard < 200; guard++) {
      const box = outbox(); const it = box.find(x => !x.err); if (!it) break;
      let res;
      try { res = await api('putDocIf', [it.path, it.json, it.editor || whoName(), it.baseU || 0], []); }
      catch (e) {
        if (e.net) { lastErr = 'ไม่มีสัญญาณ — จะส่งเองเมื่อเชื่อมต่อได้'; kick(backoff); backoff = Math.min(backoff * 2, 60000); return; }
        if (e.auth) { lastErr = e.message + ' — ข้อมูลยังเก็บอยู่ในเครื่อง'; return; }
        const b2 = outbox(), k = b2.findIndex(x => x.path === it.path && x.t === it.t); if (k >= 0) { b2[k].err = e.message; ls.set(OB, b2); }
        lastErr = 'ส่งไม่สำเร็จ: ' + e.message; continue;
      }
      backoff = 5000;
      const b2 = outbox(), k = b2.findIndex(x => x.path === it.path);
      if (res && res.conflict) {   // มีคนแก้ไปก่อน: รวมค่าแล้วส่งใหม่
        if (k >= 0) {
          const theirs = res.deleted ? undefined : parse(res.json);
          const merged = theirs === undefined ? parse(b2[k].json) : merge3(parse(b2[k].base), parse(b2[k].json), theirs);
          b2[k].json = merged === undefined ? null : JSON.stringify(merged);
          b2[k].base = res.deleted ? null : res.json; b2[k].baseU = res.updated || 0;
          ls.set(OB, b2);
          if (!res.deleted) cacheSet(it.path, res.json, res.updated);
        }
        continue;
      }
      cacheSet(it.path, it.json, res && res.updated);
      if (k >= 0) {
        if (b2[k].t === it.t) b2.splice(k, 1);
        else { b2[k].base = it.json; b2[k].baseU = res && res.updated || 0; }   // แก้เพิ่มระหว่างส่ง: ส่งรอบถัดไป
        ls.set(OB, b2);
      }
      emit();
    }
    lastErr = outbox().some(x => x.err) ? lastErr : '';
  } finally { sending = false; emit(); }
}
export function startSender() { kick(1000); }
window.addEventListener('online', () => { backoff = 5000; kick(300); });
sync.onChange(() => { if (outbox().length && sync.getKey()) kick(500); });
setInterval(() => { if (outbox().length && !sending) pump(); }, 30000);

// ---------------------------------------------------------------- สะพานให้หน้าที่ฝังเรียกใช้ (แทน google.script.run)
const bridge = {
  lastFetch: {},
  async list(scope, since) {
    const root = scope[0], c = cacheGet(root), now = Date.now();
    const overlay = (docs) => {   // ค่าที่ยังรอส่งต้องชนะสำเนาจากเซิร์ฟเวอร์เสมอ (กันค่ากระโดดกลับ)
      const pend = new Map(outbox().filter(x => rootOf(x.path) === root).map(x => [x.path, x]));
      const out = docs.filter(d => !pend.has(d.path));
      pend.forEach(x => out.push({ path: x.path, json: x.json || '', deleted: x.json == null, updated: now, ver: 0 }));
      return out;
    };
    const fromCache = () => Object.entries(c.docs).map(([path, d]) => ({ path, json: d.json, updated: d.updated, deleted: d.deleted, ver: 0 }));
    if (!since && c.at) { this.lastFetch[root] = 0; return { now: c.now, docs: overlay(fromCache()) }; }   // เปิดทันทีจากเครื่อง รอบถัดไปค่อยดึงส่วนที่เปลี่ยน
    if (since && now - (this.lastFetch[root] || 0) < POLL_MIN_MS) return { now: Math.max(since + 3000, c.now), docs: [] };
    this.lastFetch[root] = now;
    try {
      const res = await api('listDocs', [since || 0], scope);
      cacheMerge(root, res);
      return { now: res.now, docs: overlay(res.docs || []) };
    } catch (e) {
      if (!since && !c.at) throw e;
      return { now: Math.max(since + 3000, c.now), docs: [] };
    }
  },
  put(path, json, editor) { enqueue(path, json, editor); return { ok: true, queued: true }; },
  call: (fn, args, scope) => api(fn, args, scope),
};
window.__tscmBridge = bridge;

// ================================================================ เตรียมใช้งานหน้างาน (ดึงโปรแกรม + ข้อมูลกล้องของโครงการเก็บไว้ในเครื่อง)
export async function prepare(project, { quiet = false } = {}) {
  const pid = 'ir_' + safeId(project.id);
  const roots = [`projects/${pid}`, `bprojects/${pid}`];
  const c0 = await pageGet();
  const jobs = roots.map(r => { const c = cacheGet(r); return api('listDocs', [c.now ? c.now - 3000 : 0], [r]).then(res => Object.keys(cacheMerge(r, res).docs).length); });
  if (!c0) jobs.push(pageFetch().then(() => 0)); else pageRefresh(c0.ver);
  const n = (await Promise.all(jobs)).reduce((s, x) => s + x, 0);
  if (outbox().length) kick(0);
  if (!quiet) toast(`พร้อมใช้หน้างานแล้ว — เก็บโปรแกรมและข้อมูลกล้อง ${n} รายการไว้ในเครื่อง เปิดหมุดได้แม้ไม่มีสัญญาณ (อย่ารีเฟรชหน้า Inspect Recorder ตอนไม่มีสัญญาณ)`, 'ok', 6000);
  return n;
}

// ================================================================ สร้างเอกสารในระบบกล้อง (ครั้งแรกที่เปิดจุดนี้) — ทำได้แม้ออฟไลน์
async function ensureDocs(L, project, st, editable) {
  const root = L.scope[0];
  const have = (p) => { const d = cacheGet(root).docs[p]; return (d && !d.deleted) || outbox().some(x => x.path === p && x.json != null); };
  if (have(L.item)) return true;
  if (navigator.onLine) { try { cacheMerge(root, await api('listDocs', [0], L.scope, 12000)); } catch { /* ออฟไลน์ */ } }
  if (have(L.item)) return true;
  if (!editable) return false;
  const name = (st.codes?.[L.kind === 'beam' ? 'tsBeam' : 'tsCrack'] || st.code || '') + (st.place ? ' · ' + st.place : '');
  if (L.kind === 'beam') {
    if (!have(L.proj)) enqueue(L.proj, JSON.stringify({ id: L.pid, name: project.name + ' (Inspect Recorder)', created: Date.now(), settings: { type: 'general', vMode: 'zenith', haDir: 'HR', limit: 360, warn: 480, lenTol: 20, sLo: 0.45, sHi: 0.55, offTol: 10 } }), whoName());
    const beam = () => ({ id: rid('b'), name: '1', group: '', Lnom: '', aim: '', note: '', p: [0, 1, 2].map(() => ({ ha: ['', '', ''], v: ['', '', ''], sd: '' })) });
    enqueue(L.item, JSON.stringify({ id: L.sid, pid: L.pid, name: name || 'ชุด 1', created: Date.now(), date: st.date || today(), surveyor: whoName(), instrument: '', serial: '', station: st.place || '', load: 'มีน้ำหนักบรรทุก', aim: 'top', note: '', beams: [beam()] }), whoName());
  } else {
    if (!have(L.proj)) enqueue(L.proj, JSON.stringify({ id: L.pid, name: project.name + ' (Inspect Recorder)', created: Date.now(), settings: { vMode: 'zenith', haDir: 'HR', fit: 'level', tol: 5, offTol: 15 }, rounds: [{ id: 'r1', name: 'รอบที่ 1', date: st.date || today() }] }), whoName());
    const type = SURF_OF[st.element] || 'wall';
    const refs = ['R1', 'R2', 'R3', 'R4'].map(l => ({ id: rid('f'), label: l }));
    enqueue(L.item, JSON.stringify({ id: L.sid, pid: L.pid, name: name || 'พื้นผิว', type, desc: '', refs, originRef: refs[0].id, axisMode: type === 'wall' ? 'horizontal' : 'ref', axisRef: refs[1].id, flip: false, defSetup: null, lines: {}, created: Date.now() }), whoName());
  }
  return true;
}

// ================================================================ หน้าที่ฝัง
function shim(cfg) {
  return `<script>(function(){var C=${JSON.stringify(cfg)},B=parent.__tscmBridge;
function done(p,ok,fail){Promise.resolve().then(p).then(function(r){ok&&ok(r)},function(e){fail&&fail(e)})}
function call(fn,a,ok,fail){
 if(fn==='listDocs')return done(function(){return B.list(C.scope,a[0])},ok,fail);
 if(fn==='putDoc'||fn==='putMany'){if(C.ro)return done(function(){throw new Error('ดูอย่างเดียว')},ok,fail);
  return done(function(){if(fn==='putMany'){a[0].forEach(function(it){B.put(it.path,it.json,null)});return []}return B.put(a[0],a[1],a[2])},ok,fail)}
 if(C.ro&&(fn==='revertLog'||fn==='saveFile'))return done(function(){throw new Error('ดูอย่างเดียว')},ok,fail);
 return done(function(){return B.call(fn,a,C.scope)},ok,fail)}
function R(ok,fail){var o={withSuccessHandler:function(f){return R(f,fail)},withFailureHandler:function(f){return R(ok,f)},withUserObject:function(){return o}};
['listDocs','putDoc','putMany','getHistory','revertLog','saveFile'].forEach(function(n){o[n]=function(){call(n,[].slice.call(arguments),ok,fail)}});return o}
window.google={script:{run:R()}};window.__tscmPending=function(){return 0};
document.addEventListener('DOMContentLoaded',function(){document.body.classList.add('ir-embed');if(C.ro)document.body.classList.add('ir-ro')});
})();<\/script>`;
}
function embedStyle() {
  const f = (w, s) => `@font-face{font-family:'Sarabun';font-weight:${w};font-display:swap;src:url(${new URL(`vendor/fonts/sarabun-${s}-${w}-normal.woff2`, location.href)}) format('woff2');${s === 'thai' ? 'unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC;' : ''}}`;
  return `<style>${[400, 600, 700].map(w => f(w, 'thai') + f(w, 'latin')).join('')}
:root{--font:'Sarabun',system-ui,-apple-system,'Segoe UI',sans-serif!important;--mono:ui-monospace,Menlo,Consolas,monospace!important}
.ir-embed #projSel,.ir-embed [data-act=new-project],.ir-embed [data-act=backup],.ir-embed #modeSw,.ir-embed #nav .ctx:first-child,
.ir-embed #bNav .ctx,.ir-embed [data-ba=del-set],.ir-embed #status,.ir-embed #bStatus{display:none!important}
.ir-ro #view :is(input,select,textarea,button[data-act]:not([data-act=toggle-setup]):not([data-act^=exp]):not([data-act=fit])),
.ir-ro #beamRoot :is(input,select,textarea,button[data-ba]:not([data-ba=copy]):not([data-ba=csv])){pointer-events:none;opacity:.75}
</style>`;
}
function buildDoc(html, cfg) {
  return html
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, '')   // ใช้ฟอนต์ในเครื่องแทน (ไม่ต้องโหลดจาก Google)
    .replace(/<head>/i, '<head>' + shim(cfg))
    .replace(/<\/head>/i, embedStyle() + '</head>');
}

// ================================================================ สรุปผลจากหน้าที่ฝัง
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

// ================================================================ เลือกชนิดพื้นผิว (ถ้าชิ้นส่วนยังไม่ใช่ ผนัง/พื้น/ท้องพื้น)
function askSurface(st) {
  return modal({
    title: 'พื้นผิวที่จะวัดพิกัด',
    body: `<p class="hint">ชิ้นส่วนของจุดนี้${st.element ? ` (“${esc(st.element)}”)` : ''} ยังไม่ระบุว่าเป็นผนัง พื้น หรือท้องพื้น — ใช้กำหนดแนวแกนของแบบรูปรอยร้าว</p>
      <div class="seg" style="margin-top:8px">${Object.keys(SURF_OF).map(k => `<button data-s="${k}">${k}</button>`).join('')}</div>`,
    actions: [{ label: 'ยกเลิก', value: null }],
  });
}

function statusText(L) {
  const n = pendingCount(), c = cacheGet(L.scope[0]);
  const at = c.at ? new Date(c.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '';
  const net = navigator.onLine ? '' : '📵 ไม่มีสัญญาณ · ';
  if (n) return `${net}⏳ รอส่ง ${n} รายการ (เก็บในเครื่องแล้ว ไม่หาย)` + (lastErr ? ' · ' + lastErr : '');
  return `${net}✓ ส่งครบแล้ว` + (at ? ` · ข้อมูล ณ ${at}` : '');
}

// ================================================================ เปิดหน้าต่างเต็มจอ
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
  const showSt = () => { stEl.textContent = statusText(L); stEl.classList.toggle('warn', pendingCount() > 0); };
  const off = onPending(showSt); const iv = setInterval(showSt, 3000); showSt();
  const onNet = () => showSt(); window.addEventListener('online', onNet); window.addEventListener('offline', onNet);
  let frame = null, closing = false;
  const close = async () => {
    if (closing) return; closing = true;
    $('[data-done]', ov).disabled = true;
    try {
      if (frame?.contentWindow) {
        const w = frame.contentWindow;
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
    off(); clearInterval(iv); window.removeEventListener('online', onNet); window.removeEventListener('offline', onNet);
    ov.remove();
    const n = pendingCount();
    if (n) toast(`ข้อมูลกล้องรอส่ง ${n} รายการ — เก็บในเครื่องแล้ว ระบบจะส่งเองเมื่อมีสัญญาณ (เปิดหน้านี้ค้างไว้ได้)`, 'info', 5000);
  };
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
    frame = document.createElement('iframe');
    frame.className = 'ts-frame'; frame.title = 'ระบบบันทึกพิกัด Total Station';
    frame.srcdoc = buildDoc(html, { scope: L.scope, ro: !editable });
    body.innerHTML = ''; body.appendChild(frame);
  } catch (e) {
    body.innerHTML = `<div class="ts-wait">เปิดระบบบันทึกพิกัดไม่สำเร็จ: ${esc(e.message)}<br><span class="hint">${navigator.onLine ? 'ลองใหม่อีกครั้ง' : 'ไม่มีสัญญาณ และยังไม่เคยเตรียมข้อมูลไว้ในเครื่อง — กด “⋯ → เตรียมข้อมูลกล้องไว้ใช้หน้างาน” ตอนมีสัญญาณ'}</span></div>`;
  }
}

if (outbox().length) startSender();
