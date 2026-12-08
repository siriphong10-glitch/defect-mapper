// Post-process a .docx made with docx.js so Thai text behaves like text typed in Word
// (same rules as the Performax report kit, performax_report.py / thai_fix.py):
//  - every run tagged with <w:lang w:val="en-US" w:bidi="th-TH"/>
//  - Thai runs also carry w:hint="cs" on rFonts and <w:cs/>, so Word proofs them with the Thai
//    dictionary (no red underline on correct Thai) and breaks Thai words properly (no stretched
//    letters in Thai-distributed paragraphs)
//  - runs mixing Thai and Latin/digits are split into Thai / non-Thai runs with the same formatting
import { loadScript } from './utils.js';

const THAI = /[฀-๿]/;
const LATIN = /[A-Za-z0-9]/;
const LANG = '<w:lang w:val="en-US" w:bidi="th-TH"/>';

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const escX = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Thai / non-Thai segments; spaces and punctuation stay with the segment before them
function segments(text) {
  const out = []; let cur = '', curThai = null;
  for (const ch of text) {
    const kind = THAI.test(ch) ? true : LATIN.test(ch) ? false : null;
    if (kind === null || curThai === null || kind === curThai) { cur += ch; if (kind !== null) curThai = kind; }
    else { out.push([cur, !!curThai]); cur = ch; curThai = kind; }
  }
  if (cur) out.push([cur, !!curThai]);
  return out;
}

function rprFor(base, thai) {
  let r = base.replace(/<w:lang\b[^>]*\/>/g, '').replace(/<w:cs\/>/g, '');
  if (thai) {
    if (/<w:rFonts\b/.test(r)) {
      r = r.replace(/<w:rFonts\b([^>]*?)\s*\/>/, (s, a) => (/w:hint=/.test(a) ? `<w:rFonts${a.replace(/w:hint="[^"]*"/, 'w:hint="cs"')}/>` : `<w:rFonts${a} w:hint="cs"/>`));
    } else r = '<w:rFonts w:hint="cs"/>' + r;
  }
  // cs and lang go at the end of rPr (schema order: … rtl, cs, em, lang …)
  return r + (thai ? '<w:cs/>' : '') + LANG;
}

function fixRun(run) {
  const m = run.match(/^<w:r(\s[^>]*)?>([\s\S]*)<\/w:r>$/);
  if (!m) return run;
  const attrs = m[1] || '';
  let inner = m[2], rpr = '';
  const rm = inner.match(/^<w:rPr>([\s\S]*?)<\/w:rPr>/);
  if (rm) { rpr = rm[1]; inner = inner.slice(rm[0].length); }
  const build = (thai, content) => `<w:r${attrs}><w:rPr>${rprFor(rpr, thai)}</w:rPr>${content}</w:r>`;
  const only = inner.match(/^<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>$/);
  if (!only) { // pictures, fields, breaks …: tag only
    const txt = (inner.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).join('');
    return build(THAI.test(txt), inner);
  }
  const segs = segments(unesc(only[1]));
  if (!segs.length) return build(false, inner);
  return segs.map(([t, thai]) => build(thai, `<w:t xml:space="preserve">${escX(t)}</w:t>`)).join('');
}

const fixXml = (xml) => xml.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, (r) => (/^<w:r(?:\s[^>]*)?>/.test(r) ? fixRun(r) : r));

export async function thaiDocx(blob) {
  await loadScript('vendor/jszip.min.js');
  const zip = await JSZip.loadAsync(blob);
  const parts = Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n));
  for (const n of parts) zip.file(n, fixXml(await zip.file(n).async('string')));
  // document defaults: Thai complex-script language, so new text typed by the team is Thai too
  const st = zip.file('word/styles.xml');
  if (st) {
    let s = await st.async('string');
    s = s.replace(/<w:rPrDefault>\s*<w:rPr>([\s\S]*?)<\/w:rPr>/, (all, inner) => `<w:rPrDefault><w:rPr>${inner.replace(/<w:lang\b[^>]*\/>/g, '')}${LANG}</w:rPr>`);
    zip.file('word/styles.xml', s);
  }
  const se = zip.file('word/settings.xml');
  if (se) {
    let s = await se.async('string');
    s = s.replace(/<w:proofState\b[^>]*\/>/g, '');
    zip.file('word/settings.xml', s);
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
