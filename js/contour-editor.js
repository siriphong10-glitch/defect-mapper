// Full-screen editor for a floor's level survey: plan positions (X, Y typed, or from total-station shots)
// + level-staff readings → levels against a chosen ±0.000 point → TIN contour map (survey coordinates).
// Opened from the workspace; the result is stored in floor.contour.data by the caller (onSave).
import { $, $$, esc, h, toast, confirmBox, download, safeName } from './utils.js';
import { Topo, computeSurvey, fixData, emptyData, pid, lsOf, sgn, decOf } from './topo.js';
import { ramp, CT_COLOR } from './contour.js';

const num = Topo.num, f3 = v => isFinite(v) ? v.toFixed(3) : '–';

export function openContourEditor({ floor, projectName = '', editable = true, onSave, onRefs }) {
  let data = fixData(JSON.parse(JSON.stringify(floor.contour?.data || emptyData())));
  let saved = JSON.stringify(data);
  const hist = [saved];
  const ro = editable ? '' : ' disabled';
  const root = h(`<div class="ct-ed" data-kp-scope>
    <div class="ct-bar"><b>ระดับพื้น (Contour) · ${esc(floor.name)}</b>${editable ? '' : '<span class="ct-ro">ดูอย่างเดียว</span>'}
      <span class="spacer"></span><span class="ct-st"></span>
      <button class="btn sm" data-a="refs" title="ปักจุดอ้างอิงบนแปลน เพื่อวาง contour ลงบนแปลนนี้">📍 จุดอ้างอิงบนแปลน</button>
      ${editable ? '<button class="btn sm" data-a="undo" title="เลิกทำ (Ctrl+Z)">↶ เลิกทำ</button><button class="btn sm primary" data-a="save">บันทึก</button>' : ''}
      <button class="btn sm" data-a="close">ปิด</button></div>
    <div class="ct-main">
      <section class="ct-map">
        <div class="ct-opt">
          <label>ช่วงความสูงเส้นชั้น (ม.)<input data-o="iv" data-kp data-kp-label="ช่วงความสูงเส้นชั้น (ม.)"${ro}></label>
          <span class="ct-chips"></span>
          <label>เส้นหลักทุก (เส้น)<input data-o="major" data-kp="int" data-kp-label="เส้นหลักทุกกี่เส้น"${ro}></label>
          <label>ระดับฐาน (ม.)<input data-o="base" data-kp${ro}></label>
          <label title="ตัดสามเหลี่ยมที่ด้านยาวเกินค่านี้ (0 = ไม่ตัด) ใช้กับพื้นที่ขอบเว้า">ตัดขอบยาวเกิน (ม.)<input data-o="maxEdge" data-kp${ro}></label>
          <label title="ใส่ระดับเพื่อคำนวณปริมาตรดินขุด/ถมเทียบระดับนี้">ระดับอ้างอิงปริมาตร (ม.)<input data-o="ref" data-kp placeholder="เช่น 0.000"${ro}></label>
          <span class="ct-tg">
            <label><input type="checkbox" data-o="fill">ระบายสี</label><label><input type="checkbox" data-o="lbl">ป้ายค่าเส้น</label>
            <label><input type="checkbox" data-o="smooth">เส้นโค้งนุ่ม</label><label><input type="checkbox" data-o="pts">จุด</label>
            <label><input type="checkbox" data-o="ptLbl">ป้ายจุด</label><label><input type="checkbox" data-o="tin">TIN</label></span>
        </div>
        <div class="ct-stage"><canvas></canvas><div class="ct-msg" hidden></div>
          <div class="ct-read">ชี้บนแผนที่เพื่ออ่านค่าระดับ · ลากเพื่อเลื่อน · ล้อเมาส์/สองนิ้วเพื่อซูม</div>
          <div class="ct-tools"><button class="btn sm" data-a="pick" aria-pressed="false">เลือก ±0.000 บนแผนที่</button><button class="btn sm" data-a="fit">พอดีจอ</button></div></div>
        <div class="ct-stats"></div>
      </section>
      <section class="ct-panel">
        <div class="ct-datum"><h4>จุดอ้างอิงระดับ ±0.000</h4>
          <div class="ct-row"><label>จุดอ้างอิง<select data-d="datum"${ro}></select></label>
            <label>กำหนดระดับจุดอ้างอิง (ม.)<input data-d="datumVal" data-kp${ro}></label></div>
          <p class="hint">กดวงกลมหน้าแถว เลือกจากรายการ หรือกด “เลือก ±0.000 บนแผนที่” · ระดับ = ค่าอ่านไม้ที่จุดอ้างอิง − ค่าอ่านไม้ที่จุดนั้น</p>
          <div class="ct-lv"></div></div>
        <div class="ct-tabs"><button data-tab="xy" class="on">จุด X, Y</button><button data-tab="ts">กล้อง Total Station</button><button data-tab="io">นำเข้า / ส่งออก</button></div>
        <div data-pane="xy">
          <p class="hint">X = Easting (E), Y = Northing (N) · ถ้าย้ายกล้องระดับ ให้เปลี่ยน “ตั้งกล้อง” เป็นครั้งที่ 2, 3, … และอ่านจุดเดิมซ้ำอย่างน้อย 1 จุด (ใส่รหัสเดิม ไม่ต้องใส่พิกัด) เพื่อใช้เป็นจุดถ่ายระดับ</p>
          <div class="ct-scroll"><table><thead><tr><th title="จุดอ้างอิง ±0.000">±0</th><th>#</th><th>รหัสจุด</th><th>X (E)</th><th>Y (N)</th><th>ค่าอ่านไม้</th><th>ตั้งกล้อง</th><th>ระดับ</th><th>หมายเหตุ</th><th></th></tr></thead><tbody data-body="xy"></tbody></table></div>
          ${editable ? '<div class="ct-row"><button class="btn sm primary" data-a="addXY">＋ เพิ่มจุด</button><button class="btn sm" data-a="clrXY">ล้างตาราง</button></div>' : ''}
        </div>
        <div data-pane="ts" hidden>
          <div class="ct-row"><label>รูปแบบมุม<select data-o="angFmt"${ro}><option value="dms">องศา.ลิปดาฟิลิปดา (123.4530)</option><option value="deg">องศาทศนิยม</option></select></label>
            <label>มุมดิ่งที่อ่าน<select data-o="vaType"${ro}><option value="zenith">มุมเซนิธ (ราบ = 90°)</option><option value="vert">มุมเงย/กด (ราบ = 0°)</option></select></label></div>
          <h4>จุดตั้งกล้อง Total Station</h4>
          <p class="hint">ใช้หาพิกัด X, Y อย่างเดียว · ทิศอ้างอิงใส่เป็นอะซิมุทไปจุด Backsight หรือใส่พิกัดจุด Backsight ให้ระบบคำนวณ</p>
          <div class="ct-st-list"></div>
          ${editable ? '<div class="ct-row"><button class="btn sm" data-a="addST">＋ เพิ่มจุดตั้งกล้อง</button></div>' : ''}
          <h4>ค่าที่ส่องเป้าปริซึม + ค่าอ่านไม้สตาฟ</h4>
          <p class="hint">ถ้าใส่มุมดิ่ง ระบบแปลงระยะเอียงเป็นระยะราบให้ ถ้าไม่ใส่ ถือว่าระยะที่กรอกเป็นระยะราบ</p>
          <div class="ct-scroll"><table><thead><tr><th>±0</th><th>#</th><th>รหัสจุด</th><th>จุดตั้งกล้อง</th><th>มุมราบ HA</th><th>มุมดิ่ง VA</th><th>ระยะ SD/HD</th><th>ค่าอ่านไม้</th><th>ตั้งกล้องระดับ</th><th>ผลคำนวณ</th><th>หมายเหตุ</th><th></th></tr></thead><tbody data-body="shots"></tbody></table></div>
          ${editable ? '<div class="ct-row"><button class="btn sm primary" data-a="addSH">＋ เพิ่มค่าที่ส่อง</button><button class="btn sm" data-a="clrSH">ล้างตาราง</button></div>' : ''}
        </div>
        <div data-pane="io" hidden>
          ${editable ? `<h4>นำเข้าข้อมูล</h4>
          <p class="hint">วางข้อมูลจาก Excel / CSV / ไฟล์จากกล้อง (คั่นด้วยจุลภาค แท็บ หรือเว้นวรรค) แถวหัวตารางถูกข้ามให้อัตโนมัติ</p>
          <div class="ct-row"><label>รูปแบบคอลัมน์<select data-i="fmt"><option value="penz">พิกัด: รหัส, E, N, ค่าอ่านไม้, ตั้งกล้องครั้งที่, หมายเหตุ</option><option value="pnez">พิกัด: รหัส, N, E, ค่าอ่านไม้, ตั้งกล้องครั้งที่, หมายเหตุ</option><option value="ts">Total Station: รหัส, จุดตั้งกล้อง, HA, VA, ระยะ, ค่าอ่านไม้, ตั้งกล้องครั้งที่, หมายเหตุ</option></select></label>
            <label>วิธีนำเข้า<select data-i="mode"><option value="add">ต่อท้ายข้อมูลเดิม</option><option value="rep">แทนที่ข้อมูลเดิม</option></select></label></div>
          <textarea class="inp" data-i="txt" rows="6" placeholder="P1, 1000.000, 2000.000, 1.425, 1, ขอบถนน"></textarea>
          <div class="ct-row"><button class="btn sm primary" data-a="imp">นำเข้า</button><button class="btn sm" data-a="impFile">เลือกไฟล์ (.csv .txt .json)</button></div>
          <p class="hint ct-impmsg"></p>` : ''}
          <h4>ส่งออก</h4>
          <div class="ct-row"><button class="btn sm" data-x="dxf">DXF เส้นชั้นความสูง</button><button class="btn sm" data-x="csv">CSV พิกัดและระดับ</button><button class="btn sm" data-x="png">PNG แผนที่</button><button class="btn sm" data-x="json">ข้อมูลสำรวจ (.json)</button></div>
        </div>
      </section>
    </div></div>`);
  document.body.appendChild(root);
  const q = (s) => $(s, root), qq = (s) => $$(s, root);
  if (!editable) qq('.ct-panel input, .ct-panel select').forEach(i => { i.disabled = true; });

  // ---------------- tables
  const inp = (t, i, k, v, kp, ph) => `<input class="inp" data-t="${t}" data-i="${i}" data-k="${k}" value="${esc(v)}"${kp ? ` data-kp="${kp === 'int' ? 'int' : ''}" data-kp-label="${kp === 'int' ? 'ตั้งกล้องครั้งที่' : kp}"` : ''}${ph ? ` placeholder="${ph}"` : ''}${ro}>`;
  const radio = (id) => `<td><input type="radio" name="ctdatum" data-dt value="${esc(id)}" title="ตั้งเป็นจุด ±0.000"${ro}></td>`;
  const del = (t, i) => editable ? `<td><button class="icon-btn" data-del="${t}" data-i="${i}" title="ลบแถว">✕</button></td>` : '<td></td>';
  function rXY() {
    q('[data-body=xy]').innerHTML = data.xy.map((p, i) => `<tr>${radio(pid(p, i, 'P'))}<td class="i">${i + 1}</td><td>${inp('xy', i, 'id', p.id)}</td><td>${inp('xy', i, 'x', p.x, 'X (E)')}</td><td>${inp('xy', i, 'y', p.y, 'Y (N)')}</td><td>${inp('xy', i, 'rd', p.rd, `ค่าอ่านไม้ ${esc(pid(p, i, 'P'))}`)}</td><td>${inp('xy', i, 'ls', p.ls, 'int', '1')}</td><td class="zc" data-z="xy${i}"></td><td>${inp('xy', i, 'code', p.code)}</td>${del('xy', i)}</tr>`).join('');
  }
  function rST() {
    q('.ct-st-list').innerHTML = data.setups.map((s, i) => `<div class="ct-st-card">
      <div class="ct-row"><label>ชื่อจุดตั้งกล้อง${inp('setups', i, 'id', s.id)}</label>${editable ? `<button class="icon-btn" data-del="setups" data-i="${i}" title="ลบ">✕</button>` : ''}</div>
      <div class="ct-grid"><label>E${inp('setups', i, 'e', s.e, 'E จุดตั้งกล้อง')}</label><label>N${inp('setups', i, 'n', s.n, 'N จุดตั้งกล้อง')}</label>
        <label>อ้างอิงทิศด้วย<select class="inp" data-t="setups" data-i="${i}" data-k="bsMode"${ro}><option value="az"${s.bsMode !== 'pt' ? ' selected' : ''}>อะซิมุท BS</option><option value="pt"${s.bsMode === 'pt' ? ' selected' : ''}>พิกัดจุด BS</option></select></label>
        ${s.bsMode === 'pt' ? `<label>E ของ BS${inp('setups', i, 'bsE', s.bsE, 'E ของ BS')}</label><label>N ของ BS${inp('setups', i, 'bsN', s.bsN, 'N ของ BS')}</label>` : `<label>อะซิมุทไป BS${inp('setups', i, 'bsAz', s.bsAz, 'อะซิมุทไป BS')}</label>`}
        <label>มุมราบที่ตั้งไว้ที่ BS${inp('setups', i, 'bsHA', s.bsHA, 'มุมราบที่ BS')}</label></div><div class="hint" data-or="${i}"></div></div>`).join('');
  }
  function rSH() {
    const opts = data.setups.map(s => s.id);
    q('[data-body=shots]').innerHTML = data.shots.map((s, i) => `<tr>${radio(pid(s, i, 'T'))}<td class="i">${i + 1}</td><td>${inp('shots', i, 'id', s.id)}</td>
      <td><select class="inp" data-t="shots" data-i="${i}" data-k="st"${ro}>${opts.map(o => `<option${o === s.st ? ' selected' : ''}>${esc(o)}</option>`).join('')}${opts.includes(s.st) ? '' : `<option selected value="${esc(s.st)}">${esc(s.st || '–')}</option>`}</select></td>
      <td>${inp('shots', i, 'ha', s.ha, 'มุมราบ HA')}</td><td>${inp('shots', i, 'va', s.va, 'มุมดิ่ง VA', 'ไม่บังคับ')}</td><td>${inp('shots', i, 'sd', s.sd, 'ระยะ')}</td><td>${inp('shots', i, 'rd', s.rd, `ค่าอ่านไม้ ${esc(pid(s, i, 'T'))}`)}</td><td>${inp('shots', i, 'ls', s.ls, 'int', '1')}</td>
      <td class="res" data-r="${i}"></td><td>${inp('shots', i, 'code', s.code)}</td>${del('shots', i)}</tr>`).join('');
  }
  function rOpt() {
    qq('[data-o]').forEach(el => { const v = data.opt[el.dataset.o]; if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? ''; });
    q('[data-d=datumVal]').value = data.datumVal ?? '0.000';
    q('.ct-chips').innerHTML = ['0.1', '0.25', '0.5', '1'].map(v => `<button class="btn sm ${+v === +data.opt.iv ? 'primary' : ''}" data-iv="${v}"${ro}>${v}</button>`).join('');
  }
  const renderAll = () => { rXY(); rST(); rSH(); rOpt(); };

  // ---------------- compute + side panel
  let M = null, needFit = true;
  function update() {
    M = computeSurvey(data);
    const el = id => M.lv.elev.get(id);
    data.xy.forEach((p, i) => { const c = q(`[data-z="xy${i}"]`); if (c) { const e = el(pid(p, i, 'P')); c.textContent = e ? sgn(e.z) : (isFinite(num(p.rd)) ? '?' : ''); } });
    M.tsr.forEach((r, i) => { const c = q(`[data-r="${i}"]`); if (!c) return; const e = el(pid(data.shots[i], i, 'T'));
      c.classList.toggle('err', !!r.err); c.textContent = r.err ? r.err : `E ${f3(r.e)}  N ${f3(r.n)}\nระดับ ${e ? sgn(e.z) : '–'}`; });
    qq('input[data-dt]').forEach(r => { r.checked = r.value === M.datum; r.closest('tr').classList.toggle('dt', r.checked); });
    const sel = q('[data-d=datum]'), ids = [...new Set(M.reads.map(r => r.id))];
    if (document.activeElement !== sel) sel.innerHTML = ids.length ? ids.map(id => `<option${id === M.datum ? ' selected' : ''}>${esc(id)}</option>`).join('') : '<option value="">– ยังไม่มีค่าอ่านไม้สตาฟ –</option>';
    const his = [...M.lv.HI].sort((a, b) => a[0].localeCompare(b[0], 'th', { numeric: true }));
    q('.ct-lv').innerHTML = (M.datum ? `จุด <b>${esc(M.datum)}</b> = ${sgn(M.dval)} ม.` : 'ยังไม่มีจุดอ้างอิง') +
      (his.length ? ` · ระดับแนวเล็งกล้อง: ${his.map(([g, hv]) => `ครั้งที่ ${esc(g)} = ${sgn(hv)}`).join(', ')}` : '') +
      (M.lv.unlinked.length ? ` · <span class="bad">ครั้งที่ ${M.lv.unlinked.map(esc).join(', ')} ยังไม่เชื่อม</span>` : '');
    data.setups.forEach((s, i) => { const o = q(`[data-or="${i}"]`); if (o) { const a = Topo.bsAzimuth(s, data.opt.angFmt); o.textContent = isFinite(a) ? `อะซิมุทไปจุด BS = ${Topo.dms(a)}` : 'ยังกำหนดทิศอ้างอิงไม่ครบ'; } });
    const ref = num(data.opt.ref), v = Topo.volume(M.P, M.Z, M.T, ref), lines = M.levels.reduce((a, l) => a + l.lines.length, 0);
    q('.ct-stats').innerHTML = `<div><b>${M.pts.length}</b><span>จุดที่ใช้สร้างพื้นผิว</span></div>
      <div><b>${M.pts.length ? sgn(M.zmin) + ' ถึง ' + sgn(M.zmax) : '–'}</b><span>ระดับต่ำสุด ถึง สูงสุด (ม.)</span></div>
      <div><b>${M.levels.length}</b><span>ระดับเส้นชั้น · ${lines} เส้น</span></div>
      <div><b>${v.area ? v.area.toLocaleString('th-TH', { maximumFractionDigits: 1 }) : '–'}</b><span>พื้นที่ TIN (ตร.ม.)</span></div>
      ${isFinite(ref) && M.T.length ? `<div><b class="sm">ขุด ${v.cut.toLocaleString('th-TH', { maximumFractionDigits: 2 })} · ถม ${v.fill.toLocaleString('th-TH', { maximumFractionDigits: 2 })}</b><span>ลบ.ม. (ประมาณจาก TIN)</span></div>` : ''}
      ${M.warn.length ? `<div class="bad">${esc(M.warn.join(' · '))}</div>` : ''}`;
    const msg = q('.ct-msg'); msg.hidden = M.T.length > 0;
    msg.textContent = M.pts.length < 3 ? 'ต้องมีจุดที่มีทั้งพิกัดและค่าอ่านไม้สตาฟอย่างน้อย 3 จุด' : 'จุดเรียงในแนวเดียวกันหรือถูกตัดขอบหมด สร้างพื้นผิวไม่ได้';
    const dirty = JSON.stringify(data) !== saved;
    q('.ct-st').textContent = dirty ? 'ยังไม่ได้บันทึก' : '';
    if (needFit && W) { fit(); needFit = false; }
    req();
  }
  function commit() { const j = JSON.stringify(data); if (hist[hist.length - 1] !== j) { hist.push(j); if (hist.length > 80) hist.shift(); } }
  function undo() { if (hist.length < 2) return; hist.pop(); data = JSON.parse(hist[hist.length - 1]); renderAll(); update(); }
  let tmr = 0;
  const later = () => { clearTimeout(tmr); tmr = setTimeout(() => { commit(); update(); }, 250); };

  // ---------------- map (survey coordinates, N up)
  const cv = q('canvas'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, view = { cx: 0, cy: 0, s: 1 }, hover = null, raf = 0, off = null, pick = false, near = -1;
  const ro2 = new ResizeObserver(() => { const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1; W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); if (needFit && M?.P.length) { fit(); needFit = false; } req(); });
  ro2.observe(cv);
  const sx = x => W / 2 + (x - view.cx) * view.s, sy = y => H / 2 - (y - view.cy) * view.s;
  const wx = X => view.cx + (X - W / 2) / view.s, wy = Y => view.cy - (Y - H / 2) / view.s;
  function fit() {
    const all = M.P.concat(M.noZ, M.st); if (!all.length || !W) return;
    const xs = all.map(p => p.x), ys = all.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2; view.s = Math.min((W - 70) / ((x1 - x0) || 10), (H - 70) / ((y1 - y0) || 10));
  }
  function req() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  function niceStep(r) { const p = 10 ** Math.floor(Math.log10(r)); for (const m of [1, 2, 5, 10]) if (m * p >= r) return m * p; return 10 * p; }
  function draw() {
    if (!W || !M) return; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const o = data.opt, { P, Z, T } = M;
    if (o.fill && T.length) {
      const k = 2, rw = Math.ceil(W / k), rh = Math.ceil(H / k);
      off ||= document.createElement('canvas'); off.width = rw; off.height = rh;
      const oc = off.getContext('2d'), img = oc.createImageData(rw, rh), d = img.data, cache = new Map(), span = (M.zmax - M.zmin) || 1;
      const band = b => { if (!cache.has(b)) cache.set(b, ramp((M.base + (b + 0.5) * M.iv - M.zmin) / span)); return cache.get(b); };
      for (const [a, b, c] of T) {
        const ax = sx(P[a].x) / k, ay = sy(P[a].y) / k, bx = sx(P[b].x) / k, by = sy(P[b].y) / k, cx = sx(P[c].x) / k, cy = sy(P[c].y) / k;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(rw - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(rh - 1, Math.ceil(Math.max(ay, by, cy)));
        if (x0 > x1 || y0 > y1) continue;
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-9) continue;
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const X = px + 0.5, Y = py + 0.5, l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det, l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det, l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          const z = l1 * Z[a] + l2 * Z[b] + l3 * Z[c], rgb = band(Math.floor((z - M.base) / M.iv + 1e-9)), i = (py * rw + px) * 4;
          d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 125;
        }
      }
      oc.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, W, H); ctx.imageSmoothingEnabled = true;
    }
    const all = P.concat(M.noZ);
    if (all.length) {
      const step = niceStep(90 / view.s), dec = Math.max(0, -Math.floor(Math.log10(step)));
      ctx.strokeStyle = '#dde2e8'; ctx.lineWidth = 1; ctx.fillStyle = '#7d8896'; ctx.font = '11px Sarabun, sans-serif'; ctx.beginPath();
      for (let x = Math.ceil((wx(0) + M.ox) / step) * step; x <= wx(W) + M.ox; x += step) { const X = Math.round(sx(x - M.ox)) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, H); }
      for (let y = Math.ceil((wy(H) + M.oy) / step) * step; y <= wy(0) + M.oy; y += step) { const Y = Math.round(sy(y - M.oy)) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(W, Y); }
      ctx.stroke(); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      for (let x = Math.ceil((wx(0) + M.ox) / step) * step; x <= wx(W) + M.ox; x += step) ctx.fillText('E ' + x.toFixed(dec), sx(x - M.ox) + 3, 3);
      for (let y = Math.ceil((wy(H) + M.oy) / step) * step; y <= wy(0) + M.oy; y += step) ctx.fillText('N ' + y.toFixed(dec), 3, sy(y - M.oy) + 2);
    }
    if (o.tin && T.length) { ctx.strokeStyle = '#7d8896'; ctx.lineWidth = 0.6; ctx.beginPath(); for (const [a, b, c] of T) { ctx.moveTo(sx(P[a].x), sy(P[a].y)); ctx.lineTo(sx(P[b].x), sy(P[b].y)); ctx.lineTo(sx(P[c].x), sy(P[c].y)); ctx.closePath(); } ctx.stroke(); }
    for (const lv of M.levels) {
      ctx.strokeStyle = lv.major ? CT_COLOR.major : CT_COLOR.minor; ctx.lineWidth = lv.major && M.major > 1 ? 1.9 : 1; ctx.lineJoin = 'round'; ctx.beginPath();
      for (const ln of lv.lines) { ln.draw.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))); if (ln.closed) ctx.closePath(); }
      ctx.stroke();
    }
    if (o.lbl) {
      const dec = decOf(M.iv); ctx.font = '700 12px Sarabun, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4;
      for (const lv of M.levels) { if (!lv.major) continue;
        for (const ln of lv.lines) {
          const s = ln.draw.map(([x, y]) => [sx(x), sy(y)]), cum = [0]; for (let i = 1; i < s.length; i++) cum.push(cum[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
          const len = cum[cum.length - 1]; if (len < 110) continue; const n = Math.max(1, Math.floor(len / 420));
          for (let qn = 1; qn <= n; qn++) { const at = len * qn / (n + 1); let i = cum.findIndex(c => c >= at); if (i < 1) i = 1;
            const [x0, y0] = s[i - 1], [x1, y1] = s[i], f = (at - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), X = x0 + (x1 - x0) * f, Y = y0 + (y1 - y0) * f;
            if (X < 0 || Y < 0 || X > W || Y > H) continue; let ang = Math.atan2(y1 - y0, x1 - x0); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
            ctx.save(); ctx.translate(X, Y); ctx.rotate(ang); ctx.strokeStyle = '#fff'; ctx.strokeText(lv.L.toFixed(dec), 0, 0); ctx.fillStyle = CT_COLOR.major; ctx.fillText(lv.L.toFixed(dec), 0, 0); ctx.restore(); }
        } }
    }
    ctx.font = '11px Sarabun, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3;
    if (o.pts) {
      M.pts.forEach((p, i) => { const X = sx(P[i].x), Y = sy(P[i].y); if (X < -10 || Y < -10 || X > W + 10 || Y > H + 10) return;
        ctx.fillStyle = p.src === 'xy' ? '#16202c' : CT_COLOR.datum; ctx.beginPath(); ctx.arc(X, Y, 2.6, 0, 7); ctx.fill();
        if (o.ptLbl) { const t = `${p.id} ${sgn(p.z)}`; ctx.strokeStyle = '#fff'; ctx.strokeText(t, X + 4, Y - 2); ctx.fillStyle = '#16202c'; ctx.fillText(t, X + 4, Y - 2); } });
      for (const p of M.noZ) { const X = sx(p.x), Y = sy(p.y); ctx.strokeStyle = '#c62828'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X, Y, 4, 0, 7); ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.strokeText(p.id, X + 6, Y - 2); ctx.fillStyle = '#c62828'; ctx.fillText(p.id, X + 6, Y - 2); }
      for (const s of M.st) { const X = sx(s.x), Y = sy(s.y); ctx.fillStyle = CT_COLOR.datum; ctx.beginPath(); ctx.moveTo(X, Y - 8); ctx.lineTo(X + 7, Y + 5); ctx.lineTo(X - 7, Y + 5); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeText(s.id, X + 9, Y - 2); ctx.fillStyle = '#16202c'; ctx.fillText(s.id, X + 9, Y - 2); }
    }
    const di = M.pts.findIndex(p => p.id === M.datum);
    if (di >= 0) { const X = sx(P[di].x), Y = sy(P[di].y); ctx.strokeStyle = CT_COLOR.datum; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(X, Y, 8, 0, 7); ctx.moveTo(X - 12, Y); ctx.lineTo(X + 12, Y); ctx.moveTo(X, Y - 12); ctx.lineTo(X, Y + 12); ctx.stroke();
      const t = `${M.datum} ${sgn(M.dval)}`; ctx.font = '700 12px Sarabun, sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.strokeText(t, X + 12, Y - 8); ctx.fillStyle = CT_COLOR.datum; ctx.fillText(t, X + 12, Y - 8); }
    if (all.length) {
      ctx.fillStyle = '#16202c'; ctx.beginPath(); ctx.moveTo(W - 26, 22); ctx.lineTo(W - 18, 44); ctx.lineTo(W - 26, 39); ctx.lineTo(W - 34, 44); ctx.closePath(); ctx.fill();
      ctx.font = '700 12px Sarabun, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('N', W - 26, 47);
      const L = niceStep(110 / view.s), px = L * view.s, Y = H - 56, X = W - 20 - px;
      ctx.fillRect(X, Y, px, 4); ctx.fillStyle = '#fff'; ctx.fillRect(X + px / 2, Y + 1, px / 2 - 1, 2);
      ctx.fillStyle = '#16202c'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(`${L} ม.`, W - 20, Y - 2);
    }
    if (pick && near >= 0 && P[near]) { const X = sx(P[near].x), Y = sy(P[near].y); ctx.strokeStyle = CT_COLOR.datum; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(X, Y, 11, 0, 7); ctx.stroke(); }
    if (hover && !pick) { ctx.strokeStyle = CT_COLOR.datum; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(hover.X, hover.Y, 6, 0, 7); ctx.stroke(); }
  }
  const nearest = (X, Y) => { let b = -1, bd = 22 * 22; M.pts.forEach((p, i) => { const d = (sx(M.P[i].x) - X) ** 2 + (sy(M.P[i].y) - Y) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  const readEl = q('.ct-read'), HINT = readEl.textContent;
  const setPick = (on) => { pick = on && editable; q('[data-a=pick]').setAttribute('aria-pressed', pick); q('[data-a=pick]').classList.toggle('primary', pick); near = -1; readEl.textContent = pick ? 'คลิกที่จุดสำรวจเพื่อตั้งเป็นจุดอ้างอิง ±0.000 (Esc เพื่อยกเลิก)' : HINT; req(); };
  const ptrs = new Map(); let pinch = null, down = null;
  const zoomAt = (X, Y, f) => { const x = wx(X), y = wy(Y); view.s = Math.max(1e-4, Math.min(1e5, view.s * f)); view.cx = x - (X - W / 2) / view.s; view.cy = y + (Y - H / 2) / view.s; req(); };
  cv.addEventListener('pointerdown', e => { down = { x: e.offsetX, y: e.offsetY, moved: false }; cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; } });
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (down && Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 5) down.moved = true;
    if (p && ptrs.size === 1) { view.cx -= (e.offsetX - p.x) / view.s; view.cy += (e.offsetY - p.y) / view.s; p.x = e.offsetX; p.y = e.offsetY; req(); return; }
    if (p && ptrs.size === 2) { p.x = e.offsetX; p.y = e.offsetY; const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch?.d) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.d); pinch = { d }; return; }
    if (!M) return;
    const x = wx(e.offsetX), y = wy(e.offsetY), r = M.T.length ? Topo.sample(M.P, M.Z, M.T, x, y) : null;
    if (pick) { near = nearest(e.offsetX, e.offsetY); readEl.textContent = near >= 0 ? `คลิกเพื่อตั้ง ${M.pts[near].id} เป็นจุด ±0.000` : 'เลื่อนไปใกล้จุดสำรวจแล้วคลิก (Esc เพื่อยกเลิก)'; }
    else readEl.textContent = `E ${(x + M.ox).toFixed(3)}  N ${(y + M.oy).toFixed(3)}  ·  ${r ? `ระดับ ≈ ${sgn(r.z)} ม.  ·  ความชัน ${r.slope.toFixed(1)}%` : 'นอกพื้นที่สำรวจ'}`;
    hover = r ? { X: e.offsetX, Y: e.offsetY } : null; req();
  });
  const up = e => {
    if (pick && e.type === 'pointerup' && down && !down.moved && ptrs.size === 1) { const i = nearest(e.offsetX, e.offsetY); if (i >= 0) { data.datum = M.pts[i].id; commit(); update(); setPick(false); readEl.textContent = `ตั้ง ${data.datum} เป็นจุดอ้างอิง ±0.000 แล้ว`; } }
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; down = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { hover = null; near = -1; req(); });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  // ---------------- edits
  root.addEventListener('input', e => {
    const el = e.target; if (!editable) return;
    if (el.dataset.t && el.tagName === 'INPUT' && el.type !== 'radio') {
      const t = el.dataset.t, i = +el.dataset.i, k = el.dataset.k, row = data[t][i]; if (!row) return;
      if (k === 'id' && t !== 'setups') { const pre = t === 'shots' ? 'T' : 'P', old = pid(row, i, pre), nw = String(el.value).trim() || pre + (i + 1);
        if (data.datum === old) data.datum = nw; const rd = el.closest('tr')?.querySelector('input[data-dt]'); if (rd) rd.value = nw; }
      if (t === 'setups' && k === 'id') data.shots.forEach(s => { if (s.st === row.id) s.st = el.value; });
      row[k] = el.value; later(); return;
    }
    if (el.dataset.o && el.type !== 'checkbox' && el.tagName === 'INPUT') { data.opt[el.dataset.o] = el.value; later(); return; }
    if (el.dataset.d === 'datumVal') { data.datumVal = el.value; later(); }
  });
  root.addEventListener('change', e => {
    const el = e.target; if (!editable) return;
    if (el.matches('input[data-dt]')) { data.datum = el.value; }
    else if (el.dataset.d === 'datum') data.datum = el.value;
    else if (el.dataset.o && (el.type === 'checkbox' || el.tagName === 'SELECT')) data.opt[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value;
    else if (el.dataset.t && el.tagName === 'SELECT') { data[el.dataset.t][+el.dataset.i][el.dataset.k] = el.value; if (el.dataset.k === 'bsMode') { rST(); rSH(); } }
    else if (el.dataset.t && el.dataset.k === 'id' && el.dataset.t === 'setups') { rSH(); }
    else return;
    clearTimeout(tmr); commit(); update();
  });
  const lastId = (arr, pre) => { const m = arr.map(r => String(r.id).match(/^(.*?)(\d+)$/)).filter(Boolean).pop(); return m ? m[1] + (+m[2] + 1) : pre + (arr.length + 1); };
  const blankST = (id) => ({ id, e: '', n: '', bsMode: 'az', bsAz: '', bsE: '', bsN: '', bsHA: '0.0000' });
  function importText(txt) {
    const fmt = q('[data-i=fmt]').value, rep = q('[data-i=mode]').value === 'rep', rows = Topo.parseTable(txt), add = [];
    const isNum = v => v !== undefined && v !== '' && isFinite(Number(v));
    for (const r of rows) {
      if (fmt === 'ts') { if (!isNum(r[4]) || !isNum(r[2])) continue; add.push({ id: r[0] || '', st: r[1] || '', ha: r[2] || '', va: r[3] || '', sd: r[4] || '', rd: r[5] || '', ls: r[6] || '1', code: r.slice(7).join(' ') }); }
      else { if (!((isNum(r[1]) && isNum(r[2])) || isNum(r[3])) || !r[0]) continue; const [e, n] = fmt === 'pnez' ? [r[2], r[1]] : [r[1], r[2]]; add.push({ id: r[0], x: e || '', y: n || '', rd: r[3] || '', ls: r[4] || '1', code: r.slice(5).join(' ') }); }
    }
    const msg = q('.ct-impmsg');
    if (!add.length) { msg.textContent = 'ไม่พบแถวข้อมูลที่อ่านได้ ตรวจรูปแบบคอลัมน์อีกครั้ง'; return; }
    const key = fmt === 'ts' ? 'shots' : 'xy'; data[key] = rep ? add : data[key].concat(add);
    if (fmt === 'ts') for (const s of add) if (s.st && !data.setups.some(x => x.id === s.st)) data.setups.push(blankST(s.st));
    renderAll(); commit(); needFit = true; update();
    msg.textContent = `นำเข้า ${add.length} แถวแล้ว` + (rows.length - add.length ? ` (ข้าม ${rows.length - add.length} แถวที่ไม่ใช่ข้อมูล)` : '');
  }
  const fname = (ext) => safeName(`${projectName ? projectName + ' ' : ''}${floor.name} contour`) + ext;
  async function doExport(kind) {
    if (kind === 'json') { download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), fname('.json')); return; }
    if (!M.pts.length) { toast('ยังไม่มีจุดที่มีค่าระดับ', 'error'); return; }
    if (kind === 'csv') { const t = `ID,E,N,Level (datum ${M.datum}=${M.dval.toFixed(3)}),Source\r\n` + M.pts.map(p => [`"${String(p.id).replace(/"/g, '""')}"`, p.x.toFixed(4), p.y.toFixed(4), p.z.toFixed(4), p.src === 'ts' ? 'total station' : 'xy'].join(',')).join('\r\n'); download(new Blob(['﻿' + t], { type: 'text/csv' }), fname('.csv')); return; }
    if (kind === 'dxf') { download(new Blob([Topo.toDXF({ levels: M.levels, points: M.pts, ox: M.ox, oy: M.oy, smooth: !!data.opt.smooth })], { type: 'application/dxf' }), fname('.dxf')); return; }
    if (kind === 'png') cv.toBlob(b => b && download(b, fname('.png')), 'image/png');
  }
  const save = async () => {
    commit(); await onSave(JSON.parse(JSON.stringify(data)));
    saved = JSON.stringify(data); update(); toast('บันทึกข้อมูลระดับพื้นแล้ว', 'ok');
  };
  const close = async () => {
    if (editable && JSON.stringify(data) !== saved) {
      if (!(await confirmBox('ข้อมูลที่แก้ไขยังไม่ได้บันทึก ต้องการปิดโดยไม่บันทึกใช่ไหม', { ok: 'ปิดโดยไม่บันทึก', danger: true, title: 'ยังไม่ได้บันทึก' }))) return;
    }
    ro2.disconnect(); document.removeEventListener('keydown', onKey); root.remove();
  };
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { qq('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); qq('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; }); return; }
    if (b.dataset.x) { doExport(b.dataset.x); return; }
    if (b.dataset.iv) { data.opt.iv = b.dataset.iv; rOpt(); commit(); update(); return; }
    if (b.dataset.del) { data[b.dataset.del].splice(+b.dataset.i, 1); renderAll(); commit(); update(); return; }
    const a = b.dataset.a;
    if (a === 'close') close();
    else if (a === 'save') save();
    else if (a === 'undo') undo();
    else if (a === 'fit') { fit(); req(); }
    else if (a === 'pick') setPick(!pick);
    else if (a === 'refs') {
      if (editable && JSON.stringify(data) !== saved) { if (!(await confirmBox('ต้องบันทึกข้อมูลก่อนปักจุดอ้างอิงบนแปลน บันทึกเลยไหม', { ok: 'บันทึกแล้วไปต่อ', title: 'บันทึกข้อมูล' }))) return; await save(); }
      onRefs?.();
    }
    else if (a === 'addXY') { const pv = data.xy[data.xy.length - 1]; data.xy.push({ id: lastId(data.xy, 'P'), x: '', y: '', rd: '', ls: pv?.ls || '1', code: '' }); rXY(); commit(); update(); q('[data-body=xy] tr:last-child [data-k=x]')?.focus(); }
    else if (a === 'addSH') { const pv = data.shots[data.shots.length - 1]; data.shots.push({ id: lastId(data.shots, 'T'), st: pv?.st || data.setups[0]?.id || '', ha: '', va: '', sd: '', rd: '', ls: pv?.ls || '1', code: '' }); rSH(); commit(); update(); q('[data-body=shots] tr:last-child [data-k=ha]')?.focus(); }
    else if (a === 'addST') { data.setups.push(blankST('ST' + (data.setups.length + 1))); rST(); rSH(); commit(); update(); }
    else if (a === 'clrXY') { if (await confirmBox('ล้างตารางจุด X, Y ทั้งหมด?', { danger: true, ok: 'ล้าง' })) { data.xy = []; rXY(); commit(); update(); } }
    else if (a === 'clrSH') { if (await confirmBox('ล้างตารางค่าที่ส่องทั้งหมด?', { danger: true, ok: 'ล้าง' })) { data.shots = []; rSH(); commit(); update(); } }
    else if (a === 'imp') importText(q('[data-i=txt]').value);
    else if (a === 'impFile') {
      const fi = h('<input type="file" accept=".csv,.txt,.json,.pnt">');
      fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const txt = await f.text();
        if (/\.json$/i.test(f.name)) { try { const d = JSON.parse(txt); if (!Array.isArray(d.xy)) throw 0; data = fixData(d); renderAll(); commit(); needFit = true; update(); q('.ct-impmsg').textContent = 'เปิดไฟล์ข้อมูลสำรวจแล้ว'; } catch { q('.ct-impmsg').textContent = 'ไฟล์ .json นี้ไม่ใช่ข้อมูลสำรวจของระบบนี้'; } return; }
        q('[data-i=txt]').value = txt; importText(txt); };
      fi.click();
    }
  });
  const onKey = (e) => {
    if (e.key === 'Escape' && pick) { setPick(false); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && editable && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); undo(); }
  };
  document.addEventListener('keydown', onKey);
  renderAll(); update();
  return { close, setData: (d) => { data = fixData(d); saved = JSON.stringify(data); renderAll(); update(); } };
}
