/**
 * Centralised Coverage & Deduplication Engine
 * Single source of truth connecting Books & Resources, Manual Syllabus Entries,
 * Revisions, and Dashboard KPIs without false completion or double-counting.
 */

export const COVERAGE_STAGES = [
  'Not Started',
  'Partially Covered',
  'First Reading Completed',
  'Revision Completed',
  'Practice Completed',
  'Mastered',
];

export function stageBadgeClass(stage) {
  switch (stage) {
    case 'Mastered': return 'cov-mastered';
    case 'Practice Completed': return 'cov-practice';
    case 'Revision Completed': return 'cov-revised';
    case 'First Reading Completed': return 'cov-first';
    case 'Partially Covered': return 'cov-partial';
    default: return 'cov-none';
  }
}

export function isTopicCompletedStage(stage) {
  return (
    stage === 'First Reading Completed' ||
    stage === 'Revision Completed' ||
    stage === 'Practice Completed' ||
    stage === 'Mastered'
  );
}

/**
 * Computes live coverage state & source attribution for EVERY syllabus topic.
 * Never mutates source records; respects manual entries + all active books.
 */
export function buildCoverageIndex({ booksData, manualProgress }) {
  const books = booksData?.books || [];
  const activeBookMap = new Map(books.filter((b) => b.status !== 'archived').map((b) => [b.id, b]));
  const items = (booksData?.items || []).filter((it) => activeBookMap.has(it.book_id) && it.status !== 'archived');
  const itemById = new Map(items.map((it) => [it.id, it]));
  const itemProg = booksData?.item_progress || {};
  const mappings = booksData?.mappings || [];

  // Map topicId -> all linked book mappings (active books only)
  const mappingsByTopic = new Map();
  for (const m of mappings) {
    const it = itemById.get(m.book_item_id);
    if (!it) continue;
    if (m.match_status === 'rejected') continue;
    if (!mappingsByTopic.has(m.syllabus_topic_id)) mappingsByTopic.set(m.syllabus_topic_id, []);
    mappingsByTopic.get(m.syllabus_topic_id).push({ mapping: m, item: it, book: activeBookMap.get(it.book_id) });
  }

  const byTopic = new Map();

  // Helper to evaluate a single topic ID
  const evaluate = (topicId) => {
    const linked = mappingsByTopic.get(topicId) || [];
    const manual = manualProgress?.[topicId] || null;
    const sources = [];
    const allLinks = [];
    let fullHit = false;
    let partialMappedCount = 0;
    let partialDoneCount = 0;
    let anyFirstRead = false;
    let anyRev = false;
    let anyPyq = false;
    let anyNotes = false;
    let highConf = false;
    let lastDate = '';

    for (const { mapping, item, book } of linked) {
      const p = itemProg[item.id] || {};
      const parentItem = item.parent_item_id ? itemById.get(item.parent_item_id) : null;
      const chapterLabel = parentItem ? `${parentItem.title.split('+')[0].trim()} › ${item.title}` : item.title;
      const active = Boolean(p.first_read || p.rev_1 || p.rev_2 || p.rev_3 || p.pyq_done);

      allLinks.push({
        book_id: book.id,
        book_title: book.title,
        book_short: book.author || book.title.split('—')[0].trim(),
        item_id: item.id,
        chapter_title: chapterLabel,
        coverage_kind: mapping.coverage_kind,
        match_status: mapping.match_status,
        note: mapping.note || '',
        studied: active,
      });

      if (mapping.coverage_kind === 'partial') {
        partialMappedCount++;
        if (active) partialDoneCount++;
      }

      if (active) {
        sources.push({
          type: 'book',
          book_id: book.id,
          book_title: book.title,
          book_short: book.author || book.title.split('—')[0].trim(),
          item_id: item.id,
          chapter_title: chapterLabel,
          coverage_kind: mapping.coverage_kind,
          date: p.last_studied_date || p.first_read_at?.slice(0, 10) || '',
        });
        if (mapping.coverage_kind === 'full') fullHit = true;
        if (p.first_read) anyFirstRead = true;
        if (p.rev_1 || p.rev_2 || p.rev_3) anyRev = true;
        if (p.pyq_done) anyPyq = true;
        if (p.notes_done) anyNotes = true;
        if (p.confidence === 'high') highConf = true;
        const d = p.last_studied_date || '';
        if (d && d > lastDate) lastDate = d;
      }
    }

    // Preserve existing manual completion records in main tracker
    if (manual && manual.done) {
      sources.push({
        type: 'manual',
        book_short: 'Manual study',
        chapter_title: manual.notes ? manual.notes.slice(0, 48) : 'Main tracker entry',
        coverage_kind: 'full',
        date: manual.last_visited || '',
      });
      fullHit = true;
      anyFirstRead = true;
      if ((manual.revisions || 0) >= 2) anyRev = true;
      if (manual.last_visited && manual.last_visited > lastDate) lastDate = manual.last_visited;
    }

    const allPartialsDone = partialMappedCount >= 2 && partialDoneCount >= partialMappedCount;
    let stage = 'Not Started';
    if (sources.length > 0) {
      if (!fullHit && !allPartialsDone) stage = 'Partially Covered';
      else if (anyFirstRead && anyRev && anyPyq && anyNotes && highConf) stage = 'Mastered';
      else if (anyPyq) stage = 'Practice Completed';
      else if (anyRev) stage = 'Revision Completed';
      else stage = 'First Reading Completed';
    }

    // Deduplicate book source count (same topic from 2 books = 2 sources, counted ONCE in overall %)
    return {
      topic_id: topicId,
      stage,
      is_completed: isTopicCompletedStage(stage),
      is_partial: stage === 'Partially Covered',
      is_mapped: linked.length > 0,
      has_manual: Boolean(manual && manual.done),
      sources,
      all_links: allLinks,
      multi_source: sources.length >= 2,
      first_read: anyFirstRead,
      revised: anyRev,
      pyq_done: anyPyq,
      mastered: stage === 'Mastered',
      last_date: lastDate,
    };
  };

  for (const tid of new Set([...mappingsByTopic.keys(), ...Object.keys(manualProgress || {})])) {
    byTopic.set(tid, evaluate(tid));
  }

  return {
    get(topicId) {
      return (
        byTopic.get(topicId) || {
          topic_id: topicId,
          stage: 'Not Started',
          is_completed: false,
          is_partial: false,
          is_mapped: false,
          has_manual: false,
          sources: [],
          all_links: [],
          multi_source: false,
          first_read: false,
          revised: false,
          pyq_done: false,
          mastered: false,
          last_date: '',
        }
      );
    },
    mappingsByTopic,
  };
}

