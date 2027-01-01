import { esc, pct, todayISO } from './lib/utils.js';
import { computeBookSummary, buildRevisionQueue } from './lib/coverage.js';

const FUTURE_EXAMPLES = [
  { name: 'Spectrum — Modern Indian History', subject: 'Modern History' },
  { name: 'G.C. Leong — Physical Geography', subject: 'Geography' },
  { name: 'Economy Reference Book', subject: 'Economy' },
  { name: 'Environment Reference Book', subject: 'Environment & Ecology' },
  { name: 'NCERT Foundation Books (VI–XII)', subject: 'NCERTs' },
];

export function renderBooksLibrary(state) {
  const bd = state.booksData;
  if (!bd) {
    if (state.booksError) {
      return `
        <div class="empty-state">
          <h3>Could not load Books &amp; Resources</h3>
          <p>${esc(state.booksError)}</p>
          <button class="btn btn-primary btn-sm" data-action="retry-books" type="button">Retry</button>
        </div>
      `;
    }
    return `<div class="empty-state"><div class="spinner" style="margin:0 auto 10px;"></div><p>Loading your Books &amp; Resources…</p></div>`;
  }
  const showArchived = state.bookShowArchived;
  const books = (bd.books || []).filter((b) => (showArchived ? true : b.status !== 'archived'));
  const items = bd.items || [];
  const prog = bd.item_progress || {};
  const archivedCount = (bd.books || []).filter((b) => b.status === 'archived').length;

  return `
    <div class="page-head">
      <div>
        <h1>Books &amp; Resources</h1>
        <p>Study once, record once — completing a chapter automatically updates linked topics in your main syllabus.</p>
      </div>
      <div class="page-actions">
        ${archivedCount > 0 ? `
          <button class="btn btn-sm" data-action="toggle-archived-books" type="button">
            ${showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
          </button>
        ` : ''}
        <button class="btn btn-primary btn-sm" data-action="open-add-book" type="button">+ Add Book</button>
      </div>
    </div>

    <div class="book-grid">
      ${books.map((b) => {
        const s = computeBookSummary(b, items, prog);
        const p = pct(s.first_read, s.total_chapters);
        return `
          <article class="book-card ${b.status === 'archived' ? 'archived' : 'primary'}">
            <div class="book-card-head">
              <div>
                <div class="opt-card-group">${esc(b.subject)}${b.status === 'archived' ? ' · Archived' : ''}</div>
                <h3>${esc(b.title)}</h3>
                ${b.subtitle ? `<div class="lb-sub">${esc(b.subtitle)}</div>` : ''}
              </div>
              <span class="cov-pill cov-first mono">${p}%</span>
            </div>
            <div class="bar"><div class="bar-fill" style="width:${p}%"></div></div>
            <div class="book-meta-row">
              <span>1st Read: <strong>${s.first_read}/${s.total_chapters}</strong></span>
              <span>Revised: <strong>${s.revised}</strong></span>
              <span>PYQ: <strong>${s.pyq}</strong></span>
              <span>Last: <strong>${s.last_date || '—'}</strong></span>
            </div>
            ${s.next_chapter ? `<div class="lb-sub">Next: <strong>${esc(s.next_chapter.title)}</strong></div>` : `<div class="lb-sub">All chapters read</div>`}
            <div class="opt-card-actions">
              <button class="btn btn-primary btn-sm" style="flex:1;" data-action="open-book" data-book-id="${esc(b.id)}" type="button">Continue Studying</button>
              <button class="btn btn-sm" data-action="open-edit-book" data-book-id="${esc(b.id)}" type="button">Manage</button>
            </div>
          </article>
        `;
      }).join('')}

      <div class="future-list-card">
        <div class="opt-card-group" style="margin-bottom:8px;">Ready for future additions</div>
        <div class="lb-sub" style="margin-bottom:10px;">Add unlimited books under any subject or import chapter lists from Excel / CSV — no code changes needed.</div>
        ${FUTURE_EXAMPLES.map((f) => `
          <div class="future-item">
            <div>
              <div style="font-weight:500;">${esc(f.name)}</div>
              <div class="lb-sub">${esc(f.subject)}</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-action="quick-add-book" data-title="${esc(f.name)}" data-subject="${esc(f.subject)}" type="button">+ Add</button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export function renderBookWorkspace(state, topicById, coverage) {
  const bd = state.booksData;
  const book = (bd?.books || []).find((b) => b.id === state.activeBookId);
  if (!book) return renderBooksLibrary(state);

  const allItems = (bd.items || []).filter((it) => it.book_id === book.id && it.status !== 'archived');
  const chapters = allItems.filter((it) => !it.parent_item_id);
  const subByParent = new Map();
  for (const it of allItems) {
    if (it.parent_item_id) {
      if (!subByParent.has(it.parent_item_id)) subByParent.set(it.parent_item_id, []);
      subByParent.get(it.parent_item_id).push(it);
    }
  }
  const sections = (bd.sections || []).filter((s) => s.book_id === book.id);
  const prog = bd.item_progress || {};
  const mappingsByItem = new Map();
  for (const m of bd.mappings || []) {
    if (!mappingsByItem.has(m.book_item_id)) mappingsByItem.set(m.book_item_id, []);
    mappingsByItem.get(m.book_item_id).push(m);
  }

  const s = computeBookSummary(book, bd.items || [], prog);
  const revInfo = buildRevisionQueue({ booksData: bd, topicById, todayStr: todayISO() });
  const nextBookRev = revInfo.queue.find((q) => q.book_id === book.id);
  const contributedTopics = new Set();
  for (const ch of chapters) {
    for (const m of mappingsByItem.get(ch.id) || []) {
      if (coverage.get(m.syllabus_topic_id).is_completed) contributedTopics.add(m.syllabus_topic_id);
    }
  }

  const subTab = state.bookSubTab || 'chapters'; // 'chapters' | 'mappings' | 'history'

  return `
    <div class="page-head">
      <div>
        <button class="btn btn-ghost btn-sm" style="margin-bottom:6px;padding-left:0;" data-action="back-to-books" type="button">← All Books &amp; Resources</button>
        <h1>${esc(book.title)}</h1>
        <p>${esc(book.subject)}${book.subtitle ? ` · ${esc(book.subtitle)}` : ''}</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-sm" data-action="open-import-modal" data-book-id="${esc(book.id)}" type="button">Import Excel / CSV</button>
        <button class="btn btn-sm" data-action="open-add-chapter" data-book-id="${esc(book.id)}" type="button">+ Add Chapter</button>
        <button class="btn btn-sm" data-action="open-add-section" data-book-id="${esc(book.id)}" type="button">+ Section</button>
      </div>
    </div>

    ${s.next_chapter ? `
      <div class="continue-card">
        <div>
          <div class="continue-kicker">Next Recommended Chapter</div>
          <h2>${s.next_chapter.seq_number ? `${s.next_chapter.seq_number}. ` : ''}${esc(s.next_chapter.title)}</h2>
          <p>${s.next_chapter.exam_note ? `${esc(s.next_chapter.exam_note)} · ` : ''}Finish reading and mark First Read to sync linked syllabus topics instantly.</p>
        </div>
        <button class="btn btn-primary btn-sm" data-action="toggle-book-dim" data-item-id="${esc(s.next_chapter.id)}" data-field="first_read" type="button">Mark 1st Read Done</button>
      </div>
    ` : ''}

    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label"><span>First Read</span><span>${pct(s.first_read, s.total_chapters)}%</span></div>
        <div class="kpi-value">${s.first_read}<span style="font-size:13px;color:var(--ink-muted);font-weight:400"> / ${s.total_chapters}</span></div>
        <div class="bar"><div class="bar-fill" style="width:${pct(s.first_read, s.total_chapters)}%"></div></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Remaining</span><span>Chapters</span></div>
        <div class="kpi-value">${s.remaining}</div>
        <div class="kpi-sub">${s.total_subtopics} subtopics tracked</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Revision Progress</span><span>R1–R3</span></div>
        <div class="kpi-value">${s.revised}</div>
        <div class="kpi-sub">${nextBookRev ? `Next due: ${nextBookRev.due_date}` : 'No revision due yet'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>PYQ Practice</span><span>Completed</span></div>
        <div class="kpi-value">${s.pyq}</div>
        <div class="kpi-sub">${s.notes} notes prepared</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Syllabus Covered</span><span>Synced</span></div>
        <div class="kpi-value">${contributedTopics.size}</div>
        <div class="kpi-sub">Last studied: ${s.last_date || '—'}</div>
      </div>
    </section>

    <div class="scope-tabs">
      <button class="scope-tab ${subTab === 'chapters' ? 'active' : ''}" data-action="book-subtab" data-tab="chapters" type="button">Chapters (${chapters.length})</button>
      <button class="scope-tab ${subTab === 'mappings' ? 'active' : ''}" data-action="book-subtab" data-tab="mappings" type="button">Mapping Review</button>
      <button class="scope-tab ${subTab === 'history' ? 'active' : ''}" data-action="book-subtab" data-tab="history" type="button">Import History</button>
    </div>

    ${subTab === 'chapters' ? renderBookChapters(state, book, sections, chapters, subByParent, mappingsByItem, prog, topicById) : ''}
    ${subTab === 'mappings' ? renderMappingReview(state, book, chapters, subByParent, mappingsByItem, topicById) : ''}
    ${subTab === 'history' ? renderImportHistory(bd, book) : ''}
  `;
}

function renderBookChapters(state, book, sections, chapters, subByParent, mappingsByItem, prog, topicById) {
  if (!chapters.length) {
    return `
      <div class="empty-state">
        <h3>No chapters yet</h3>
        <p>Import chapters from an Excel / CSV file or add your first chapter manually.</p>
        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" data-action="open-import-modal" data-book-id="${esc(book.id)}" type="button">Import Excel / CSV</button>
          <button class="btn btn-sm" data-action="open-add-chapter" data-book-id="${esc(book.id)}" type="button">+ Add Chapter</button>
        </div>
      </div>
    `;
  }

  // Group chapters by section preserving exact sequence
  const groups = [];
  const usedIds = new Set();
  for (const sec of sections) {
    const chs = chapters.filter((c) => c.section_id === sec.id);
    chs.forEach((c) => usedIds.add(c.id));
    if (chs.length || sec.checkpoint_text) groups.push({ sec, chs });
  }
  const unsectioned = chapters.filter((c) => !usedIds.has(c.id));
  if (unsectioned.length) groups.push({ sec: { id: 'unsec', code: '', title: 'CHAPTERS', checkpoint_text: '' }, chs: unsectioned });

  return groups.map(({ sec, chs }) => {
    const secDone = chs.filter((c) => prog[c.id]?.first_read).length;
    const allDone = chs.length > 0 && secDone === chs.length;
    return `
      <section class="section-card">
        <div class="section-header" style="cursor:default;">
          <div class="section-title-group">
            <div class="section-title">${sec.code ? `${esc(sec.code)} / ` : ''}${esc(sec.title)}</div>
          </div>
          <div class="section-right">
            <span class="section-progress-text">${secDone} / ${chs.length}</span>
            <div class="section-mini-bar"><div class="bar-fill" style="width:${pct(secDone, chs.length)}%"></div></div>
          </div>
        </div>
        <div>
          ${chs.map((ch, idx) => renderChapterRow(state, ch, subByParent.get(ch.id) || [], mappingsByItem.get(ch.id) || [], prog[ch.id] || {}, topicById, chapters.indexOf(ch), chapters.length)).join('')}
        </div>
        ${sec.checkpoint_text ? `
          <div class="checkpoint-bar">
            <span><strong>★ ${esc(sec.checkpoint_text)}</strong></span>
            <span class="cov-pill ${allDone ? 'cov-mastered' : 'cov-partial'}">${allDone ? 'Ready to revise!' : `Pending (${secDone}/${chs.length} read)`}</span>
          </div>
        ` : ''}
      </section>
    `;
  }).join('');
}

function renderChapterRow(state, ch, subs, maps, p, topicById, globalIdx, totalCount) {
  const expanded = state.expandedBookItemIds.has(ch.id);
  const hasAmbiguous = maps.some((m) => m.match_status === 'ambiguous');
  const chip = (field, label) => `
    <button class="dim-chip ${p[field] ? 'on' : ''}" data-action="toggle-book-dim" data-item-id="${esc(ch.id)}" data-field="${field}" type="button">${label}</button>
  `;

  return `
    <div class="ch-row">
      <div class="ch-top">
        <div class="ch-left">
          <span class="ch-num">${ch.seq_number || globalIdx + 1}</span>
          <div style="min-width:0;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
              <span class="ch-title ${p.first_read ? 'done' : ''}">${esc(ch.title)}</span>
              ${ch.exam_note ? `<span class="ch-note-badge">${esc(ch.exam_note)}</span>` : ''}
              ${hasAmbiguous ? `<span class="cov-pill cov-partial">Ambiguous map</span>` : ''}
              ${maps.length === 0 ? `<span class="cov-pill cov-none">Unmapped</span>` : ''}
            </div>
            <div class="source-line">
              <button class="source-link" data-action="toggle-book-expand" data-item-id="${esc(ch.id)}" type="button">
                ${subs.length ? `${subs.length} subtopics · ` : ''}${maps.length} linked topic${maps.length === 1 ? '' : 's'} ${expanded ? '▾' : '▸'}
              </button>
              ${p.last_studied_date ? `<span>Studied ${esc(p.last_studied_date)}</span>` : ''}
              ${p.personal_notes ? `<span>· Has note</span>` : ''}
            </div>
          </div>
        </div>
        <div class="ch-actions">
          ${chip('first_read', '1st Read')}
          ${chip('rev_1', 'R1')}
          ${chip('rev_2', 'R2')}
          ${chip('rev_3', 'R3')}
          ${chip('pyq_done', 'PYQ')}
          ${chip('notes_done', 'Notes')}
          <select class="select" style="width:auto;height:28px;padding:0 7px;font-size:12px;" data-action="set-book-confidence" data-item-id="${esc(ch.id)}" aria-label="Confidence">
            <option value="low" ${p.confidence === 'low' ? 'selected' : ''}>Low</option>
            <option value="medium" ${!p.confidence || p.confidence === 'medium' ? 'selected' : ''}>Med</option>
            <option value="high" ${p.confidence === 'high' ? 'selected' : ''}>High</option>
          </select>
        </div>
      </div>

      ${expanded ? `
        <div class="ch-subdrawer">
          ${subs.length ? `
            <div>
              <div class="subject-panel-title" style="padding:0 0 6px;">Subtopics (track individually)</div>
              ${subs.map((sub) => {
                const sp = state.booksData.item_progress?.[sub.id] || {};
                const sm = (state.booksData.mappings || []).filter((m) => m.book_item_id === sub.id);
                return `
                  <div class="sub-item-row">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                      <input type="checkbox" ${sp.first_read ? 'checked' : ''} data-action="toggle-book-dim" data-item-id="${esc(sub.id)}" data-field="first_read" />
                      <span style="font-weight:500;">${esc(sub.title)}</span>
                    </label>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                      ${sm.length ? sm.map((m) => {
                        const t = topicById.get(m.syllabus_topic_id);
                        return t ? `<button class="source-link" data-action="jump-to-topic" data-topic-id="${esc(t.id)}" type="button">${esc(t.main_topic)}</button>` : '';
                      }).join('') : `<span class="lb-sub">Unmatched</span>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}

          <div>
            <div class="subject-panel-title" style="padding:0 0 6px;">Linked Main Syllabus Topics</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${maps.length ? maps.map((m) => {
                const t = topicById.get(m.syllabus_topic_id);
                if (!t) return '';
                return `<button class="source-link" data-action="jump-to-topic" data-topic-id="${esc(t.id)}" type="button">
                  ${esc(t.subject)} › ${esc(t.main_topic)} (${esc(m.coverage_kind)})
                </button>`;
              }).join('') : `<span class="lb-sub">No syllabus topics linked yet — add one in Mapping Review.</span>`}
              <button class="btn btn-sm" style="height:24px;font-size:11.5px;" data-action="open-add-mapping" data-item-id="${esc(ch.id)}" type="button">+ Link Topic</button>
            </div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input class="date-input" type="date" value="${esc(p.last_studied_date || '')}" data-action="set-book-date" data-item-id="${esc(ch.id)}" />
            <input class="input" style="flex:1;min-width:180px;height:32px;font-size:12.5px;" id="bnote-${esc(ch.id)}" value="${esc(p.personal_notes || '')}" placeholder="Personal notes for this chapter…" />
            <button class="btn btn-primary btn-sm" data-action="save-book-note" data-item-id="${esc(ch.id)}" type="button">Save Note</button>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;padding-top:4px;border-top:1px solid var(--border);">
            <button class="btn btn-sm" data-action="open-add-subtopic" data-parent-id="${esc(ch.id)}" data-book-id="${esc(ch.book_id)}" type="button">+ Subtopic</button>
            <button class="btn btn-sm" data-action="open-rename-chapter" data-item-id="${esc(ch.id)}" type="button">Edit / Rename</button>
            <button class="btn btn-sm" data-action="move-chapter" data-item-id="${esc(ch.id)}" data-dir="-1" type="button" ${globalIdx <= 0 ? 'disabled' : ''}>↑ Up</button>
            <button class="btn btn-sm" data-action="move-chapter" data-item-id="${esc(ch.id)}" data-dir="1" type="button" ${globalIdx >= totalCount - 1 ? 'disabled' : ''}>↓ Down</button>
            <button class="btn btn-ghost btn-sm" data-action="delete-chapter" data-item-id="${esc(ch.id)}" type="button">Delete</button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderMappingReview(state, book, chapters, subByParent, mappingsByItem, topicById) {
  const f = state.mappingFilter || 'all';
  const rows = [];
  for (const ch of chapters) {
    const maps = mappingsByItem.get(ch.id) || [];
    const status = maps.length === 0 ? 'unmatched'
      : maps.some((m) => m.match_status === 'ambiguous') ? 'ambiguous'
      : maps.some((m) => m.match_status === 'suggested') ? 'suggested'
      : 'approved';
    if (f !== 'all' && status !== f) continue;
    rows.push({ ch, maps, status });
  }

  return `
    <div class="toolbar" style="position:static;border:none;padding-top:0;">
      <div class="toolbar-row">
        <div class="pill-group">
          ${[['all', 'All'], ['approved', 'Approved'], ['suggested', 'Suggested'], ['ambiguous', 'Ambiguous'], ['unmatched', 'Unmatched']].map(([k, lbl]) => `
            <button class="pill-btn ${f === k ? 'active' : ''}" data-action="mapping-filter" data-filter="${k}" type="button">${lbl}</button>
          `).join('')}
        </div>
        <span class="lb-sub">${rows.length} chapters shown</span>
      </div>
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:42px;">#</th>
            <th>Book Chapter</th>
            <th>Linked Syllabus Topic(s)</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(({ ch, maps, status }) => `
            <tr>
              <td class="mono lb-sub">${ch.seq_number || ''}</td>
              <td style="max-width:260px;">
                <div style="font-weight:500;">${esc(ch.title)}</div>
                ${ch.exam_note ? `<div class="lb-sub">${esc(ch.exam_note)}</div>` : ''}
              </td>
              <td>
                <div style="display:flex;flex-wrap:wrap;gap:5px;">
                  ${maps.length ? maps.map((m) => {
                    const t = topicById.get(m.syllabus_topic_id);
                    return `
                      <span class="source-link" style="display:inline-flex;align-items:center;gap:4px;">
                        <span>${esc(t ? `${t.main_topic}` : m.syllabus_topic_id)} <em>(${m.coverage_kind})</em></span>
                        <button style="border:none;background:none;padding:0;font-size:12px;color:var(--ink-muted);" data-action="delete-mapping" data-mapping-id="${esc(m.id)}" title="Remove link" type="button">×</button>
                      </span>
                    `;
                  }).join('') : `<span class="lb-sub">No link — flagged for manual review</span>`}
                </div>
              </td>
              <td><span class="cov-pill ${status === 'approved' ? 'cov-first' : status === 'ambiguous' ? 'cov-partial' : 'cov-none'}" style="text-transform:capitalize;">${status}</span></td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm" data-action="open-add-mapping" data-item-id="${esc(ch.id)}" type="button">+ Link</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderImportHistory(bd, book) {
  const hist = (bd.import_history || []).filter((h) => h.book_id === book.id);
  if (!hist.length) {
    return `<div class="empty-state"><h3>No spreadsheet imports yet</h3><p>When you upload an Excel or CSV chapter list, import history &amp; preserved progress counts appear here.</p></div>`;
  }
  return `
    <div class="table-card">
      <table class="data-table">
        <thead><tr><th>File</th><th>Added</th><th>Updated</th><th>Progress Preserved</th><th>Imported On</th></tr></thead>
        <tbody>
          ${hist.map((h) => `
            <tr>
              <td style="font-weight:500;">${esc(h.filename)}</td>
              <td class="mono">${h.added_count}</td>
              <td class="mono">${h.updated_count}</td>
              <td class="mono">${h.preserved_progress_count}</td>
              <td class="mono lb-sub">${esc((h.imported_at || '').slice(0, 10))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

export function renderRevisionsView(state, topicById) {
  const bd = state.booksData;
  if (!bd) {
    if (state.booksError) {
      return `
        <div class="empty-state">
          <h3>Could not load revision schedule</h3>
          <p>${esc(state.booksError)}</p>
          <button class="btn btn-primary btn-sm" data-action="retry-books" type="button">Retry</button>
        </div>
      `;
    }
    return `<div class="empty-state"><div class="spinner" style="margin:0 auto 10px;"></div><p>Loading revision schedule…</p></div>`;
  }
  const { intervals, queue, checkpoints } = buildRevisionQueue({ booksData: bd, topicById, todayStr: todayISO() });
  const dueNow = queue.filter((q) => q.is_due);
  const upcoming = queue.filter((q) => !q.is_due);

  return `
    <div class="page-head">
      <div>
        <h1>Spaced Revisions</h1>
        <p>Automatically scheduled whenever you complete a chapter's First Read — plus custom checkpoints from your Excel plans.</p>
      </div>
    </div>

    <div class="section-card" style="padding:16px 18px;margin-bottom:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <div style="font-weight:600;font-size:14px;">Revision Intervals (days after First Read)</div>
          <div class="lb-sub">Customize your spaced repetition cadence anytime.</div>
        </div>
        <div class="rev-interval-chips">
          ${intervals.map((d) => `<span class="cov-pill cov-first mono">D+${d}</span>`).join('')}
          <button class="btn btn-sm" data-action="open-rev-settings" type="button">Edit Intervals</button>
        </div>
      </div>
    </div>

    ${checkpoints.length ? `
      <div class="section-card" style="margin-bottom:16px;">
        <div class="section-header" style="cursor:default;">
          <div class="section-title">Custom Study Checkpoints</div>
        </div>
        ${checkpoints.map((cp) => `
          <div class="rev-row">
            <div>
              <div style="font-size:12px;color:var(--ink-muted);">${esc(cp.book_title)} · ${esc(cp.section_title)}</div>
              <div style="font-weight:600;margin-top:2px;">★ ${esc(cp.text)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="cov-pill ${cp.ready ? 'cov-mastered' : 'cov-partial'}">${cp.ready ? 'Unlocked — Revise Now' : `${cp.done} / ${cp.total} read`}</span>
              <button class="btn btn-sm" data-action="open-book" data-book-id="${esc(cp.book_id)}" type="button">Open Book</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div class="section-card">
      <div class="section-header" style="cursor:default;">
        <div class="section-title">Due Now (${dueNow.length})</div>
      </div>
      ${dueNow.length === 0 ? `<div style="padding:20px;font-size:13.5px;color:var(--ink-muted);">Nothing overdue right now! ${upcoming.length ? `${upcoming.length} upcoming revision${upcoming.length === 1 ? '' : 's'} scheduled below.` : 'Mark a chapter as 1st Read in Books & Resources to start building your schedule.'}</div>` :
        dueNow.map((q) => `
          <div class="rev-row">
            <div>
              <div style="font-weight:600;">${esc(q.book_short)} — ${esc(q.chapter_title)}</div>
              <div class="lb-sub">Syllabus: ${esc(q.linked_headings.join(', ') || 'Unmapped')}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="cov-pill cov-mastered mono">${esc(q.interval_label)}</span>
              <span class="mono lb-sub">Due ${esc(q.due_date)}</span>
              <button class="btn btn-primary btn-sm" data-action="mark-rev-from-queue" data-item-id="${esc(q.item_id)}" data-rev-step="${q.rev_step}" type="button">Mark R${Math.min(3, q.rev_step)} Done</button>
            </div>
          </div>
        `).join('')}
    </div>

    ${upcoming.length ? `
      <div class="section-card">
        <div class="section-header" style="cursor:default;">
          <div class="section-title">Upcoming Revisions (${upcoming.length})</div>
        </div>
        ${upcoming.map((q) => `
          <div class="rev-row">
            <div>
              <div style="font-weight:500;">${esc(q.book_short)} — ${esc(q.chapter_title)}</div>
              <div class="lb-sub">Syllabus: ${esc(q.linked_headings.join(', ') || 'Unmapped')}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="cov-pill cov-first mono">${esc(q.interval_label)}</span>
              <span class="mono lb-sub">Due ${esc(q.due_date)}</span>
              <button class="btn btn-sm" data-action="mark-rev-from-queue" data-item-id="${esc(q.item_id)}" data-rev-step="${q.rev_step}" type="button">Mark Early</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}
