// Field data sheets (paper) for instrument tests — print blank sets in advance, or print sheets that already carry
// the codes of the points pinned on the plan. Columns follow the order of the input fields in the app, so the
// back office types the values in as they are, nothing to work out.
import { $, $$, esc, h, modal, toast, download, safeName, naturalCmp } from './utils.js';

const ORG_TH = 'บริษัท เพอร์ฟอร์มแมกซ์ บิวดิ้ง เซอร์วิซ จำกัด';
const ORG_EN = 'Performax Building Service Co., Ltd.';
const LOGO = 'img/performax-logo.png';
const REV = 'ฉบับ 1 · ธ.ค. 2569';

export const FORMS = [
  { id: 'rebound', type: 'rebound', code: 'PMX-FD-01', title: 'Rebound Hammer — ความแข็งผิวคอนกรีต', land: true },
  { id: 'upv', type: 'upv', code: 'PMX-FD-02', title: 'UPV — ความเร็วคลื่นอัลตราโซนิกในคอนกรีต', land: false },
  { id: 'hardness', type: 'hardness', code: 'PMX-FD-03', title: 'Leeb Hardness — ความแข็งเหล็ก', land: true },
  { id: 'level', type: 'level', code: 'PMX-FD-04', title: 'วัดระดับ (Level Survey)', land: false },
  { id: 'tsCrack', type: 'tsCrack', code: 'PMX-FD-05', title: 'พิกัดรอยร้าวด้วยกล้อง Total Station', land: true, perPin: true },
  { id: 'levelCt', type: 'levelCt', code: 'PMX-FD-06', title: 'ระดับพื้นสำหรับ Contour (พิกัดจากกล้อง Total Station)', land: true, perPin: true },
];

// ---------------------------------------------------------------- page pieces
const ck = (label) => `<span class="ff-ck"><i></i>${label}</span>`;
// 3 label/value pairs per row; a pair with span 3 takes the value cells of the next pair too
function infoTable(cells) {
  const rows = []; let cur = [], used = 0;
  for (const c of cells) {
    const w = c[2] === 3 ? 2 : 1;
    if (used + w > 3) { rows.push(cur); cur = []; used = 0; }
    cur.push(c); used += w;
  }
  if (cur.length) rows.push(cur);
  const col = '<colgroup><col style="width:13%"><col style="width:20.3%"><col style="width:13%"><col style="width:20.3%"><col style="width:13%"><col style="width:20.4%"></colgroup>';
  return `<table class="ff-info">${col}${rows.map(r => `<tr>${r.map(([l, v, span]) => `<th>${l}</th><td${span === 3 ? ' colspan="3"' : ''}>${v ? esc(v) : ''}</td>`).join('')}</tr>`).join('')}</table>`;
}
function page(f, { info, legend = '', body, pageNo }) {
  return `<div class="ff-page${f.land ? ' land' : ''}">
    <header class="ff-head">
      <img class="ff-logo" src="${LOGO}" alt="">
      <div class="ff-ttl"><small>แบบบันทึกข้อมูลภาคสนาม · Field Data Sheet</small><b>${esc(f.title)}</b></div>
      <div class="ff-meta"><div>${f.code}</div><div>${REV}</div><div class="ff-pn">${pageNo}</div></div>
    </header>
    <div class="ff-band"></div>
    ${info}
    ${legend ? `<div class="ff-legend">${legend}</div>` : ''}
    <div class="ff-body">${body}</div>
    <footer class="ff-foot">
      <div class="ff-sign"><span>ผู้บันทึก ..................................................</span><span>ผู้ตรวจสอบ ..................................................</span><span>กรอกเข้า Inspect Recorder แล้ว □ วันที่ .........................</span></div>
      <div class="ff-org"><b>${ORG_TH}</b><span class="en">${ORG_EN}</span><span>กรอกค่าในเว็บตามรหัสจุด ตามลำดับช่องในตารางนี้</span></div>
    </footer>
  </div>`;
}
const baseInfo = (ctx, extra = []) => infoTable([
  ['โครงการ', ctx.project, 3], ['ชั้น / พื้นที่', ctx.floorTxt],
  ['วันที่ทดสอบ', ''], ['ผู้ทดสอบ', ''], ['อากาศ / อุณหภูมิ', ''],
  ['เครื่องมือ (รุ่น)', ''], ['หมายเลขเครื่อง', ''], ['สอบเทียบล่าสุด', ''],
  ...extra,
]);