export function addDaysISO(isoDate, days) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Generates spaced revision queue (D+1, D+7, D+14, D+28, D+56, D+84 or user-configured)
 * plus custom Excel checkpoints.
 */
export function buildRevisionQueue({ booksData, topicById, todayStr }) {
  const intervals = booksData?.revision_intervals || [1, 7, 14, 28, 56, 84];
  const books = booksData?.books || [];
  const activeBookMap = new Map(books.filter((b) => b.status !== 'archived').map((b) => [b.id, b]));
  const items = (booksData?.items || []).filter((it) => activeBookMap.has(it.book_id) && it.status !== 'archived' && !it.parent_item_id);
  const sections = booksData?.sections || [];
  const itemProg = booksData?.item_progress || {};
  const mappings = booksData?.mappings || [];

  const topicsByItem = new Map();
  for (const m of mappings) {
    if (!topicsByItem.has(m.book_item_id)) topicsByItem.set(m.book_item_id, []);
    const t = topicById.get(m.syllabus_topic_id);
    if (t) topicsByItem.get(m.book_item_id).push(t);
  }

  const queue = [];
  for (const it of items) {
    const p = itemProg[it.id];
    if (!p || !p.first_read) continue;
    const baseDate = (p.first_read_at || p.last_studied_date || todayStr).slice(0, 10);
    const doneRevs = (p.rev_1 ? 1 : 0) + (p.rev_2 ? 1 : 0) + (p.rev_3 ? 1 : 0);
    const intervalDay = intervals[Math.min(doneRevs, intervals.length - 1)];
    const dueDate = addDaysISO(baseDate, intervalDay);
    const book = activeBookMap.get(it.book_id);
    const linkedTopics = [...new Set((topicsByItem.get(it.id) || []).map((t) => t.main_topic))];

    queue.push({
      book_id: book.id,
      book_title: book.title,
      book_short: book.author || book.title.split('—')[0].trim(),
      item_id: it.id,
      chapter_title: it.title,
      rev_step: doneRevs + 1,
      interval_label: `D+${intervalDay}`,
      due_date: dueDate,
      is_due: dueDate <= todayStr,
      is_overdue: dueDate < todayStr,
      linked_headings: linkedTopics.slice(0, 3),
    });
  }
  queue.sort((a, b) => a.due_date.localeCompare(b.due_date));

  // Custom Excel Checkpoints
  const checkpoints = [];
  for (const sec of sections) {
    if (!sec.checkpoint_text) continue;
    const book = activeBookMap.get(sec.book_id);
    if (!book) continue;
    const secItems = items.filter((it) => it.section_id === sec.id);
    const doneCount = secItems.filter((it) => itemProg[it.id]?.first_read).length;
    checkpoints.push({
      section_id: sec.id,
      book_id: book.id,
      book_title: book.title,
      section_title: `${sec.code ? `${sec.code} / ` : ''}${sec.title}`,
      text: sec.checkpoint_text,
      done: doneCount,
      total: secItems.length,
      ready: secItems.length > 0 && doneCount >= secItems.length,
    });
  }

  return { intervals, queue, checkpoints };
}

export function computeBookSummary(book, allItems, itemProg) {
  const chapters = allItems.filter((it) => it.book_id === book.id && !it.parent_item_id && it.status !== 'archived');
  const subtopics = allItems.filter((it) => it.book_id === book.id && it.parent_item_id && it.status !== 'archived');
  let firstRead = 0;
  let revised = 0;
  let pyq = 0;
  let notes = 0;
  let lastDate = '';
  let nextChapter = null;

  for (const ch of chapters) {
    const p = itemProg[ch.id] || {};
    if (p.first_read) firstRead++;
    else if (!nextChapter) nextChapter = ch;
    if (p.rev_1 || p.rev_2 || p.rev_3) revised++;
    if (p.pyq_done) pyq++;
    if (p.notes_done) notes++;
    if (p.last_studied_date && p.last_studied_date > lastDate) lastDate = p.last_studied_date;
  }

  return {
    total_chapters: chapters.length,
    total_subtopics: subtopics.length,
    first_read: firstRead,
    remaining: chapters.length - firstRead,
    revised,
    pyq,
    notes,
    last_date: lastDate,
    next_chapter: nextChapter,
  };
}
