/**
 * Client-side intelligent semantic syllabus mapper for Excel / CSV book imports.
 * Handles abbreviations, synonyms, and token scoring; flags ambiguous/unmatched rows
 * instead of forcing incorrect mappings.
 */

const SYNONYMS = {
  fr: ['fundamental rights'],
  frs: ['fundamental rights'],
  dpsp: ['directive principles', 'dpsp'],
  fd: ['fundamental duties'],
  cag: ['comptroller and auditor general', 'cag'],
  eci: ['election commission'],
  ec: ['election commission'],
  vp: ['vice president', 'vice-president'],
  pm: ['prime minister'],
  cm: ['chief minister'],
  com: ['council of ministers'],
  sc: ['supreme court'],
  hc: ['high court'],
  ut: ['union territories'],
  uts: ['union territories'],
  pri: ['panchayati raj', '73rd'],
  pris: ['panchayati raj', '73rd'],
  ulb: ['municipalities', '74th'],
  ulbs: ['municipalities', '74th'],
  pil: ['public interest litigation', 'pil'],
  ag: ['attorney general'],
  rpa: ['election laws', 'representation of people'],
  ncsc: ['national commission for scs'],
  ncst: ['national commission for sts'],
  ncbc: ['ncbc', 'backward classes'],
  gst: ['gst council'],
  ls: ['lok sabha'],
  rs: ['rajya sabha'],
};

const STOP = new Set(['of', 'the', 'and', 'in', 'to', 'for', 'on', 'with', 'all', 'a', 'an', 'other', 'its', 'by', 'under', 'vs']);

function tokenize(text) {
  const clean = String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ');
  const tokens = new Set();
  for (const raw of clean.split(/\s+/)) {
    if (!raw || raw.length < 2 || STOP.has(raw)) continue;
    tokens.add(raw);
    if (SYNONYMS[raw]) {
      for (const exp of SYNONYMS[raw]) {
        for (const t of exp.split(/\s+/)) if (t.length >= 2 && !STOP.has(t)) tokens.add(t);
      }
    }
  }
  return tokens;
}

export function suggestMappingsForTitle(chapterTitle, syllabusItems, preferredSubject = '') {
  const q = String(chapterTitle || '').trim();
  if (!q) return { status: 'unmatched', suggestions: [] };

  // Catch-all task phrases must never auto-map broadly
  if (/remaining chapters|miscellaneous|revision checkpoint|other dimensions|all remaining/i.test(q)) {
    return { status: 'unmatched', suggestions: [] };
  }

  const qLower = q.toLowerCase();
  const qTokens = tokenize(q);
  if (qTokens.size === 0) return { status: 'unmatched', suggestions: [] };

  const scored = [];
  for (const t of syllabusItems) {
    const mainLower = (t.main_topic || '').toLowerCase();
    const topicLower = (t.topic || '').toLowerCase();
    const tTokens = tokenize(`${t.main_topic} ${t.sub_topic || ''} ${t.topic}`);
    let hits = 0;
    for (const tk of qTokens) if (tTokens.has(tk)) hits++;
    if (hits === 0) continue;

    let score = hits / qTokens.size;
    if (preferredSubject && t.subject.toLowerCase() === preferredSubject.toLowerCase()) score += 0.25;
    if (mainLower.includes(qLower) || qLower.includes(mainLower)) score += 0.45;
    if (topicLower.includes(qLower)) score += 0.25;

    if (score >= 0.72) {
      scored.push({
        topic_id: t.id,
        subject: t.subject,
        main_topic: t.main_topic,
        topic: t.topic,
        score: Math.round(score * 100) / 100,
        coverage_kind: score >= 1.15 ? 'full' : 'partial',
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 5);
  if (!top.length) return { status: 'unmatched', suggestions: [] };
  const status = top[0].score >= 1.0 ? 'suggested' : 'ambiguous';
  return { status, suggestions: top };
}

/**
 * Parses an Excel (.xlsx/.xls) or CSV file lazily using SheetJS.
 * Preserves exact row sequence, detects section headings & CHECKPOINT lines.
 */
export async function parseBookSpreadsheet(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  const sections = [];
  const chapters = [];
  let curSec = { key: 'sec-1', code: '01', title: 'CHAPTERS', checkpoint_text: '' };
  let secCreated = false;
  let seq = 0;

  for (const row of rows) {
    const cells = row.map((c) => String(c ?? '').trim());
    const nonEmpty = cells.filter(Boolean);
    if (!nonEmpty.length) continue;
    const first = cells[0] || '';
    const second = cells[1] || '';

    // Skip banner/header/KPI rows
    if (/^(mission\s+\d|first read|next move|#|s\.?no|chapter\s*\/)/i.test(first)) continue;
    if (/^\d+\s*\/\s*\d+$/.test(first)) continue;

    // Detect custom checkpoint line
    if (/^checkpoint\b/i.test(first) && nonEmpty.length === 1) {
      if (secCreated) curSec.checkpoint_text = first;
      continue;
    }

    // Detect numbered section header (e.g., "01 / THE EXECUTIVE")
    const secMatch = first.match(/^(\d{1,2})\s*\/\s*(.+)$/);
    if (secMatch && nonEmpty.length <= 2) {
      curSec = { key: `sec-${sections.length + 1}`, code: secMatch[1].padStart(2, '0'), title: secMatch[2].trim(), checkpoint_text: '' };
      sections.push(curSec);
      secCreated = true;
      continue;
    }

    // Chapter row: either [num, title, ...] or [title, ...]
    let chSeq = null;
    let chTitle = '';
    if (/^\d+$/.test(first) && second) {
      chSeq = parseInt(first, 10);
      chTitle = second;
    } else if (nonEmpty.length === 1 && first.length > 2 && !/laxmikanth|one chapter closer/i.test(first)) {
      chTitle = first;
    } else if (first && !/^\d+$/.test(first) && !second) {
      chTitle = first;
    } else {
      continue;
    }

    if (!secCreated) {
      sections.push(curSec);
      secCreated = true;
    }
    seq++;
    let examNote = '';
    const paren = chTitle.match(/\(([^)]*(mains|prelims)[^)]*)\)/i);
    if (paren) {
      examNote = paren[1].trim();
      chTitle = chTitle.replace(paren[0], '').trim();
    }
    chapters.push({
      key: `imp-${chSeq || seq}-${chTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`,
      seq: chSeq || seq,
      sec: curSec.key,
      title: chTitle,
      exam_note: examNote,
    });
  }

  return { sheetName, sections, chapters };
}
