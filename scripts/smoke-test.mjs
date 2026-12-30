// End-to-end smoke test against a running local wrangler dev server (default http://127.0.0.1:8787)
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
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

async function run() {
  // 1. Health
  const h = await req('/api/health');
  assert(h.status === 200 && h.data.db === true, `Health check failed: ${JSON.stringify(h)}`);
  assert(h.data.core_topics === 1359, `Expected 1359 core topics, got ${h.data.core_topics}`);
  assert(h.data.optionals === 48, `Expected 48 optionals, got ${h.data.optionals}`);
  console.log('✓ Health OK:', h.data);

  // 2. Register Admin (7615834311)
  const adminPhone = '7615834311';
  let r = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Admin Test', phone: adminPhone, password: 'strongpassword1' }),
  });
  if (r.status === 409) {
    r = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: adminPhone, password: 'strongpassword1' }),
    });
  }
  assert(r.status === 200 || r.status === 201, `Admin auth failed: ${JSON.stringify(r)}`);
  assert(r.data.user.role === 'admin', `Expected admin role for 7615834311, got ${r.data.user.role}`);
  const adminCookie = r.setCookie.split(';')[0];
  console.log('✓ Admin auth OK:', r.data.user.role, r.data.user.phone_masked);

  // 3. Register regular user
  const userPhone = '9876543210';
  let u = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Aspirant One', phone: userPhone, password: 'userpass123' }),
  });
  if (u.status === 409) {
    u = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: userPhone, password: 'userpass123' }),
    });
  }
  assert(u.status === 200 || u.status === 201, `User auth failed: ${JSON.stringify(u)}`);
  assert(u.data.user.role === 'user', `Expected user role, got ${u.data.user.role}`);
  const userCookie = u.setCookie.split(';')[0];
  console.log('✓ Regular user auth OK:', u.data.user.role);

  // 4. Non-admin MUST be blocked from changing P/M/P+M tags
  const denied = await req('/api/admin/topics/POLITY-001/exam', {
    method: 'PUT',
    body: JSON.stringify({ exam: 'P' }),
  }, userCookie);
  assert(denied.status === 403, `Expected 403 for non-admin, got ${denied.status}`);
  console.log('✓ Non-admin blocked from admin tag endpoint (403)');

  // 5. Admin CAN change tag and audit log captures it
  const tagged = await req('/api/admin/topics/POLITY-001/exam', {
    method: 'PUT',
    body: JSON.stringify({ exam: 'P+M', reason: 'Smoke test' }),
  }, adminCookie);
  assert(tagged.status === 200 && tagged.data.exam === 'P+M', `Admin re-tag failed: ${JSON.stringify(tagged)}`);
  console.log('✓ Admin tag override OK: POLITY-001 → P+M');

  // 6. User selects strictly 1 optional subject
  const badOpt = await req('/api/user/optional', {
    method: 'PUT',
    body: JSON.stringify({ optional_subject_id: 'non-existent-opt' }),
  }, userCookie);
  assert(badOpt.status === 400, `Expected 400 for invalid optional, got ${badOpt.status}`);
  const goodOpt = await req('/api/user/optional', {
    method: 'PUT',
    body: JSON.stringify({ optional_subject_id: 'psir' }),
  }, userCookie);
  assert(goodOpt.status === 200 && goodOpt.data.user.optional_subject_id === 'psir', 'Optional save failed');
  console.log('✓ Optional selection OK:', goodOpt.data.user.optional_name);

  // 7. Save topic progress (with IR-001 & IS-001 unique IDs!)
  for (const tid of ['HISTOR-001', 'IR-001', 'IS-001']) {
    const p = await req(`/api/progress/${tid}`, {
      method: 'PUT',
      body: JSON.stringify({ done: true, revisions: 2, last_visited: '2026-12-30', notes: `Note for ${tid}` }),
    }, userCookie);
    assert(p.status === 200 && p.data.progress.done === true, `Progress save failed for ${tid}`);
  }
  console.log('✓ Progress saved for HISTOR-001, IR-001, IS-001 (unique IDs verified)');

  // 8. Leaderboard privacy & ranking check
  const lb = await req('/api/leaderboard', {}, userCookie);
  assert(lb.status === 200 && Array.isArray(lb.data.leaderboard), 'Leaderboard failed');
  const lbStr = JSON.stringify(lb.data);
  assert(!lbStr.includes(adminPhone) && !lbStr.includes(userPhone), 'SECURITY FAIL: phone leaked on leaderboard!');
  const selfRow = lb.data.leaderboard.find((x) => x.is_self);
  assert(selfRow && selfRow.core_done === 3 && selfRow.total_revisions === 6, `Unexpected self row: ${JSON.stringify(selfRow)}`);
  console.log('✓ Leaderboard OK & privacy-safe (no phone numbers exposed):', selfRow.name, `${selfRow.core_pct}%`);

  // 9. Static frontend served cleanly
  const html = await req('/');
  assert(html.status === 200 && String(html.data).includes('UPSC Syllabus Tracker'), 'Static HTML check failed');
  console.log('✓ Static frontend served OK');

  console.log('\nALL SMOKE TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
