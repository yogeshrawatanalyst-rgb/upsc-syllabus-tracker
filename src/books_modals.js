import { esc, toast } from './lib/utils.js';
import { stageBadgeClass } from './lib/coverage.js';
import { suggestMappingsForTitle, parseBookSpreadsheet } from './lib/mapper.js';
import { api } from './lib/api.js';

const ALL_SUBJECTS = [
  'Polity', 'History', 'Modern History', 'Geography', 'Economy',
  'Environment & Ecology', 'Governance & Social Justice', 'Indian Society',
  'International Relations', 'Science & Tech', 'Internal Security',
  'Disaster Management', 'Ethics', 'NCERTs', 'Other',
];

export function renderBooksModal(state, topicById, allTopics, coverage) {
  const m = state.bookModal;
  if (!m) return '';

  let body = '';
  if (m.type === 'add-book' || m.type === 'edit-book') {
    const isEdit = m.type === 'edit-book';
    const b = isEdit ? (state.booksData?.books || []).find((x) => x.id === m.bookId) : null;
    body = `
      <div class="modal-head">
        <h3>${isEdit ? 'Manage Book' : 'Add Book / Resource'}</h3>
        <button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button>
      </div>
      <form id="book-form" data-mode="${isEdit ? 'edit' : 'add'}" data-book-id="${esc(b?.id || '')}" class="modal-body form-stack">
        <div>
          <label class="field-label">Book Title</label>
          <input class="input" name="title" required value="${esc(b?.title || m.presetTitle || '')}" placeholder="e.g. Spectrum — Modern Indian History" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <label class="field-label">Author / Short Name</label>
            <input class="input" name="author" value="${esc(b?.author || '')}" placeholder="e.g. M. Laxmikanth" />
          </div>
          <div>
            <label class="field-label">Subject</label>
            <select class="select" name="subject">
              ${ALL_SUBJECTS.map((s) => `<option value="${esc(s)}" ${(b?.subject || m.presetSubject || 'Polity') === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="field-label">Subtitle / Plan Note (optional)</label>
          <input class="input" name="subtitle" value="${esc(b?.subtitle || '')}" placeholder="e.g. Mission 2027 · Preferred sequence" />
        </div>
        ${isEdit ? `
          <div>
            <label class="field-label">Status</label>
            <select class="select" name="status">
              <option value="active" ${b?.status === 'active' ? 'selected' : ''}>Active</option>
              <option value="archived" ${b?.status === 'archived' ? 'selected' : ''}>Archived (hidden from default coverage)</option>
            </select>
          </div>
        ` : ''}
        <div class="modal-foot" style="padding:12px 0 0;border-top:none;justify-content:${isEdit ? 'space-between' : 'flex-end'};">
          ${isEdit ? `<button class="btn btn-ghost btn-sm" data-action="delete-book" data-book-id="${esc(b.id)}" type="button">Delete Book</button>` : ''}
          <div style="display:flex;gap:8px;">
            <button class="btn btn-sm" data-action="close-book-modal" type="button">Cancel</button>
            <button class="btn btn-primary btn-sm" type="submit">${isEdit ? 'Save Changes' : 'Create Book'}</button>
          </div>
        </div>
      </form>
    `;
  } else if (m.type === 'add-section') {
    body = `
      <div class="modal-head"><h3>Add Section / Checkpoint</h3><button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button></div>
      <form id="section-form" data-book-id="${esc(m.bookId)}" class="modal-body form-stack">
        <div style="display:grid;grid-template-columns:90px 1fr;gap:10px;">
          <div><label class="field-label">Code</label><input class="input" name="code" placeholder="01" /></div>
          <div><label class="field-label">Section Title</label><input class="input" name="title" required placeholder="e.g. THE EXECUTIVE" /></div>
        </div>
        <div><label class="field-label">Revision Checkpoint Note (optional)</label><input class="input" name="checkpoint_text" placeholder="e.g. Revise all chapters in this section before moving ahead." /></div>
        <div class="modal-foot" style="padding:10px 0 0;border-top:none;">
          <button class="btn btn-sm" data-action="close-book-modal" type="button">Cancel</button>
          <button class="btn btn-primary btn-sm" type="submit">Add Section</button>
        </div>
      </form>
    `;
  } else if (m.type === 'add-chapter' || m.type === 'rename-chapter' || m.type === 'add-subtopic') {
    const isRename = m.type === 'rename-chapter';
    const isSub = m.type === 'add-subtopic';
    const item = isRename ? (state.booksData?.items || []).find((x) => x.id === m.itemId) : null;
    const bookId = isRename ? item?.book_id : m.bookId;
    const secs = (state.booksData?.sections || []).filter((s) => s.book_id === bookId);
    body = `
      <div class="modal-head">
        <h3>${isRename ? 'Edit Chapter / Subtopic' : isSub ? 'Add Subtopic' : 'Add Chapter'}</h3>
        <button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button>
      </div>
      <form id="chapter-form" data-mode="${m.type}" data-book-id="${esc(bookId || '')}" data-item-id="${esc(m.itemId || '')}" data-parent-id="${esc(m.parentId || '')}" class="modal-body form-stack">
        <div>
          <label class="field-label">Title ${isRename ? '(renaming keeps all mappings & study history intact)' : ''}</label>
          <input class="input" name="title" required value="${esc(item?.title || '')}" placeholder="Chapter or subtopic title" />
        </div>
        ${!isSub && secs.length ? `
          <div>
            <label class="field-label">Section</label>
            <select class="select" name="section_id">
              <option value="">— No section —</option>
              ${secs.map((s) => `<option value="${esc(s.id)}" ${item?.section_id === s.id ? 'selected' : ''}>${s.code ? `${esc(s.code)} / ` : ''}${esc(s.title)}</option>`).join('')}
            </select>
          </div>
        ` : ''}
        <div>
          <label class="field-label">Special Exam Note (optional)</label>
          <input class="input" name="exam_note" value="${esc(item?.exam_note || '')}" placeholder="e.g. Mains-primary · optional for Prelims" />
        </div>
        <div class="modal-foot" style="padding:10px 0 0;border-top:none;">
          <button class="btn btn-sm" data-action="close-book-modal" type="button">Cancel</button>
          <button class="btn btn-primary btn-sm" type="submit">${isRename ? 'Save' : 'Add'}</button>
        </div>
      </form>
    `;
  } else if (m.type === 'add-mapping') {
    const ch = (state.booksData?.items || []).find((x) => x.id === m.itemId);
    const q = (state.mappingSearch || '').trim().toLowerCase();
    const matches = allTopics.filter((t) => {
      if (!q) return t.subject === 'Polity' || t.subject === 'Governance & Social Justice';
      return `${t.subject} ${t.section} ${t.main_topic} ${t.topic}`.toLowerCase().includes(q);
    }).slice(0, 40);
    body = `
      <div class="modal-head">
        <div>
          <div class="opt-card-group">Link Syllabus Topic</div>
          <h3>${esc(ch?.title || '')}</h3>
        </div>
        <button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button>
      </div>
      <div class="modal-body form-stack">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="map-topic-search" class="input" style="flex:1;" type="search" placeholder="Search any syllabus topic across all subjects…" value="${esc(state.mappingSearch || '')}" />
          <select id="map-coverage-kind" class="select" style="width:130px;">
            <option value="full">Full match</option>
            <option value="partial">Partial slice</option>
          </select>
        </div>
        <div style="max-height:310px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-sm);">
          ${matches.map((t) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-bottom:1px solid var(--border);font-size:13px;">
              <div style="min-width:0;">
                <div class="lb-sub">${esc(t.subject)} › ${esc(t.main_topic)}</div>
                <div>${esc(t.topic)}</div>
              </div>
              <button class="btn btn-sm" data-action="confirm-add-mapping" data-item-id="${esc(m.itemId)}" data-topic-id="${esc(t.id)}" type="button">Link</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (m.type === 'topic-sources') {
    const t = topicById.get(m.topicId);
    const cov = coverage.get(m.topicId);
    body = `
      <div class="modal-head">
        <div>
          <div class="opt-card-group">${esc(t?.subject || '')} › ${esc(t?.main_topic || '')}</div>
          <h3>Linked Books &amp; Sources</h3>
        </div>
        <button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button>
      </div>
      <div class="modal-body form-stack">
        <div style="font-size:14.5px;line-height:1.5;">${esc(t?.topic || '')}</div>
        <div><span class="cov-pill ${stageBadgeClass(cov.stage)}">${esc(cov.stage)}</span>${cov.multi_source ? ` <span class="lb-sub">· ${cov.sources.length} sources (counted once)</span>` : ''}</div>
        <div>
          <div class="subject-panel-title" style="padding:4px 0 6px;">Mapped Book Chapters (${cov.all_links.length})</div>
          ${cov.all_links.length ? cov.all_links.map((lk) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid var(--border);border-radius:var(--radius-sm);margin-bottom:7px;font-size:13px;">
              <div>
                <strong>${esc(lk.book_short)} — ${esc(lk.chapter_title)}</strong>
                <div class="lb-sub">${esc(lk.coverage_kind)} coverage · ${lk.studied ? 'Studied' : 'Not yet studied'}</div>
              </div>
              <button class="btn btn-sm" data-action="jump-to-book-item" data-book-id="${esc(lk.book_id)}" data-item-id="${esc(lk.item_id)}" type="button">Open</button>
            </div>
          `).join('') : `<div class="lb-sub">No book chapters mapped to this syllabus topic yet.</div>`}
        </div>
        ${cov.has_manual ? `<div class="lb-sub">✓ Also has a preserved manual completion record in the main tracker.</div>` : ''}
      </div>
      <div class="modal-foot"><button class="btn btn-sm" data-action="close-book-modal" type="button">Close</button></div>
    `;
  } else if (m.type === 'import-book') {
    const preview = state.importPreview;
    body = `
      <div class="modal-head">
        <h3>Import / Re-upload Excel or CSV</h3>
        <button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button>
      </div>
      <div class="modal-body form-stack">
        <div class="lb-sub">Preserves your exact chapter sequence, section headings &amp; checkpoint lines. Re-importing updates titles/order <strong>without losing existing progress</strong>.</div>
        <input id="book-import-file" class="input" style="padding-top:8px;" type="file" accept=".xlsx,.xls,.csv" data-book-id="${esc(m.bookId)}" />
        ${preview ? `
          <div style="border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;background:var(--bg-subtle);font-size:13px;">
            <div><strong>${esc(preview.filename)}</strong> — ${preview.sections.length} sections, ${preview.chapters.length} chapters detected</div>
            <div class="lb-sub" style="margin-top:4px;">${preview.chapters.filter((c) => c.suggested.length > 0).length} semantic syllabus links suggested · ${preview.chapters.filter((c) => c.suggested.length === 0).length} left unmatched for review.</div>
          </div>
          <div style="max-height:240px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-sm);">
            ${preview.chapters.slice(0, 50).map((c) => `
              <div style="padding:7px 10px;border-bottom:1px solid var(--border);font-size:12.5px;display:flex;justify-content:space-between;gap:8px;">
                <span>${c.seq}. ${esc(c.title)}</span>
                <span class="lb-sub">${c.suggested.length ? esc(c.suggested[0].main_topic) : 'Unmatched'}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-sm" data-action="close-book-modal" type="button">Cancel</button>
        <button class="btn btn-primary btn-sm" data-action="confirm-import-book" data-book-id="${esc(m.bookId)}" type="button" ${preview ? '' : 'disabled'}>Import &amp; Preserve Progress</button>
      </div>
    `;
  } else if (m.type === 'rev-settings') {
    const cur = (state.booksData?.revision_intervals || [1, 7, 14, 28, 56, 84]).join(', ');
    body = `
      <div class="modal-head"><h3>Edit Spaced Revision Intervals</h3><button class="btn btn-icon btn-sm" data-action="close-book-modal" type="button">×</button></div>
      <form id="rev-settings-form" class="modal-body form-stack">
        <div>
          <label class="field-label">Intervals in days after First Read (comma-separated)</label>
          <input class="input" name="intervals" required value="${esc(cur)}" placeholder="1, 7, 14, 28, 56, 84" />
        </div>
        <div class="modal-foot" style="padding:10px 0 0;border-top:none;">
          <button class="btn btn-sm" data-action="close-book-modal" type="button">Cancel</button>
          <button class="btn btn-primary btn-sm" type="submit">Save Intervals</button>
        </div>
      </form>
    `;
  }

  return `<div class="modal-backdrop" data-action="close-book-modal-bg"><div class="modal-card" role="dialog" aria-modal="true">${body}</div></div>`;
}

export async function handleSpreadsheetFileSelected(file, bookId, state, allTopics, render) {
  if (!file) return;
  const book = (state.booksData?.books || []).find((b) => b.id === bookId);
  try {
    const parsed = await parseBookSpreadsheet(file);
    const chaptersWithMaps = parsed.chapters.map((ch) => {
      const m = suggestMappingsForTitle(ch.title, allTopics, book?.subject || '');
      return {
        ...ch,
        suggested: m.suggestions,
        mappings: m.suggestions.slice(0, 2).map((s) => ({
          topic_id: s.topic_id,
          coverage_kind: s.coverage_kind,
          match_status: m.status,
          note: `Auto-suggested from ${file.name}`,
        })),
      };
    });
    state.importPreview = { filename: file.name, sections: parsed.sections, chapters: chaptersWithMaps };
    render();
  } catch (e) {
    toast(e.message || 'Could not parse spreadsheet.');
  }
}

export async function submitBookImport(bookId, state, reloadBooks, render) {
  if (!state.importPreview) return;
  try {
    const res = await api.importBookChapters(bookId, {
      filename: state.importPreview.filename,
      sections: state.importPreview.sections,
      chapters: state.importPreview.chapters,
    });
    state.importPreview = null;
    state.bookModal = null;
    await reloadBooks();
    toast(`Imported: ${res.added} added, ${res.updated} updated, ${res.preserved} progress kept`);
  } catch (e) {
    toast(e.message || 'Import failed.');
  }
  render();
}
