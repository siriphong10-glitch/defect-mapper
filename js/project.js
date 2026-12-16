import { db, uid } from './db.js';
import { defaultTemplates } from './templates.js';
import { naturalCmp } from './utils.js';

export async function newProject(fields) {
  const saved = await db.getMeta('defaultTemplates', null);
  const p = {
    id: uid(),
    name: fields.name,
    code: fields.code || '',
    client: fields.client || '',
    location: fields.location || '',
    inspector: fields.inspector || '',
    inspectDate: fields.inspectDate || '',
    accent: fields.accent || '#1f3a5f',
    coverBlobId: fields.coverBlobId || null,
    numbering: fields.numbering,          // 'auto' | 'manual'
    defaultType: fields.defaultType || 'structural',
    overheadView: fields.overheadView || 'found', // where overhead (soffit) items are presented
    templates: saved ? JSON.parse(JSON.stringify(saved)) : defaultTemplates(),
    testSettings: (await db.getMeta('defaultTestSettings', null)) || undefined,
    floorOrder: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await db.put('projects', p);
  return p;
}

export async function touch(project) {
  project.updatedAt = Date.now();
  await db.put('projects', project);
}

export async function loadBundle(projectId) {
  const project = await db.get('projects', projectId);
  if (!project) return null;
  const floors = await db.byProject('floors', projectId);
  const order = project.floorOrder || [];
  floors.sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.createdAt - b.createdAt;
  });
  const all = await db.byProject('defects', projectId);
  // test stations share the 'defects' store (layer: 'test') so they sync with the same backend
  const defects = all.filter(d => d.layer !== 'test');
  const tests = all.filter(d => d.layer === 'test');
  return { project, floors, defects, tests };
}

// ---------- numbering ----------
export const normNo = (s) => String(s ?? '').trim().toLowerCase();

export function isDuplicateNo(defects, no, exceptId) {
  const n = normNo(no);
  if (!n) return false;
  return defects.some(d => d.id !== exceptId && normNo(d.no) === n);
}

function bump(no) {
  const m = String(no).match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return String(no) + '-1';
  const [, pre, digits, post] = m;
  const next = String(parseInt(digits, 10) + 1).padStart(digits.length, '0');
  return pre + next + post;
}

// Next number for a new pin.
//  auto   → max numeric + 1
//  manual → continue from the most recently created pin (keeps prefix/padding), skipping duplicates
export function suggestNo(project, defects) {
  if (!defects.length) return '1';
  if (project.numbering === 'auto') {
    const max = defects.reduce((m, d) => Math.max(m, parseInt(d.no, 10) || 0), 0);
    return String(max + 1);
  }
  const last = [...defects].sort((a, b) => a.createdAt - b.createdAt).at(-1);
  let s = bump(last.no || '0');
  let guard = 0;
  while (isDuplicateNo(defects, s) && guard++ < 10000) s = bump(s);
  return s;
}

// Close the gaps left by deleted pins, keeping the order: 1,2,…,20,22,23,…,31,33 → 1,…,20,21,22,…,30,31.
// Numbers that share a prefix/suffix (e.g. A-05, UPV-03) are closed up within that group, padding kept.
// Equal numbers stay equal (duplicates are fixed by hand); text without digits is left alone.
// Returns Map(original string → new string) for the values that change.
export function compactNumbers(values) {
  const parse = (v) => { const m = String(v ?? '').trim().match(/^(.*?)(\d+)(\D*)$/); return m ? { pre: m[1], digits: m[2], post: m[3], n: parseInt(m[2], 10) } : null; };
  const groups = new Map();
  for (const v of new Set(values.map(x => String(x ?? '').trim()))) {
    const p = parse(v); if (!p) continue;
    const k = (p.pre + '\u0000' + p.post).toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ v, ...p });
  }
  const out = new Map();
  for (const list of groups.values()) {
    const nums = [...new Set(list.map(x => x.n))].sort((a, b) => a - b);
    const rank = new Map(nums.map((n, i) => [n, i + 1]));
    for (const x of list) {
      const nv = x.pre + String(rank.get(x.n)).padStart(x.digits.length, '0') + x.post;
      if (nv !== x.v) out.set(x.v, nv);
    }
  }
  return out;
}
export const dupNumbers = (values) => { const seen = new Map(); values.forEach(v => { const k = normNo(v); if (k) seen.set(k, (seen.get(k) || 0) + 1); }); return new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k)); };

export function sortDefects(defects, floors) {
  const fo = new Map(floors.map((f, i) => [f.id, i]));
  return [...defects].sort((a, b) => naturalCmp(a.no, b.no) || (fo.get(a.floorId) ?? 0) - (fo.get(b.floorId) ?? 0));
}

// Re-assign 1..n following floor order, then current number / creation order.
export async function renumberAll(project, floors, defects) {
  const fo = new Map(floors.map((f, i) => [f.id, i]));
  const list = [...defects].sort((a, b) =>
    (fo.get(a.floorId) ?? 0) - (fo.get(b.floorId) ?? 0) || naturalCmp(a.no, b.no) || a.createdAt - b.createdAt);
  let i = 1;
  for (const d of list) { d.no = String(i++); await db.put('defects', d); }
}
