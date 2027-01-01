import laxmikanthSeed from './laxmikanth_seed.json';

let schemaReady = false;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, template_key TEXT, title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS book_sections (
    id TEXT PRIMARY KEY, book_id TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'section' CHECK (kind IN ('section', 'checkpoint', 'milestone')),
    checkpoint_text TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS book_items (
    id TEXT PRIMARY KEY, book_id TEXT NOT NULL, section_id TEXT, parent_item_id TEXT,
    item_key TEXT, seq_number INTEGER, title TEXT NOT NULL, exam_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    sort_order INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
    FOREIGN KEY (section_id) REFERENCES book_sections(id) ON DELETE SET NULL,
    FOREIGN KEY (parent_item_id) REFERENCES book_items(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS book_syllabus_mappings (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, book_item_id TEXT NOT NULL,
    syllabus_topic_id TEXT NOT NULL,
    coverage_kind TEXT NOT NULL DEFAULT 'full' CHECK (coverage_kind IN ('full', 'partial')),
    match_status TEXT NOT NULL DEFAULT 'suggested' CHECK (match_status IN ('approved', 'suggested', 'ambiguous', 'manual')),
    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    UNIQUE (book_item_id, syllabus_topic_id),
    FOREIGN KEY (book_item_id) REFERENCES book_items(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS book_item_progress (
    user_id TEXT NOT NULL, book_item_id TEXT NOT NULL,
    first_read INTEGER NOT NULL DEFAULT 0 CHECK (first_read IN (0, 1)), first_read_at TEXT NOT NULL DEFAULT '',
    rev_1 INTEGER NOT NULL DEFAULT 0 CHECK (rev_1 IN (0, 1)), rev_1_at TEXT NOT NULL DEFAULT '',
    rev_2 INTEGER NOT NULL DEFAULT 0 CHECK (rev_2 IN (0, 1)), rev_2_at TEXT NOT NULL DEFAULT '',
    rev_3 INTEGER NOT NULL DEFAULT 0 CHECK (rev_3 IN (0, 1)), rev_3_at TEXT NOT NULL DEFAULT '',
    pyq_done INTEGER NOT NULL DEFAULT 0 CHECK (pyq_done IN (0, 1)), pyq_done_at TEXT NOT NULL DEFAULT '',
    notes_done INTEGER NOT NULL DEFAULT 0 CHECK (notes_done IN (0, 1)),
    confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('low', 'medium', 'high')),
    last_studied_date TEXT NOT NULL DEFAULT '', personal_notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, book_item_id),
    FOREIGN KEY (book_item_id) REFERENCES book_items(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS study_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('book_item', 'manual_syllabus', 'checkpoint')),
    source_id TEXT NOT NULL, action TEXT NOT NULL, occurred_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS revision_settings (
    user_id TEXT PRIMARY KEY, intervals_json TEXT NOT NULL DEFAULT '[1,7,14,28,56,84]', updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS import_history (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, book_id TEXT NOT NULL, filename TEXT NOT NULL,
    added_count INTEGER NOT NULL DEFAULT 0, updated_count INTEGER NOT NULL DEFAULT 0,
    preserved_progress_count INTEGER NOT NULL DEFAULT 0, imported_at TEXT NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_books_user ON books(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_book_sections_book ON book_sections(book_id, sort_order)`,
  `CREATE INDEX IF NOT EXISTS idx_book_items_book ON book_items(book_id, sort_order)`,
  `CREATE INDEX IF NOT EXISTS idx_book_items_parent ON book_items(parent_item_id)`,
  `CREATE INDEX IF NOT EXISTS idx_book_mappings_user ON book_syllabus_mappings(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_book_mappings_topic ON book_syllabus_mappings(syllabus_topic_id)`,
  `CREATE INDEX IF NOT EXISTS idx_book_progress_user ON book_item_progress(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_study_events_user ON study_events(user_id, occurred_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_import_history_book ON import_history(book_id, imported_at DESC)`,
];

export async function ensureBooksSchema(env) {
  if (schemaReady) return;
  for (const sql of SCHEMA_STATEMENTS) {
    await env.DB.prepare(sql).run();
  }
  schemaReady = true;
}

export async function ensureDefaultBookForUser(env, userId, topicMap) {
  const existing = await env.DB.prepare(
    'SELECT id FROM books WHERE user_id = ? AND template_key = ? LIMIT 1'
  ).bind(userId, laxmikanthSeed.template_key).first();

  if (existing) {
    // Self-heal if an earlier partial seed created the book row with 0 chapters
    const cnt = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM book_items WHERE book_id = ?'
    ).bind(existing.id).first();
    if ((cnt?.c || 0) > 0) return existing.id;
    await env.DB.prepare('DELETE FROM books WHERE id = ?').bind(existing.id).run();
  }

  const nowIso = new Date().toISOString();
  const bookId = `bk-${crypto.randomUUID()}`;

  // 1. Create book row
  await env.DB.prepare(
    'INSERT INTO books (id, user_id, template_key, title, author, subject, subtitle, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    bookId, userId, laxmikanthSeed.template_key,
    laxmikanthSeed.title, laxmikanthSeed.author, laxmikanthSeed.subject,
    laxmikanthSeed.subtitle, 'active', 1, nowIso, nowIso
  ).run();

  // 2. Insert sections
  const secIdByKey = {};
  const secStmts = [];
  laxmikanthSeed.sections.forEach((sec, idx) => {
    const secId = `sec-${crypto.randomUUID()}`;
    secIdByKey[sec.key] = secId;
    secStmts.push(
      env.DB.prepare(
        'INSERT INTO book_sections (id, book_id, code, title, kind, checkpoint_text, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(secId, bookId, sec.code || '', sec.title, 'section', sec.checkpoint_text || '', idx + 1)
    );
  });
  await env.DB.batch(secStmts);

  // 3. Insert top-level chapters first (so all parent_item_id FKs exist)
  const chapterStmts = [];
  const subtopicStmts = [];
  const mappingStmts = [];
  let sortIdx = 0;

  for (const ch of laxmikanthSeed.chapters) {
    sortIdx++;
    const chId = `bi-${crypto.randomUUID()}`;
    const secId = secIdByKey[ch.sec] || null;
    chapterStmts.push(
      env.DB.prepare(
        'INSERT INTO book_items (id, book_id, section_id, parent_item_id, item_key, seq_number, title, exam_note, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(chId, bookId, secId, ch.key, ch.seq, ch.title, ch.exam_note || '', 'active', sortIdx, nowIso, nowIso)
    );

    for (const m of ch.maps || []) {
      if (!topicMap[m.topic_id]) continue;
      mappingStmts.push(
        env.DB.prepare(
          'INSERT OR IGNORE INTO book_syllabus_mappings (id, user_id, book_item_id, syllabus_topic_id, coverage_kind, match_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(`mp-${crypto.randomUUID()}`, userId, chId, m.topic_id, m.kind || 'full', m.status || 'approved', m.note || '', nowIso)
      );
    }

    if (Array.isArray(ch.subtopics)) {
      for (const sub of ch.subtopics) {
        sortIdx++;
        const subId = `bi-${crypto.randomUUID()}`;
        subtopicStmts.push(
          env.DB.prepare(
            'INSERT INTO book_items (id, book_id, section_id, parent_item_id, item_key, seq_number, title, exam_note, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)'
          ).bind(subId, bookId, secId, chId, sub.key, sub.title, '', 'active', sortIdx, nowIso, nowIso)
        );
        for (const sm of sub.maps || []) {
          if (!topicMap[sm.topic_id]) continue;
          mappingStmts.push(
            env.DB.prepare(
              'INSERT OR IGNORE INTO book_syllabus_mappings (id, user_id, book_item_id, syllabus_topic_id, coverage_kind, match_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(`mp-${crypto.randomUUID()}`, userId, subId, sm.topic_id, sm.kind || 'partial', sm.status || 'approved', sm.note || '', nowIso)
          );
        }
      }
    }
  }

  for (let i = 0; i < chapterStmts.length; i += 25) {
    await env.DB.batch(chapterStmts.slice(i, i + 25));
  }
  for (let i = 0; i < subtopicStmts.length; i += 25) {
    await env.DB.batch(subtopicStmts.slice(i, i + 25));
  }
  for (let i = 0; i < mappingStmts.length; i += 25) {
    await env.DB.batch(mappingStmts.slice(i, i + 25));
  }
  return bookId;
}

function normTitle(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseIntervals(raw) {
  try {
    const arr = JSON.parse(raw || '');
    if (Array.isArray(arr) && arr.length > 0 && arr.every((n) => Number.isInteger(n) && n >= 1 && n <= 365)) {
      return [...new Set(arr)].sort((a, b) => a - b).slice(0, 10);
    }
  } catch {}
  return [1, 7, 14, 28, 56, 84];
}

export async function handleBooksRequest({ path, method, request, env, user, topicMap, json, err, readJson }) {
  if (!path.startsWith('/api/books') && !path.startsWith('/api/revisions')) return null;

  try {
    await ensureBooksSchema(env);
  } catch (ddlErr) {
    console.error('Books schema error:', ddlErr);
    return json({ error: `Could not initialize Books tables: ${ddlErr?.message || 'database error'}` }, 500);
  }

  // GET /api/books/bundle
  if (path === '/api/books/bundle' && method === 'GET') {
    try {
      await ensureDefaultBookForUser(env, user.id, topicMap);
    } catch (seedErr) {
      console.error('Books seed error:', seedErr);
      return json({ error: `Could not initialize Laxmikanth starter book: ${seedErr?.message || 'database error'}` }, 500);
    }
    const [booksRes, secRes, itemsRes, mapRes, progRes, revRow, impRes, evRes] = await Promise.all([
      env.DB.prepare('SELECT * FROM books WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC').bind(user.id).all(),
      env.DB.prepare('SELECT s.* FROM book_sections s JOIN books b ON b.id = s.book_id WHERE b.user_id = ? ORDER BY s.sort_order ASC').bind(user.id).all(),
      env.DB.prepare('SELECT i.* FROM book_items i JOIN books b ON b.id = i.book_id WHERE b.user_id = ? ORDER BY i.sort_order ASC, i.seq_number ASC').bind(user.id).all(),
      env.DB.prepare('SELECT * FROM book_syllabus_mappings WHERE user_id = ?').bind(user.id).all(),
      env.DB.prepare('SELECT * FROM book_item_progress WHERE user_id = ?').bind(user.id).all(),
      env.DB.prepare('SELECT intervals_json FROM revision_settings WHERE user_id = ?').bind(user.id).first(),
      env.DB.prepare('SELECT * FROM import_history WHERE user_id = ? ORDER BY imported_at DESC LIMIT 20').bind(user.id).all(),
      env.DB.prepare('SELECT * FROM study_events WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 25').bind(user.id).all(),
    ]);

    const itemProgress = {};
    for (const r of progRes.results || []) {
      itemProgress[r.book_item_id] = {
        first_read: Boolean(r.first_read),
        first_read_at: r.first_read_at || '',
        rev_1: Boolean(r.rev_1),
        rev_1_at: r.rev_1_at || '',
        rev_2: Boolean(r.rev_2),
        rev_2_at: r.rev_2_at || '',
        rev_3: Boolean(r.rev_3),
        rev_3_at: r.rev_3_at || '',
        pyq_done: Boolean(r.pyq_done),
        pyq_done_at: r.pyq_done_at || '',
        notes_done: Boolean(r.notes_done),
        confidence: r.confidence || 'medium',
        last_studied_date: r.last_studied_date || '',
        personal_notes: r.personal_notes || '',
        updated_at: r.updated_at || '',
      };
    }

    return json({
      books: booksRes.results || [],
      sections: secRes.results || [],
      items: itemsRes.results || [],
      mappings: mapRes.results || [],
      item_progress: itemProgress,
      revision_intervals: parseIntervals(revRow?.intervals_json),
      import_history: impRes.results || [],
      recent_events: evRes.results || [],
    });
  }

  // POST /api/books — create new book
  if (path === '/api/books' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');
    const title = String(body.title || '').trim().slice(0, 140);
    const author = String(body.author || '').trim().slice(0, 100);
    const subject = String(body.subject || '').trim().slice(0, 80);
    const subtitle = String(body.subtitle || '').trim().slice(0, 160);
    if (title.length < 2) return err('Book title is required.');
    if (!subject) return err('Subject is required.');
    const nowIso = new Date().toISOString();
    const id = `bk-${crypto.randomUUID()}`;
    const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM books WHERE user_id = ?').bind(user.id).first();
    await env.DB.prepare(
      'INSERT INTO books (id, user_id, template_key, title, author, subject, subtitle, status, sort_order, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, user.id, title, author, subject, subtitle, 'active', (cnt?.c || 0) + 1, nowIso, nowIso).run();
    const book = await env.DB.prepare('SELECT * FROM books WHERE id = ?').bind(id).first();
    return json({ book }, 201);
  }

  // PUT / DELETE /api/books/:id
  const bookMatch = path.match(/^\/api\/books\/([^/]+)$/);
  if (bookMatch && (method === 'PUT' || method === 'DELETE')) {
    const bookId = decodeURIComponent(bookMatch[1]);
    const own = await env.DB.prepare('SELECT * FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).first();
    if (!own) return err('Book not found.', 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).run();
      return json({ ok: true, deleted_id: bookId });
    }
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');
    const title = body.title !== undefined ? String(body.title).trim().slice(0, 140) : own.title;
    const author = body.author !== undefined ? String(body.author).trim().slice(0, 100) : own.author;
    const subject = body.subject !== undefined ? String(body.subject).trim().slice(0, 80) : own.subject;
    const subtitle = body.subtitle !== undefined ? String(body.subtitle).trim().slice(0, 160) : own.subtitle;
    const status = body.status === 'archived' || body.status === 'active' ? body.status : own.status;
    if (!title) return err('Book title cannot be empty.');
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      'UPDATE books SET title = ?, author = ?, subject = ?, subtitle = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).bind(title, author, subject, subtitle, status, nowIso, bookId, user.id).run();
    const updated = await env.DB.prepare('SELECT * FROM books WHERE id = ?').bind(bookId).first();
    return json({ book: updated });
  }

  // POST /api/books/:id/sections — add section/checkpoint
  const secMatch = path.match(/^\/api\/books\/([^/]+)\/sections$/);
  if (secMatch && method === 'POST') {
    const bookId = decodeURIComponent(secMatch[1]);
    const own = await env.DB.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).first();
    if (!own) return err('Book not found.', 404);
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');
    const title = String(body.title || '').trim().slice(0, 160);
    if (!title) return err('Section title is required.');
    const code = String(body.code || '').trim().slice(0, 12);
    const kind = ['section', 'checkpoint', 'milestone'].includes(body.kind) ? body.kind : 'section';
    const checkpointText = String(body.checkpoint_text || '').trim().slice(0, 280);
    const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM book_sections WHERE book_id = ?').bind(bookId).first();
    const id = `sec-${crypto.randomUUID()}`;
    await env.DB.prepare(
      'INSERT INTO book_sections (id, book_id, code, title, kind, checkpoint_text, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, bookId, code, title, kind, checkpointText, (cnt?.c || 0) + 1).run();
    const section = await env.DB.prepare('SELECT * FROM book_sections WHERE id = ?').bind(id).first();
    return json({ section }, 201);
  }

  // POST /api/books/:id/items — add chapter or subtopic
  const addItemMatch = path.match(/^\/api\/books\/([^/]+)\/items$/);
  if (addItemMatch && method === 'POST') {
    const bookId = decodeURIComponent(addItemMatch[1]);
    const own = await env.DB.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).first();
    if (!own) return err('Book not found.', 404);
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');
    const title = String(body.title || '').trim().slice(0, 220);
    if (!title) return err('Chapter or subtopic title is required.');
    const sectionId = body.section_id || null;
    const parentItemId = body.parent_item_id || null;
    const examNote = String(body.exam_note || '').trim().slice(0, 160);
    const cnt = await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m, COUNT(*) AS c FROM book_items WHERE book_id = ? AND parent_item_id IS NULL').bind(bookId).first();
    const id = `bi-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const seq = parentItemId ? null : (Number.isInteger(body.seq_number) ? body.seq_number : (cnt?.c || 0) + 1);
    const key = `${seq || 'sub'}-${normTitle(title).slice(0, 32)}`;
    await env.DB.prepare(
      'INSERT INTO book_items (id, book_id, section_id, parent_item_id, item_key, seq_number, title, exam_note, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, bookId, sectionId, parentItemId, key, seq, title, examNote, 'active', (cnt?.m || 0) + 1, nowIso, nowIso).run();
    const item = await env.DB.prepare('SELECT * FROM book_items WHERE id = ?').bind(id).first();
    return json({ item }, 201);
  }

  // PUT / DELETE /api/books/items/:itemId — rename/edit preserves UUID, mappings & history!
  const itemMatch = path.match(/^\/api\/books\/items\/([^/]+)$/);
  if (itemMatch && (method === 'PUT' || method === 'DELETE')) {
    const itemId = decodeURIComponent(itemMatch[1]);
    const own = await env.DB.prepare(
      'SELECT i.* FROM book_items i JOIN books b ON b.id = i.book_id WHERE i.id = ? AND b.user_id = ?'
    ).bind(itemId, user.id).first();
    if (!own) return err('Chapter or subtopic not found.', 404);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM book_items WHERE id = ?').bind(itemId).run();
      return json({ ok: true, deleted_id: itemId });
    }
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');
    const title = body.title !== undefined ? String(body.title).trim().slice(0, 220) : own.title;
    const examNote = body.exam_note !== undefined ? String(body.exam_note).trim().slice(0, 160) : own.exam_note;
    const sectionId = body.section_id !== undefined ? (body.section_id || null) : own.section_id;
    const status = body.status === 'archived' || body.status === 'active' ? body.status : own.status;
    if (!title) return err('Title cannot be empty.');
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      'UPDATE book_items SET title = ?, exam_note = ?, section_id = ?, status = ?, updated_at = ? WHERE id = ?'
    ).bind(title, examNote, sectionId, status, nowIso, itemId).run();
    const updated = await env.DB.prepare('SELECT * FROM book_items WHERE id = ?').bind(itemId).first();
    return json({ item: updated });
  }

  // POST /api/books/:id/reorder — rearrange chapter sequence
  const reorderMatch = path.match(/^\/api\/books\/([^/]+)\/reorder$/);
  if (reorderMatch && method === 'POST') {
    const bookId = decodeURIComponent(reorderMatch[1]);
    const own = await env.DB.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).first();
    if (!own) return err('Book not found.', 404);
    const body = await readJson(request);
    if (!body || !Array.isArray(body.ordered_ids)) return err('ordered_ids array required.');
    const stmts = body.ordered_ids.slice(0, 500).map((id, idx) =>
      env.DB.prepare('UPDATE book_items SET sort_order = ?, seq_number = ? WHERE id = ? AND book_id = ?').bind(idx + 1, idx + 1, String(id), bookId)
    );
    for (let i = 0; i < stmts.length; i += 60) await env.DB.batch(stmts.slice(i, i + 60));
    return json({ ok: true });
  }

  // PUT /api/books/items/:itemId/progress — distinct reading/revision/PYQ/notes/confidence dimensions
  const progMatch = path.match(/^\/api\/books\/items\/([^/]+)\/progress$/);
  if (progMatch && method === 'PUT') {
    const itemId = decodeURIComponent(progMatch[1]);
    const own = await env.DB.prepare(
      'SELECT i.id FROM book_items i JOIN books b ON b.id = i.book_id WHERE i.id = ? AND b.user_id = ?'
    ).bind(itemId, user.id).first();
    if (!own) return err('Item not found.', 404);
    const body = await readJson(request);
    if (!body) return err('Invalid JSON body.');

    const prev = await env.DB.prepare('SELECT * FROM book_item_progress WHERE user_id = ? AND book_item_id = ?').bind(user.id, itemId).first();
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    const boolField = (k) => (body[k] !== undefined ? (body[k] ? 1 : 0) : (prev?.[k] || 0));
    const first_read = boolField('first_read');
    const rev_1 = boolField('rev_1');
    const rev_2 = boolField('rev_2');
    const rev_3 = boolField('rev_3');
    const pyq_done = boolField('pyq_done');
    const notes_done = boolField('notes_done');

    const stamp = (flag, prevFlag, prevAt) => (flag ? (prevFlag && prevAt ? prevAt : nowIso) : '');
    const first_read_at = stamp(first_read, prev?.first_read, prev?.first_read_at);
    const rev_1_at = stamp(rev_1, prev?.rev_1, prev?.rev_1_at);
    const rev_2_at = stamp(rev_2, prev?.rev_2, prev?.rev_2_at);
    const rev_3_at = stamp(rev_3, prev?.rev_3, prev?.rev_3_at);
    const pyq_done_at = stamp(pyq_done, prev?.pyq_done, prev?.pyq_done_at);

    const confidence = ['low', 'medium', 'high'].includes(body.confidence) ? body.confidence : (prev?.confidence || 'medium');
    const anyActive = first_read || rev_1 || rev_2 || rev_3 || pyq_done;
    let last_studied_date = body.last_studied_date !== undefined
      ? (/^\d{4}-\d{2}-\d{2}$/.test(String(body.last_studied_date)) ? String(body.last_studied_date) : '')
      : (prev?.last_studied_date || '');
    if (anyActive && !last_studied_date) last_studied_date = today;
    if (!anyActive && body.last_studied_date === undefined) last_studied_date = '';
    const personal_notes = body.personal_notes !== undefined ? String(body.personal_notes).slice(0, 2000) : (prev?.personal_notes || '');

    await env.DB.prepare(`
      INSERT INTO book_item_progress (
        user_id, book_item_id, first_read, first_read_at, rev_1, rev_1_at, rev_2, rev_2_at,
        rev_3, rev_3_at, pyq_done, pyq_done_at, notes_done, confidence, last_studied_date, personal_notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, book_item_id) DO UPDATE SET
        first_read = excluded.first_read, first_read_at = excluded.first_read_at,
        rev_1 = excluded.rev_1, rev_1_at = excluded.rev_1_at,
        rev_2 = excluded.rev_2, rev_2_at = excluded.rev_2_at,
        rev_3 = excluded.rev_3, rev_3_at = excluded.rev_3_at,
        pyq_done = excluded.pyq_done, pyq_done_at = excluded.pyq_done_at,
        notes_done = excluded.notes_done, confidence = excluded.confidence,
        last_studied_date = excluded.last_studied_date, personal_notes = excluded.personal_notes,
        updated_at = excluded.updated_at
    `).bind(
      user.id, itemId, first_read, first_read_at, rev_1, rev_1_at, rev_2, rev_2_at,
      rev_3, rev_3_at, pyq_done, pyq_done_at, notes_done, confidence, last_studied_date, personal_notes, nowIso
    ).run();

    // Log study event cleanly
    const evAction = first_read && !prev?.first_read ? 'first_read'
      : rev_1 && !prev?.rev_1 ? 'rev_1'
      : rev_2 && !prev?.rev_2 ? 'rev_2'
      : rev_3 && !prev?.rev_3 ? 'rev_3'
      : pyq_done && !prev?.pyq_done ? 'pyq'
      : (!first_read && prev?.first_read ? 'undo' : null);
    if (evAction) {
      await env.DB.prepare(
        'INSERT INTO study_events (user_id, source_type, source_id, action, occurred_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(user.id, 'book_item', itemId, evAction, nowIso).run();
    }

    return json({
      item_id: itemId,
      progress: {
        first_read: Boolean(first_read), first_read_at,
        rev_1: Boolean(rev_1), rev_1_at, rev_2: Boolean(rev_2), rev_2_at, rev_3: Boolean(rev_3), rev_3_at,
        pyq_done: Boolean(pyq_done), pyq_done_at, notes_done: Boolean(notes_done),
        confidence, last_studied_date, personal_notes, updated_at: nowIso,
      },
    });
  }

  // POST /api/books/items/:itemId/mappings — add or approve/modify mapping
  const addMapMatch = path.match(/^\/api\/books\/items\/([^/]+)\/mappings$/);
  if (addMapMatch && method === 'POST') {
    const itemId = decodeURIComponent(addMapMatch[1]);
    const own = await env.DB.prepare(
      'SELECT i.id FROM book_items i JOIN books b ON b.id = i.book_id WHERE i.id = ? AND b.user_id = ?'
    ).bind(itemId, user.id).first();
    if (!own) return err('Item not found.', 404);
    const body = await readJson(request);
    if (!body || !topicMap[body.syllabus_topic_id]) return err('Valid syllabus_topic_id required.');
    const coverage_kind = body.coverage_kind === 'partial' ? 'partial' : 'full';
    const match_status = ['approved', 'suggested', 'ambiguous', 'manual'].includes(body.match_status) ? body.match_status : 'approved';
    const note = String(body.note || '').trim().slice(0, 220);
    const nowIso = new Date().toISOString();
    const id = `mp-${crypto.randomUUID()}`;
    await env.DB.prepare(`
      INSERT INTO book_syllabus_mappings (id, user_id, book_item_id, syllabus_topic_id, coverage_kind, match_status, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(book_item_id, syllabus_topic_id) DO UPDATE SET
        coverage_kind = excluded.coverage_kind,
        match_status = excluded.match_status,
        note = excluded.note
    `).bind(id, user.id, itemId, body.syllabus_topic_id, coverage_kind, match_status, note, nowIso).run();
    const mapping = await env.DB.prepare(
      'SELECT * FROM book_syllabus_mappings WHERE book_item_id = ? AND syllabus_topic_id = ?'
    ).bind(itemId, body.syllabus_topic_id).first();
    return json({ mapping }, 201);
  }

  // DELETE /api/books/mappings/:mappingId
  const delMapMatch = path.match(/^\/api\/books\/mappings\/([^/]+)$/);
  if (delMapMatch && method === 'DELETE') {
    const mapId = decodeURIComponent(delMapMatch[1]);
    await env.DB.prepare('DELETE FROM book_syllabus_mappings WHERE id = ? AND user_id = ?').bind(mapId, user.id).run();
    return json({ ok: true, deleted_id: mapId });
  }

  // POST /api/books/:id/import — non-destructive Excel/CSV import / re-import!
  const impMatch = path.match(/^\/api\/books\/([^/]+)\/import$/);
  if (impMatch && method === 'POST') {
    const bookId = decodeURIComponent(impMatch[1]);
    const own = await env.DB.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').bind(bookId, user.id).first();
    if (!own) return err('Book not found.', 404);
    const body = await readJson(request);
    if (!body || !Array.isArray(body.chapters)) return err('chapters array required.');

    const filename = String(body.filename || 'import.xlsx').slice(0, 120);
    const existingSecs = (await env.DB.prepare('SELECT * FROM book_sections WHERE book_id = ?').bind(bookId).all()).results || [];
    const existingItems = (await env.DB.prepare('SELECT * FROM book_items WHERE book_id = ? AND parent_item_id IS NULL').bind(bookId).all()).results || [];
    const progRows = (await env.DB.prepare('SELECT book_item_id FROM book_item_progress WHERE user_id = ?').bind(user.id).all()).results || [];
    const hasProgSet = new Set(progRows.map((r) => r.book_item_id));

    const secByNorm = new Map(existingSecs.map((s) => [normTitle(s.title), s]));
    const secIdByKey = {};
    const stmts = [];
    const nowIso = new Date().toISOString();

    for (const [sIdx, s] of (body.sections || []).entries()) {
      const nt = normTitle(s.title);
      if (secByNorm.has(nt)) {
        const ex = secByNorm.get(nt);
        secIdByKey[s.key] = ex.id;
        if (s.checkpoint_text) {
          stmts.push(env.DB.prepare('UPDATE book_sections SET checkpoint_text = ?, sort_order = ? WHERE id = ?').bind(String(s.checkpoint_text).slice(0, 280), sIdx + 1, ex.id));
        }
      } else {
        const sid = `sec-${crypto.randomUUID()}`;
        secIdByKey[s.key] = sid;
        secByNorm.set(nt, { id: sid });
        stmts.push(
          env.DB.prepare('INSERT INTO book_sections (id, book_id, code, title, kind, checkpoint_text, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(sid, bookId, String(s.code || '').slice(0, 12), String(s.title || 'Chapters').slice(0, 160), 'section', String(s.checkpoint_text || '').slice(0, 280), sIdx + 1)
        );
      }
    }

    const itemByKey = new Map(existingItems.filter((i) => i.item_key).map((i) => [i.item_key, i]));
    const itemByNorm = new Map(existingItems.map((i) => [normTitle(i.title), i]));
    let added = 0;
    let updated = 0;
    let preserved = 0;

    for (const [idx, ch] of body.chapters.slice(0, 400).entries()) {
      const title = String(ch.title || '').trim().slice(0, 220);
      if (!title) continue;
      const match = (ch.key && itemByKey.get(ch.key)) || itemByNorm.get(normTitle(title));
      const secId = secIdByKey[ch.sec] || null;
      const seq = Number.isInteger(ch.seq) ? ch.seq : idx + 1;
      const examNote = String(ch.exam_note || '').slice(0, 160);

      if (match) {
        updated++;
        if (hasProgSet.has(match.id)) preserved++;
        // Non-destructive update: keeps UUID, mappings, and ALL progress!
        stmts.push(
          env.DB.prepare('UPDATE book_items SET title = ?, section_id = COALESCE(?, section_id), seq_number = ?, exam_note = CASE WHEN ? != "" THEN ? ELSE exam_note END, sort_order = ?, updated_at = ? WHERE id = ?')
            .bind(title, secId, seq, examNote, examNote, idx + 1, nowIso, match.id)
        );
      } else {
        added++;
        const chId = `bi-${crypto.randomUUID()}`;
        const key = String(ch.key || `imp-${seq}-${normTitle(title).slice(0, 28)}`);
        stmts.push(
          env.DB.prepare('INSERT INTO book_items (id, book_id, section_id, parent_item_id, item_key, seq_number, title, exam_note, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(chId, bookId, secId, key, seq, title, examNote, 'active', idx + 1, nowIso, nowIso)
        );
        for (const m of ch.mappings || []) {
          if (!topicMap[m.topic_id]) continue;
          stmts.push(
            env.DB.prepare('INSERT OR IGNORE INTO book_syllabus_mappings (id, user_id, book_item_id, syllabus_topic_id, coverage_kind, match_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
              .bind(`mp-${crypto.randomUUID()}`, user.id, chId, m.topic_id, m.coverage_kind === 'partial' ? 'partial' : 'full', m.match_status || 'suggested', String(m.note || '').slice(0, 200), nowIso)
          );
        }
      }
    }

    stmts.push(
      env.DB.prepare('INSERT INTO import_history (id, user_id, book_id, filename, added_count, updated_count, preserved_progress_count, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(`imp-${crypto.randomUUID()}`, user.id, bookId, filename, added, updated, preserved, nowIso)
    );

    for (let i = 0; i < stmts.length; i += 60) await env.DB.batch(stmts.slice(i, i + 60));
    return json({ ok: true, added, updated, preserved });
  }

  // PUT /api/revisions/settings — configurable spaced intervals
  if (path === '/api/revisions/settings' && method === 'PUT') {
    const body = await readJson(request);
    if (!body || !Array.isArray(body.intervals)) return err('intervals array required.');
    const cleaned = [...new Set(body.intervals.map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 365))].sort((a, b) => a - b).slice(0, 10);
    if (!cleaned.length) return err('Provide at least one positive day interval.');
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO revision_settings (user_id, intervals_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET intervals_json = excluded.intervals_json, updated_at = excluded.updated_at
    `).bind(user.id, JSON.stringify(cleaned), nowIso).run();
    return json({ revision_intervals: cleaned });
  }

  return err('Books endpoint not found.', 404);
}
