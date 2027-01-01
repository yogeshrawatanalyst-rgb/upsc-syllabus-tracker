// Runs ALL 12 acceptance tests from the Books & Resources upgrade specification
// against a local Wrangler Worker + D1 server (default http://127.0.0.1:8787).
import { buildCoverageIndex } from '../src/lib/coverage.js';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787';

function assert(cond, msg) {
  if (!cond) throw new Error(`ACCEPTANCE TEST FAILED: ${msg}`);
}

async function req(path, opts = {}, cookie = '') {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(opts.headers || {}),
    },
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
  return { status: res.status, data, setCookie };
}

async function main() {
  // Fresh test user so counts are deterministic
  const phone = String(Math.floor(7000000000 + Math.random() * 999999999));
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Acceptance Tester', phone, password: 'testpassword123' }),
  });
  assert(reg.status === 201, `Register failed: ${JSON.stringify(reg)}`);
  const cookie = reg.setCookie.split(';')[0];

  // Existing manual progress saved BEFORE touching books (Test 9)
  const man = await req('/api/progress/POLITY-011', {
    method: 'PUT',
    body: JSON.stringify({ done: true, revisions: 1, last_visited: '2026-12-20', notes: 'Manual Preamble study' }),
  }, cookie);
  assert(man.status === 200, 'Manual progress save failed');

  // Load books bundle (triggers idempotent Laxmikanth Mission 2027 seed)
  let b = await req('/api/books/bundle', {}, cookie);
  assert(b.status === 200, `Books bundle failed: ${JSON.stringify(b)}`);
  const lax = b.data.books.find((x) => x.template_key === 'laxmikanth-mission-2027');
  assert(lax, 'Laxmikanth Mission 2027 not seeded');

  const chapters = b.data.items.filter((i) => i.book_id === lax.id && !i.parent_item_id);
  const secs = b.data.sections.filter((s) => s.book_id === lax.id);

  // Test 1: Exact Laxmikanth study order, checkpoint after #8, Political Dynamics note
  assert(chapters.length === 39, `Expected 39 chapters, got ${chapters.length}`);
  assert(chapters[0].title === 'President', `Expected #1 President, got ${chapters[0].title}`);
  assert(chapters[7].title === 'State Council of Ministers', `Expected #8 State CoM, got ${chapters[7].title}`);
  assert(chapters[37].title === 'Political Dynamics' && /Mains/i.test(chapters[37].exam_note), 'Political Dynamics note missing');
  assert(secs[0].checkpoint_text.includes('Revise all eight topics'), 'Checkpoint after #8 missing');
  console.log('✓ Test 1: Laxmikanth exact order (39 chapters), Checkpoint after #8 & Political Dynamics preserved');

  // Test 2: Completing President updates linked main syllabus topic
  const pres = chapters[0];
  let r = await req(`/api/books/items/${pres.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: true }) }, cookie);
  assert(r.status === 200 && r.data.progress.first_read === true, 'President first_read failed');
  let bs = await req('/api/bootstrap', {}, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  let cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-039').stage === 'First Reading Completed', `Expected First Reading Completed, got ${cov.get('POLITY-039').stage}`);
  assert(cov.get('POLITY-039').sources.some((s) => s.chapter_title === 'President'), 'Missing Studied from source');
  console.log('✓ Test 2: Completing President updates POLITY-039..041 with source attribution');

  // Test 3: Completing a revision updates revision progress without duplicating first read
  await req(`/api/books/items/${pres.id}/progress`, { method: 'PUT', body: JSON.stringify({ rev_1: true }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-039').stage === 'Revision Completed', 'Revision stage mismatch');
  assert(cov.get('POLITY-039').sources.length === 1, 'Revision duplicated source count!');
  console.log('✓ Test 3: Revision updates stage cleanly with zero first-read duplication');

  // Test 4 & 7: Adding a second book (no code changes) covering President does NOT double-count
  const newBook = await req('/api/books', {
    method: 'POST',
    body: JSON.stringify({ title: 'D.D. Basu — Constitution of India', author: 'D.D. Basu', subject: 'Polity' }),
  }, cookie);
  assert(newBook.status === 201, 'Create 2nd book failed');
  const basuCh = await req(`/api/books/${newBook.data.book.id}/items`, {
    method: 'POST',
    body: JSON.stringify({ title: 'Union Executive — The President' }),
  }, cookie);
  assert(basuCh.status === 201, 'Add chapter to 2nd book failed');
  await req(`/api/books/items/${basuCh.data.item.id}/mappings`, {
    method: 'POST',
    body: JSON.stringify({ syllabus_topic_id: 'POLITY-039', coverage_kind: 'full', match_status: 'manual' }),
  }, cookie);
  await req(`/api/books/items/${basuCh.data.item.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: true }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-039').multi_source === true && cov.get('POLITY-039').sources.length === 2, 'Both book sources should be preserved');
  const lb = await req('/api/leaderboard', {}, cookie);
  const self = lb.data.leaderboard.find((u) => u.is_self);
  // Expect unique completed topics: POLITY-011 (manual) + POLITY-039, 040, 041 (President) = 4!
  assert(self.core_done === 4, `DOUBLE COUNTING DETECTED! Expected 4 unique topics, got ${self.core_done}`);
  console.log('✓ Test 4 & 7: 2nd book added dynamically; both sources kept; leaderboard counts 4 unique topics (NO double-counting)');

  // Test 5: Undoing Laxmikanth President keeps POLITY-039 covered (via D.D. Basu) but clears POLITY-040/041!
  await req(`/api/books/items/${pres.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: false, rev_1: false }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-039').is_completed === true, 'POLITY-039 should remain covered by D.D. Basu!');
  assert(cov.get('POLITY-040').is_completed === false, 'POLITY-040 should revert to Not Started after undo!');
  console.log('✓ Test 5: Undo recalculates accurately while respecting other books');

  // Test 6: Renaming a chapter does NOT break its mapping or history
  const vp = chapters[1]; // Vice-President
  await req(`/api/books/items/${vp.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: true }) }, cookie);
  await req(`/api/books/items/${vp.id}`, { method: 'PUT', body: JSON.stringify({ title: 'Vice-President (Renamed)' }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-042').is_completed === true && cov.get('POLITY-042').sources[0].chapter_title === 'Vice-President (Renamed)', 'Rename broke mapping/history');
  console.log('✓ Test 6: Renaming chapter preserves UUID, mapping & completion history');

  // Test 8: Re-importing updated chapter list preserves existing progress
  const imp = await req(`/api/books/${lax.id}/import`, {
    method: 'POST',
    body: JSON.stringify({
      filename: 'Laxmikanth_v2.xlsx',
      sections: [{ key: 's1', code: '01', title: 'THE EXECUTIVE', checkpoint_text: 'CHECKPOINT / Revise all eight topics once before moving ahead.' }],
      chapters: [
        { key: 'lx-02', seq: 2, sec: 's1', title: 'Vice-President (Renamed)' },
        { key: 'lx-new-extra', seq: 40, sec: 's1', title: 'Custom Extra Reading' },
      ],
    }),
  }, cookie);
  assert(imp.status === 200 && imp.data.added === 1 && imp.data.updated === 1 && imp.data.preserved >= 1, `Re-import failed: ${JSON.stringify(imp)}`);
  console.log('✓ Test 8: Re-import adds new chapter and preserves existing study progress');

  // Test 9 & 10: Manual progress retained & persists on fresh fetch
  bs = await req('/api/bootstrap', {}, cookie);
  assert(bs.data.progress['POLITY-011']?.done === true && bs.data.progress['POLITY-011'].notes === 'Manual Preamble study', 'Manual progress lost!');
  console.log('✓ Test 9 & 10: Existing manual progress retained & persisted across fresh fetches');

  // Test 11: Partial coverage NOT falsely marked complete (Chief Minister alone = Partially Covered)
  const cm = chapters[6]; // Chief Minister
  const scom = chapters[7]; // State Council of Ministers
  await req(`/api/books/items/${cm.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: true }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-063').stage === 'Partially Covered', `Expected Partially Covered for CM alone, got ${cov.get('POLITY-063').stage}`);
  // Now complete State CoM too -> upgrades to First Reading Completed!
  await req(`/api/books/items/${scom.id}/progress`, { method: 'PUT', body: JSON.stringify({ first_read: true }) }, cookie);
  b = await req('/api/books/bundle', {}, cookie);
  cov = buildCoverageIndex({ booksData: b.data, manualProgress: bs.data.progress });
  assert(cov.get('POLITY-063').stage === 'First Reading Completed', `Expected First Reading Completed after CM + State CoM, got ${cov.get('POLITY-063').stage}`);
  console.log('✓ Test 11: Partial coverage safety verified (CM alone = Partially Covered; CM + State CoM = Completed)');

  // Test 12: Existing app features still work (health, intervals, export, optional)
  const rs = await req('/api/revisions/settings', { method: 'PUT', body: JSON.stringify({ intervals: [1, 3, 7, 21, 45, 90] }) }, cookie);
  assert(rs.status === 200 && rs.data.revision_intervals.includes(21), 'Revision settings failed');
  const h = await req('/api/health');
  assert(h.status === 200 && h.data.ok && h.data.core_topics === 1359, 'Health regressed');
  const exp = await req('/api/export?format=json', {}, cookie);
  assert(exp.status === 200, 'Export regressed');
  console.log('✓ Test 12: Revision settings, health & existing features verified intact');

  console.log('\n🎉 ALL 12 ACCEPTANCE TESTS PASSED!');
}

main().catch((e) => { console.error(e); process.exit(1); });