// plain grid table: cols = [{ h, w, sub?: [labels] }], rows = [[cell…]]
function grid(cols, rows, { rowH = 30, cls = '' } = {}) {
  const two = cols.some(c => c.sub);
  const head1 = cols.map(c => c.sub ? `<th colspan="${c.sub.length}" style="width:${c.w}px">${c.h}</th>` : `<th${two ? ' rowspan="2"' : ''} style="width:${c.w}px">${c.h}</th>`).join('');
  const head2 = two ? `<tr>${cols.filter(c => c.sub).flatMap(c => c.sub.map(s => `<th class="sub">${s}</th>`)).join('')}</tr>` : '';
  const leaf = cols.flatMap(c => c.sub ? c.sub.map(() => c.w / c.sub.length) : [c.w]);
  const tot = leaf.reduce((a, b) => a + b, 0);
  const cg = `<colgroup>${leaf.map(w => `<col style="width:${(w / tot * 100).toFixed(3)}%">`).join('')}</colgroup>`;
  const n = leaf.length;
  const body = rows.map(r => `<tr style="height:${rowH}px">${Array.from({ length: n }, (_, i) => `<td${r[i]?.cls ? ` class="${r[i].cls}"` : ''}>${r[i]?.html ?? esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('');
  return `<table class="ff-grid ${cls}">${cg}<thead><tr>${head1}</tr>${head2}</thead><tbody>${body}</tbody></table>`;
}
const blank = (k) => Array.from({ length: k }, () => []);
const pre = (v) => ({ html: `<span class="ff-pre">${esc(v || '')}</span>` });

// ---------------------------------------------------------------- table forms (one row = one point)
const TABLES = {
  rebound: {
    rows: 13, rowH: 34,
    legend: `<b>ทิศทางการยิง</b> ราบ = แนวราบ · ข90 = ยิงขึ้น 90° · ล90 = ยิงลง 90° · ข45 = ยิงขึ้น 45° · ล45 = ยิงลง 45° &nbsp; <b>สภาพผิว</b> ห = แห้ง · ช = ชื้น · ป = เปียก &nbsp; <b>ค่าที่อ่าน</b> ยิงอย่างน้อย 10 ครั้งต่อจุด ห่างกันไม่น้อยกว่า 25 มม.`,
    cols: [{ h: 'รหัสจุด', w: 78 }, { h: 'ชั้น', w: 62 }, { h: 'ชิ้นส่วน / ตำแหน่ง', w: 150 }, { h: 'ทิศทาง', w: 50 }, { h: 'ผิว', w: 34 },
      { h: 'ค่าที่อ่านได้ (Rebound number)', w: 520, sub: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] }, { h: 'หมายเหตุ', w: 120 }],
    row: (s) => [pre(s.code), pre(s.floor), pre(s.where)],
  },
  upv: {
    rows: 20, rowH: 32,
    legend: `<b>รูปแบบการวัด</b> D = วัดโดยตรง (Direct) · S = กึ่งตรงข้าม (Semi-direct) · I = วัดแบบอ้อม (Indirect) &nbsp; <b>ผิว</b> ห = แห้ง · ช = ชื้น · ป = เปียก &nbsp; กรอกระยะทางและเวลา หรือความเร็วที่อ่านจากเครื่องก็ได้`,
    cols: [{ h: 'รหัสจุด', w: 70 }, { h: 'ชั้น', w: 58 }, { h: 'ชิ้นส่วน / ตำแหน่ง', w: 140 }, { h: 'รูปแบบ<br>D/S/I', w: 44 }, { h: 'ผิว', w: 34 },
      { h: 'ระยะทาง<br>(มม.)', w: 66 }, { h: 'เวลา<br>(μs)', w: 62 }, { h: 'ความเร็ว<br>(m/s)', w: 66 }, { h: 'หมายเหตุ', w: 100 }],
    row: (s) => [pre(s.code), pre(s.floor), pre(s.where)],
  },
  hardness: {
    rows: 13, rowH: 34,
    legend: `<b>เกรดตามแบบ</b> SR24 · SD30 · SD40 · SD50 · SS400 · SS490 · SS540 &nbsp; กรอก HLD และ/หรือ HB รายครั้ง (ถ้ามีแต่ HB เฉลี่ยจากเครื่อง ให้กรอกช่องสุดท้าย) · เจียผิวเหล็กให้เรียบก่อนวัด`,
    cols: [{ h: 'รหัสจุด', w: 72 }, { h: 'ชั้น', w: 56 }, { h: 'ชิ้นส่วน / ตำแหน่ง', w: 130 }, { h: 'เกรด<br>ตามแบบ', w: 54 }, { h: 'ขนาด / หนา<br>(มม.)', w: 60 },
      { h: 'ค่า HLD รายครั้ง', w: 250, sub: ['1', '2', '3', '4', '5'] }, { h: 'ค่า HB รายครั้ง (จากเครื่อง)', w: 250, sub: ['1', '2', '3', '4', '5'] }, { h: 'HB<br>เฉลี่ย', w: 52 }, { h: 'หมายเหตุ', w: 90 }],
    row: (s) => [pre(s.code), pre(s.floor), pre(s.where)],
  },
  level: {
    rows: 21, rowH: 31,
    legend: `ค่าระดับเป็นเมตร (ม.) อ้างอิงจาก BM ที่ระบุ · ถ้าจดเป็นค่าอ่านไม้ ให้ใช้ช่องค่าอ่านไม้แล้วหักกับค่าอ่านที่ BM ก่อนกรอกค่าระดับ`,
    cols: [{ h: 'รหัสจุด', w: 72 }, { h: 'ชั้น', w: 60 }, { h: 'ตำแหน่ง', w: 150 }, { h: 'ค่าอ่านไม้<br>(ม.)', w: 72 }, { h: 'ค่าระดับ<br>(ม.)', w: 78 }, { h: 'อ้างอิงจาก (BM)', w: 110 }, { h: 'หมายเหตุ', w: 120 }],
    row: (s) => [pre(s.code), pre(s.floor), pre(s.where)],
  },
};

function tablePages(f, ctx, stations, pn) {
  const T = TABLES[f.id];
  const list = stations.slice();
  const pages = [];
  const k = Math.max(1, Math.ceil(list.length / T.rows));
  for (let i = 0; i < k; i++) {
    const part = list.slice(i * T.rows, (i + 1) * T.rows).map(T.row);
    while (part.length < T.rows) part.push([]);
    pages.push(page(f, { info: baseInfo(ctx), legend: T.legend, body: grid(T.cols, part, { rowH: T.rowH }), pageNo: pn() }));
  }
  return pages;
}

// ---------------------------------------------------------------- Total Station crack (one sheet per pin / setup)
const DMS = ['°', '′', '″'];
function tsCrackPages(f, ctx, st, pn, extra = 1) {
  const head = infoTable([
    ['รหัสจุด (หมุด)', st?.code || ''], ['ชั้น', st?.floor || ctx.floorTxt], ['พื้นผิว / ชิ้นส่วน', st?.where || ''],
    ['โครงการ', ctx.project], ['รอบการวัด', ''], ['วันที่วัด', ''],
    ['กล้อง (รุ่น / S/N)', ''], ['ชุดตั้งกล้องที่', ''], ['ผู้วัด', ''],
  ], 3);
  const setup = `<div class="ff-box"><b>แบบการวัด (ค่าของชุด)</b> ${ck('ไม่ใช้ปริซึม (ผนัง)')} ${ck('ไม้ปริซึม · ปลายไม้แตะพื้น')} ${ck('ไม้ปริซึม · ปลายไม้แตะเพดาน')}
    <span class="ff-fill">ความสูงกล้อง ............ ม.</span><span class="ff-fill">ความสูงไม้ ............ ม.</span><span class="ff-fill">ค่าแก้ค่าคงที่ปริซึม ......... มม.</span>
    <br><b>มุมราบ</b> ${ck('HR (ตามเข็ม)')} ${ck('HL')} &nbsp; <b>มุมดิ่ง</b> ${ck('Zenith (ราบ = 90°)')} ${ck('มุมจากแนวราบ')} &nbsp; <span class="hint">จุดใดวัดต่างแบบจากชุด ให้เขียนแบบ/ความสูงไม้ในช่องหมายเหตุของจุดนั้น</span></div>`;
  const refT = grid([{ h: 'จุดอ้างอิง', w: 62 }, { h: 'มุมราบ HA', w: 150, sub: DMS }, { h: 'มุมดิ่ง VA', w: 150, sub: DMS }, { h: 'ระยะเอียง SD (ม.)', w: 86 }, { h: 'ใช้', w: 30 }],
    ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'].map(r => [{ html: `<b>${r}</b>` }]), { rowH: 30 });
  const ptCols = [{ h: 'เส้น', w: 52 }, { h: 'ลำดับ', w: 44 }, { h: 'มุมราบ HA', w: 140, sub: DMS }, { h: 'มุมดิ่ง VA', w: 140, sub: DMS }, { h: 'SD (ม.)', w: 74 }, { h: 'กว้าง<br>(มม.)', w: 46 }, { h: 'หมายเหตุ', w: 90 }];
  const close = `<div class="ff-box small"><b>3 ตรวจปิดงาน (ไม่บังคับ)</b> ยิงจุดอ้างอิง ......... ซ้ำ &nbsp; HA ......°......′......″ &nbsp; VA ......°......′......″ &nbsp; SD ............ ม.</div>`;
  const legend = `ลำดับขั้นในเว็บ: <b>1 จุดอ้างอิง</b> (R1–R4 ขึ้นไป ยิงก่อนเสมอ) → <b>2 จุดรอยร้าว</b> (เส้นละหลายจุด เรียงลำดับ 1, 2, 3 … ใช้ทศนิยมได้ เช่น 10.5 = จุดแยก · เส้นขอบโครงสร้างเขียน “ขอบ” ในหมายเหตุ) → <b>3 ตรวจปิดงาน</b> · ย้ายกล้อง = เริ่มแผ่นใหม่ ใช้ 2 จุดท้ายของชุดเดิมเป็นจุดเชื่อม`;
  const pages = [page(f, { info: head + setup, legend, pageNo: pn(),
    body: `<div class="ff-two"><div><h5>1 จุดอ้างอิง</h5>${refT}${close}</div><div><h5>2 จุดรอยร้าว</h5>${grid(ptCols, blank(15), { rowH: 30 })}</div></div>` })];
  for (let i = 0; i < extra; i++) {
    pages.push(page(f, { info: infoTable([['รหัสจุด (หมุด)', st?.code || ''], ['ชั้น', st?.floor || ctx.floorTxt], ['ชุดตั้งกล้องที่', ''], ['โครงการ', ctx.project], ['รอบการวัด', ''], ['แผ่นต่อ', `${i + 2}`]], 3), pageNo: pn(),
      body: `<h5>2 จุดรอยร้าว (ต่อ)</h5><div class="ff-two">${grid(ptCols, blank(19), { rowH: 30 })}${grid(ptCols, blank(19), { rowH: 30 })}</div>` }));
  }
  return pages;
}

// ---------------------------------------------------------------- level survey for contour, positions from Total Station
function levelCtPages(f, ctx, st, pn, extra = 1) {
  const head = infoTable([
    ['รหัสจุด (หมุด)', st?.code || ''], ['ชั้น', st?.floor || ctx.floorTxt], ['พื้นที่สำรวจ', st?.where || ''],
    ['โครงการ', ctx.project], ['วันที่สำรวจ', ''], ['ผู้สำรวจ', ''],
    ['กล้อง Total Station (รุ่น / S/N)', ''], ['กล้องระดับ (รุ่น / S/N)', ''], ['ไม้สตาฟ', ''],
  ], 3);
  const set = `<div class="ff-box"><b>รูปแบบมุม</b> ${ck('องศา.ลิปดาฟิลิปดา (เช่น 123.4530)')} ${ck('องศาทศนิยม')} &nbsp; <b>มุมดิ่งที่อ่าน</b> ${ck('มุมเซนิธ (ราบ = 90°)')} ${ck('มุมเงย/กด (ราบ = 0°)')}
    &nbsp; <b>จุดอ้างอิงระดับ ±0.000</b> จุด ............ กำหนดระดับ ............ ม.
    <br><span class="hint">กล้อง Total Station ใช้หาพิกัด X, Y เท่านั้น ระดับคิดจากค่าอ่านไม้สตาฟ (ระดับ = ค่าอ่านที่จุดอ้างอิง − ค่าอ่านที่จุดนั้น) · ย้ายกล้องระดับ: เปลี่ยน “ตั้งกล้องระดับครั้งที่” และอ่านจุดเดิมซ้ำอย่างน้อย 1 จุด · ไม่ใส่มุมดิ่ง = ระยะที่จดเป็นระยะราบ</span></div>`;
  const stT = grid([{ h: 'จุดตั้งกล้อง', w: 60 }, { h: 'E', w: 80 }, { h: 'N', w: 80 }, { h: 'อ้างอิงทิศ<br>อะซิมุท / พิกัด BS', w: 90 }, { h: 'อะซิมุทไป BS', w: 86 }, { h: 'E ของ BS', w: 80 }, { h: 'N ของ BS', w: 80 }, { h: 'HA ที่ส่อง BS', w: 86 }],
    [[{ html: '<b>ST1</b>' }], [{ html: '<b>ST2</b>' }], [{ html: '<b>ST3</b>' }]], { rowH: 28 });
  const shCols = [{ h: 'รหัสจุด', w: 62 }, { h: 'จุดตั้ง<br>กล้อง', w: 48 }, { h: 'มุมราบ HA', w: 92 }, { h: 'มุมดิ่ง VA', w: 92 }, { h: 'ระยะ SD / HD<br>(ม.)', w: 80 }, { h: 'ค่าอ่านไม้<br>(ม.)', w: 74 }, { h: 'ตั้งกล้อง<br>ระดับครั้งที่', w: 58 }, { h: 'หมายเหตุ', w: 100 }];
  const pages = [page(f, { info: head + set, pageNo: pn(),
    body: `<h5>จุดตั้งกล้อง Total Station</h5>${stT}<h5>ค่าที่ส่องเป้าปริซึม + ค่าอ่านไม้สตาฟ</h5><div class="ff-two">${grid(shCols, blank(10), { rowH: 28 })}${grid(shCols, blank(10), { rowH: 28 })}</div>` })];
  for (let i = 0; i < extra; i++) {
    pages.push(page(f, { info: infoTable([['รหัสจุด (หมุด)', st?.code || ''], ['ชั้น', st?.floor || ctx.floorTxt], ['พื้นที่สำรวจ', st?.where || ''], ['โครงการ', ctx.project], ['วันที่สำรวจ', ''], ['แผ่นต่อ', `${i + 2}`]], 3), pageNo: pn(),
      body: `<h5>ค่าที่ส่องเป้าปริซึม + ค่าอ่านไม้สตาฟ (ต่อ)</h5><div class="ff-two">${grid(shCols, blank(19), { rowH: 30 })}${grid(shCols, blank(19), { rowH: 30 })}</div>` }));
  }
  return pages;
}

// ---------------------------------------------------------------- build
// opts: { forms: [ids], filled: bool, floorIds: [..] | null, extra: continuation sheets per pin/blank set }
export function buildFormPages({ project, floors, tests }, opts) {
  const floorName = new Map(floors.map(f => [f.id, f.name]));
  const order = new Map(floors.map((f, i) => [f.id, i]));
  const chosen = opts.floorIds ? floors.filter(f => opts.floorIds.includes(f.id)) : [];
  const ctx = { project: project.name || '', floorTxt: opts.filled && chosen.length && chosen.length <= 3 ? chosen.map(f => f.name).join(', ') : '' };
  const html = [];
  let n = 0;
  const pn = () => `หน้า ${++n} / {{N}}`;
  for (const id of opts.forms) {
    const f = FORMS.find(x => x.id === id); if (!f) continue;
    let sts = [];
    if (opts.filled) {
      sts = tests.filter(t => t.tests?.[f.type] && (!opts.floorIds || opts.floorIds.includes(t.floorId)))
        .map(t => ({ code: t.codes?.[f.type] || t.code || '', floor: floorName.get(t.floorId) || '', where: [t.element, t.place].filter(Boolean).join(' · '), o: order.get(t.floorId) ?? 999 }))
        .sort((a, b) => a.o - b.o || naturalCmp(a.code, b.code));
      if (!sts.length && f.perPin) continue; // nothing pinned for this sheet type
    }
    if (f.perPin) {
      const list = opts.filled ? sts : [null];
      for (const s of list) html.push(...(f.id === 'tsCrack' ? tsCrackPages(f, ctx, s, pn, opts.extra ?? 1) : levelCtPages(f, ctx, s, pn, opts.extra ?? 1)));
    } else {
      if (opts.filled && !sts.length) continue;
      html.push(...tablePages(f, ctx, sts, pn));
    }
  }
  return html.map(p => p.replace('{{N}}', String(n)));
}

// ---------------------------------------------------------------- styles (screen preview, print and PDF capture)
const CSS = `
.ff-wrap { background:#e5e7eb; padding:16px; display:flex; flex-direction:column; align-items:center; gap:16px; }
.ff-page { width:794px; height:1123px; background:#fff; box-shadow:0 2px 10px rgba(0,0,0,.15); padding:30px 34px 22px; box-sizing:border-box; display:flex; flex-direction:column; font-family:Sarabun, 'TH SarabunPSK', sans-serif; color:#111; font-size:13px; position:relative; }
.ff-page.land { width:1123px; height:794px; padding:24px 34px 18px; }
.ff-head { display:flex; align-items:center; gap:14px; }
.ff-logo { height:46px; width:auto; }
.ff-ttl { flex:1; display:flex; flex-direction:column; line-height:1.25; }
.ff-ttl small { color:#2e368e; font-weight:600; letter-spacing:.2px; font-size:12px; }
.ff-ttl b { font-size:19px; color:#111; }
.ff-meta { text-align:right; font-size:11.5px; color:#444; line-height:1.4; border-left:3px solid #009fd5; padding-left:10px; }
.ff-meta div:first-child { font-weight:700; color:#2e368e; font-size:13px; }
.ff-pn { font-weight:600; }
.ff-band { height:5px; margin:8px 0 8px; background:linear-gradient(90deg,#2e368e 0 62%,#009fd5 62% 100%); border-radius:2px; }
.ff-info { width:100%; border-collapse:collapse; margin-bottom:6px; table-layout:fixed; }
.ff-info th { background:#eef1fa; color:#2e368e; font-weight:600; text-align:left; font-size:11.5px; padding:2px 6px; border:1px solid #9aa3c7; line-height:1.2; }
.ff-info td { border:1px solid #9aa3c7; padding:3px 6px; height:22px; font-size:13px; font-weight:600; }
.ff-legend { font-size:11.5px; color:#333; background:#f6f8fc; border-left:3px solid #009fd5; padding:4px 8px; margin-bottom:6px; line-height:1.45; }
.ff-body { flex:1; min-height:0; overflow:hidden; }
.ff-body h5 { margin:6px 0 3px; font-size:13px; color:#2e368e; }
.ff-grid { border-collapse:collapse; width:100%; table-layout:fixed; }
.ff-grid th { background:#2e368e; color:#fff; font-weight:600; font-size:12px; padding:3px 2px; border:1px solid #2e368e; line-height:1.2; text-align:center; }
.ff-grid th.sub { background:#dbe3f5; color:#2e368e; border:1px solid #9aa3c7; font-size:11.5px; }
.ff-grid td { border:1px solid #8b93b8; padding:0 4px; font-size:13px; vertical-align:middle; }
.ff-grid tbody tr:nth-child(even) td { background:#fafbfe; }
.ff-pre { font-weight:700; color:#111; font-size:12.5px; }
.ff-two { display:flex; gap:12px; align-items:flex-start; }
.ff-two > * { flex:1; min-width:0; }
.ff-box { border:1px solid #9aa3c7; border-radius:4px; padding:5px 8px; font-size:12px; line-height:1.7; margin-bottom:6px; }
.ff-box.small { margin-top:6px; }
.ff-box .hint { color:#555; font-size:11px; }
.ff-ck { display:inline-flex; align-items:center; gap:3px; margin-right:8px; white-space:nowrap; }
.ff-ck i { width:11px; height:11px; border:1.3px solid #333; display:inline-block; border-radius:2px; }
.ff-fill { margin-left:10px; white-space:nowrap; }
.ff-foot { margin-top:8px; font-size:11.5px; }
.ff-sign { display:flex; justify-content:space-between; gap:12px; padding:6px 0 5px; color:#222; }
.ff-org { border-top:2px solid #2e368e; padding-top:4px; color:#2e368e; display:flex; justify-content:space-between; gap:10px; font-size:11px; }
.ff-org span { color:#666; }
.ff-org span.en { color:#2e368e; font-weight:600; }
@media print {
  @page { margin:0; }
  body > *:not(.ff-print) { display:none !important; }
  .ff-print { display:block !important; }
  .ff-print .ff-page { box-shadow:none; break-after:page; page-break-after:always; margin:0; }
}
.ff-print { display:none; }
`;
// drop trailing empty rows until every sheet fits its page (row counts above are generous on purpose)
export function fitPages(root) {
  for (const pg of $$('.ff-page', root)) {
    const body = $('.ff-body', pg);
    let guard = 200;
    while (body.scrollHeight > body.clientHeight + 1 && guard--) {
      const grids = $$('.ff-grid', body).filter(t => t.tBodies[0]?.rows.length > 3);
      const free = grids.filter(t => { const r = t.tBodies[0].rows; const last = r[r.length - 1]; return !last.querySelector('.ff-pre,b'); });
      if (!free.length) break;
      // take from the tallest table(s) so side-by-side tables stay equal
      const maxR = Math.max(...free.map(t => t.tBodies[0].rows.length));
      free.filter(t => t.tBodies[0].rows.length === maxR).forEach(t => t.tBodies[0].rows[t.tBodies[0].rows.length - 1].remove());
    }
  }
}
function ensureCss() { if (!$('#ffCss')) document.head.appendChild(h(`<style id="ffCss">${CSS}</style>`)); }

// print through the browser (vector text, best quality; iPad: share → print / save PDF)
function printPages(pages, land) {
  ensureCss();
  $('.ff-print')?.remove();
  $('#ffPageCss')?.remove();
  const box = h(`<div class="ff-print">${pages.join('')}</div>`);
  document.body.appendChild(box);
  box.style.cssText = 'display:block;position:absolute;left:-99999px;top:0'; fitPages(box); box.style.cssText = '';
  // named pages give each sheet its own orientation (Chrome/Edge); browsers without them use the set's main orientation
  document.head.appendChild(h(`<style id="ffPageCss">@media print { @page { size: A4 ${land ? 'landscape' : 'portrait'}; margin: 0; } @page ffland { size: A4 landscape; margin: 0; } @page ffport { size: A4 portrait; margin: 0; } .ff-print .ff-page { page: ffport; } .ff-print .ff-page.land { page: ffland; } }</style>`));
  setTimeout(() => { window.print(); setTimeout(() => { box.remove(); $('#ffPageCss')?.remove(); }, 1500); }, 300);
}

async function pagesPdf(pageEls, title, onPage) {
  const { loadScript } = await import('./utils.js');
  await loadScript('vendor/html2canvas.min.js');
  await loadScript('vendor/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf;
  let pdf = null;
  for (let i = 0; i < pageEls.length; i++) {
    onPage?.(i + 1, pageEls.length);
    const pg = pageEls[i];
    const land = pg.classList.contains('land');
    const shadow = pg.style.boxShadow; pg.style.boxShadow = 'none';
    const c = await html2canvas(pg, { scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false });
    pg.style.boxShadow = shadow;
    const url = c.toDataURL('image/jpeg', 0.92); c.width = c.height = 0;
    const [w, hh] = land ? [297, 210] : [210, 297];
    if (!pdf) pdf = new jsPDF({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    else pdf.addPage('a4', land ? 'landscape' : 'portrait');
    pdf.addImage(url, 'JPEG', 0, 0, w, hh, undefined, 'FAST');
  }
  pdf.setProperties({ title });
  return pdf.output('blob');
}

// ---------------------------------------------------------------- dialog
// bundle: { project, floors, tests }, curFloorId
export async function fieldFormsDialog(bundle, curFloorId) {
  ensureCss();
  const { project, floors, tests } = bundle;
  const has = (t) => tests.some(s => s.tests?.[t]);
  const pref = JSON.parse(localStorage.getItem('dm_ffPrefs') || '{}');
  const body = h(`<div class="ff-dlg">
    <p class="hint" style="margin:0 0 8px">แบบฟอร์มกระดาษสำหรับจดค่าที่หน้างาน แล้วนำมากรอกในเว็บภายหลัง ช่องในตารางเรียงตามลำดับเดียวกับช่องกรอกในเว็บ</p>
    <div class="fld"><span>1. แบบฟอร์ม</span>
      ${FORMS.map(f => `<label class="ck"><input type="checkbox" name="ffForm" value="${f.id}" ${(pref.forms ? pref.forms.includes(f.id) : true) ? 'checked' : ''}><span>${f.code} · ${esc(f.title)}${has(f.type) ? ` <small class="muted">(ปักไว้ ${tests.filter(s => s.tests?.[f.type]).length} จุด)</small>` : ''}</span></label>`).join('')}
    </div>
    <div class="fld" style="margin-top:8px"><span>2. ข้อมูลในแบบฟอร์ม</span>
      <label class="ck"><input type="radio" name="ffFill" value="filled" ${pref.filled !== false ? 'checked' : ''}><span>ใส่รหัสจุดที่ปักไว้แล้ว (รหัส · ชั้น · ชิ้นส่วน) — ใช้เมื่อปักตำแหน่งในเว็บก่อนแล้วจดค่าลงกระดาษ</span></label>
      <label class="ck"><input type="radio" name="ffFill" value="blank" ${pref.filled === false ? 'checked' : ''}><span>แบบฟอร์มเปล่า — พิมพ์เก็บไว้ หยิบไปใช้หน้างาน</span></label>
    </div>
    <div class="fld ff-fl" style="margin-top:8px"><span>3. ชั้น (เฉพาะแบบใส่รหัสจุด)</span>
      <label class="ck"><input type="radio" name="ffScope" value="cur" checked><span>ชั้นที่เปิดอยู่</span></label>
      <label class="ck"><input type="radio" name="ffScope" value="all"><span>ทุกชั้น</span></label>
    </div>
    <label class="fld" style="margin-top:8px;max-width:360px"><span>4. แผ่นต่อของฟอร์ม Total Station / Contour (ต่อ 1 หมุด)</span>
      <select class="inp" name="ffExtra">${[0, 1, 2, 3].map(k => `<option value="${k}" ${(pref.extra ?? 1) === k ? 'selected' : ''}>${k} แผ่น</option>`).join('')}</select></label>
  </div>`);
  const fl = $('.ff-fl', body);
  const sync = () => { fl.style.opacity = $('[name=ffFill]:checked', body).value === 'filled' ? 1 : 0.45; };
  $$('[name=ffFill]', body).forEach(x => x.onchange = sync); sync();
  const read = () => ({
    forms: $$('[name=ffForm]:checked', body).map(x => x.value),
    filled: $('[name=ffFill]:checked', body).value === 'filled',
    floorIds: $('[name=ffScope]:checked', body).value === 'all' ? null : [curFloorId],
    extra: +$('[name=ffExtra]', body).value,
  });
  modal({ title: '🖨 แบบฟอร์มจดข้อมูลหน้างาน', body, actions: [
    { label: 'ยกเลิก', value: null },
    { label: 'ดูตัวอย่าง / พิมพ์', kind: 'primary', onClick: () => {
      const o = read();
      if (!o.forms.length) { toast('เลือกแบบฟอร์มอย่างน้อย 1 แบบ', 'error'); return false; }
      localStorage.setItem('dm_ffPrefs', JSON.stringify({ forms: o.forms, filled: o.filled, extra: o.extra }));
      const pages = buildFormPages(bundle, o);
      if (!pages.length) { toast('ไม่มีจุดที่ปักไว้สำหรับแบบฟอร์มที่เลือก — เลือก “แบบฟอร์มเปล่า” หรือเปลี่ยนชั้น', 'error', 4500); return false; }
      preview(pages, `${o.filled ? '' : 'แบบฟอร์มเปล่า - '}แบบบันทึกข้อมูลภาคสนาม ${project.name || ''}`.trim());
      return true;
    } },
  ] });
}

export function preview(pages, title) {
  ensureCss();
  const land = pages.every(p => p.includes('ff-page land'));
  const el = h(`<div class="b3d ff-view">
    <div class="b3-bar"><b class="b3-title">แบบฟอร์มจดข้อมูลหน้างาน · ${pages.length} หน้า</b><span class="b3-sp"></span>
      <button class="btn sm" id="ffPrint" type="button">🖨 พิมพ์</button>
      <button class="btn sm primary" id="ffPdf" type="button">⤓ ดาวน์โหลด PDF</button>
      <button class="btn sm ghost" id="ffClose" type="button">ปิด</button></div>
    <div class="ff-wrap" style="overflow:auto;flex:1">${pages.join('')}</div></div>`);
  document.body.appendChild(el);
  fitPages(el);
  $('#ffClose', el).onclick = () => el.remove();
  $('#ffPrint', el).onclick = () => printPages(pages, land);
  $('#ffPdf', el).onclick = async (e) => {
    const b = e.currentTarget; const t0 = b.textContent; b.disabled = true;
    try {
      await document.fonts.ready;
      const blob = await pagesPdf($$('.ff-page', el), title, (i, n) => { b.textContent = `กำลังสร้าง ${i}/${n}…`; });
      download(blob, `${safeName(title)}.pdf`);
      toast('ดาวน์โหลด PDF แล้ว', 'ok');
    } catch (err) { toast('สร้าง PDF ไม่สำเร็จ: ' + err.message, 'error'); }
    finally { b.disabled = false; b.textContent = t0; }
  };
}
