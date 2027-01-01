import syllabusMeta from './syllabus_meta.json';
import { handleBooksRequest } from './books.js';

const SESSION_COOKIE = 'upsc_session';
const SESSION_TTL_DAYS = 30;
const PBKDF2_ITERATIONS = 100000;
const VALID_EXAMS = new Set(['P', 'M', 'P+M']);

// Precompute topic sets for fast leaderboard & milestone calculations
const TOPIC_MAP = syllabusMeta.topics; // id -> [category ('c'|'m'|'o'), defaultExam, subjectOrOptionalId]
const OPTIONALS_MAP = syllabusMeta.optionals; // optional_id -> { name, count, group }

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}

function err(message, status = 400) {
  return json({ error: message }, status);
}

function normalizePhone(input) {
  if (typeof input !== 'string') return '';
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function isValidPhone(digits) {
  return /^\d{10}$/.test(digits);
}

function maskPhone(phone) {
  if (!phone || phone.length < 4) return '****';
  return `${'•'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}

function getAdminPhone(env) {
  return normalizePhone(env.ADMIN_PHONE || '7615834311');
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function makeCookieHeader(request, token, maxAgeSeconds) {
  const url = new URL(request.url);
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(str) {
  const data = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `${PBKDF2_ITERATIONS}:${toHex(salt)}:${toHex(derived)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 3) return false;
  const iterations = parseInt(parts[0], 10);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 500000) return false;
  const salt = fromHex(parts[1]);
  const expected = parts[2];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return timingSafeEqualHex(toHex(derived), expected);
}

async function createSession(env, userId) {
  const rawBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = toHex(rawBytes);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).bind(tokenHash, userId, now.toISOString(), exp.toISOString()).run();
  return token;
}

async function getSessionUser(request, env) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(`
    SELECT u.id, u.name, u.phone, u.role, u.optional_subject_id, u.created_at, u.completed_core_at, u.completed_all_at, u.last_active_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(tokenHash, nowIso).first();
  if (!row) return null;
  // Ensure admin phone always reflects admin role even if ADMIN_PHONE var was set after registration
  const adminPhone = getAdminPhone(env);
  if (row.phone === adminPhone && row.role !== 'admin') {
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(row.id).run();
    row.role = 'admin';
  }
  return row;
}

function publicSelf(u) {
  return {
    id: u.id,
    name: u.name,
    phone_masked: maskPhone(u.phone),
    role: u.role,
    optional_subject_id: u.optional_subject_id || null,
    optional_name: u.optional_subject_id && OPTIONALS_MAP[u.optional_subject_id] ? OPTIONALS_MAP[u.optional_subject_id].name : null,
    created_at: u.created_at,
    completed_core_at: u.completed_core_at || null,
    completed_all_at: u.completed_all_at || null,
  };
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function loadOverridesMap(env) {
  const { results } = await env.DB.prepare(
    'SELECT topic_id, exam, updated_by_name, reason, updated_at FROM topic_tag_overrides'
  ).all();
  const map = {};
  for (const r of results || []) {
    map[r.topic_id] = {
      exam: r.exam,
      updated_by_name: r.updated_by_name,
      reason: r.reason,
      updated_at: r.updated_at,
    };
  }
  return map;
}

function getEffectiveTotals(overridesMap) {
  const coreByTag = { P: 0, M: 0, 'P+M': 0 };
  let coreTotal = 0;
  let mainsExtraTotal = 0;
  for (const [id, info] of Object.entries(TOPIC_MAP)) {
    const cat = info[0];
    if (cat === 'c') {
      coreTotal++;
      const tag = overridesMap[id]?.exam || info[1];
      coreByTag[tag] = (coreByTag[tag] || 0) + 1;
    } else if (cat === 'm') {
      mainsExtraTotal++;
    }
  }
  return { coreTotal, mainsExtraTotal, coreByTag };
}

async function refreshMilestones(env, userId, optionalId) {
  const { results } = await env.DB.prepare(
    'SELECT topic_id FROM user_progress WHERE user_id = ? AND done = 1'
  ).bind(userId).all();
  let coreDone = 0;
  let mainsExtraDone = 0;
  let optDone = 0;
  for (const r of results || []) {
    const info = TOPIC_MAP[r.topic_id];
    if (!info) continue;
    if (info[0] === 'c') coreDone++;
    else if (info[0] === 'm') mainsExtraDone++;
    else if (info[0] === 'o' && optionalId && info[2] === optionalId) optDone++;
  }
  const coreTarget = syllabusMeta.core_count;
  const mainsTarget = syllabusMeta.mains_extra_count;
  const optTarget = optionalId && OPTIONALS_MAP[optionalId] ? OPTIONALS_MAP[optionalId].count : 0;

  const userRow = await env.DB.prepare(
    'SELECT completed_core_at, completed_all_at FROM users WHERE id = ?'
  ).bind(userId).first();

  const nowIso = new Date().toISOString();
  let newCoreAt = userRow?.completed_core_at || null;
  let newAllAt = userRow?.completed_all_at || null;

  if (coreDone >= coreTarget && !newCoreAt) newCoreAt = nowIso;
  else if (coreDone < coreTarget && newCoreAt) newCoreAt = null;

  const allDone = coreDone >= coreTarget && mainsExtraDone >= mainsTarget && (!optTarget || optDone >= optTarget);
  if (allDone && !newAllAt) newAllAt = nowIso;
  else if (!allDone && newAllAt) newAllAt = null;

  await env.DB.prepare(
    'UPDATE users SET completed_core_at = ?, completed_all_at = ?, last_active_at = ? WHERE id = ?'
  ).bind(newCoreAt, newAllAt, nowIso, userId).run();

  return { completed_core_at: newCoreAt, completed_all_at: newAllAt };
}

function sanitizeDate(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeNotes(val) {
  if (typeof val !== 'string') return '';
  return val.slice(0, 1000);
}

function csvCell(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      // Health check
      if (path === '/api/health' && method === 'GET') {
        let dbOk = false;
        try {
          await env.DB.prepare('SELECT 1').first();
          dbOk = true;
        } catch {
          dbOk = false;
        }
        return json({
          ok: true,
          db: dbOk,
          topics: Object.keys(TOPIC_MAP).length,
          core_topics: syllabusMeta.core_count,
          optionals: Object.keys(OPTIONALS_MAP).length,
        });
      }

      // Auth: Register
      if (path === '/api/auth/register' && method === 'POST') {
        const body = await readJson(request);
        if (!body) return err('Invalid JSON body.');
        const name = String(body.name || '').trim().slice(0, 60);
        const phone = normalizePhone(body.phone || '');
        const password = String(body.password || '');

        if (name.length < 2) return err('Please enter your full name (at least 2 characters).');
        if (!isValidPhone(phone)) return err('Please enter a valid 10-digit mobile number.');
        if (password.length < 6) return err('Password must be at least 6 characters.');

        const existing = await env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first();
        if (existing) return err('An account with this phone number already exists. Please sign in.', 409);

        const id = crypto.randomUUID();
        const passwordHash = await hashPassword(password);
        const role = phone === getAdminPhone(env) ? 'admin' : 'user';
        const nowIso = new Date().toISOString();

        await env.DB.prepare(
          'INSERT INTO users (id, name, phone, password_hash, role, created_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(id, name, phone, passwordHash, role, nowIso, nowIso).run();

        const token = await createSession(env, id);
        const user = { id, name, phone, role, optional_subject_id: null, created_at: nowIso };
        return json(
          { user: publicSelf(user) },
          201,
          { 'set-cookie': makeCookieHeader(request, token, SESSION_TTL_DAYS * 86400) }
        );
      }

      // Auth: Login
      if (path === '/api/auth/login' && method === 'POST') {
        const body = await readJson(request);
        if (!body) return err('Invalid JSON body.');
        const phone = normalizePhone(body.phone || '');
        const password = String(body.password || '');
        if (!isValidPhone(phone) || !password) return err('Enter a valid 10-digit phone number and password.');

        const user = await env.DB.prepare(
          'SELECT id, name, phone, password_hash, role, optional_subject_id, created_at, completed_core_at, completed_all_at FROM users WHERE phone = ?'
        ).bind(phone).first();
        if (!user) return err('Invalid phone number or password.', 401);

        const ok = await verifyPassword(password, user.password_hash);
        if (!ok) return err('Invalid phone number or password.', 401);

        const adminPhone = getAdminPhone(env);
        if (user.phone === adminPhone && user.role !== 'admin') {
          await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(user.id).run();
          user.role = 'admin';
        }
        await env.DB.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').bind(new Date().toISOString(), user.id).run();

        const token = await createSession(env, user.id);
        return json(
          { user: publicSelf(user) },
          200,
          { 'set-cookie': makeCookieHeader(request, token, SESSION_TTL_DAYS * 86400) }
        );
      }

      // Auth: Logout
      if (path === '/api/auth/logout' && method === 'POST') {
        const cookies = parseCookies(request.headers.get('cookie'));
        const token = cookies[SESSION_COOKIE];
        if (token) {
          const tokenHash = await sha256Hex(token);
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
        }
        return json({ ok: true }, 200, { 'set-cookie': makeCookieHeader(request, '', 0) });
      }

      // Public-safe tag overrides (needed so syllabus shows admin-verified tags even before auth)
      if (path === '/api/overrides' && method === 'GET') {
        const overrides = await loadOverridesMap(env);
        return json({ overrides });
      }

      // Auth: Current user
      if (path === '/api/auth/me' && method === 'GET') {
        const user = await getSessionUser(request, env);
        if (!user) return json({ user: null });
        return json({ user: publicSelf(user) });
      }

      // Require authenticated user for remaining endpoints
      const user = await getSessionUser(request, env);
      if (!user) return err('Please sign in to continue.', 401);

      // Books & Resources + Spaced Revisions module routes
      const booksRes = await handleBooksRequest({ path, method, request, env, user, topicMap: TOPIC_MAP, json, err, readJson });
      if (booksRes) return booksRes;

      // Single round-trip bootstrap for logged-in user
      if (path === '/api/bootstrap' && method === 'GET') {
        const [overrides, progressRows, auditCountRow] = await Promise.all([
          loadOverridesMap(env),
          env.DB.prepare(
            'SELECT topic_id, done, revisions, last_visited, notes, updated_at FROM user_progress WHERE user_id = ?'
          ).bind(user.id).all(),
          env.DB.prepare('SELECT COUNT(*) AS cnt FROM tag_audit_log').first(),
        ]);
        const progress = {};
        for (const r of progressRows.results || []) {
          progress[r.topic_id] = {
            done: Boolean(r.done),
            revisions: r.revisions || 0,
            last_visited: r.last_visited || '',
            notes: r.notes || '',
            updated_at: r.updated_at || '',
          };
        }
        return json({
          user: publicSelf(user),
          overrides,
          progress,
          audit_count: auditCountRow?.cnt || 0,
        });
      }

      // Update user's single optional subject (strictly 1!)
      if (path === '/api/user/optional' && method === 'PUT') {
        const body = await readJson(request);
        if (!body) return err('Invalid JSON body.');
        const optId = body.optional_subject_id ? String(body.optional_subject_id).trim() : null;
        if (optId !== null && !OPTIONALS_MAP[optId]) {
          return err('Invalid optional subject selected.');
        }
        await env.DB.prepare('UPDATE users SET optional_subject_id = ? WHERE id = ?')
          .bind(optId, user.id).run();
        const milestones = await refreshMilestones(env, user.id, optId);
        const updated = {
          ...user,
          optional_subject_id: optId,
          completed_core_at: milestones.completed_core_at,
          completed_all_at: milestones.completed_all_at,
        };
        return json({ user: publicSelf(updated) });
      }

      // Upsert single topic progress
      const progMatch = path.match(/^\/api\/progress\/([^/]+)$/);
      if (progMatch && method === 'PUT') {
        const topicId = decodeURIComponent(progMatch[1]);
        if (!TOPIC_MAP[topicId]) return err('Unknown topic ID.', 404);
        const body = await readJson(request);
        if (!body) return err('Invalid JSON body.');

        const done = body.done ? 1 : 0;
        const revisionsRaw = parseInt(body.revisions, 10);
        const revisions = Number.isFinite(revisionsRaw) ? Math.max(0, Math.min(999, revisionsRaw)) : 0;
        const lastVisited = sanitizeDate(body.last_visited);
        const notes = sanitizeNotes(body.notes);
        const nowIso = new Date().toISOString();

        await env.DB.prepare(`
          INSERT INTO user_progress (user_id, topic_id, done, revisions, last_visited, notes, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, topic_id) DO UPDATE SET
            done = excluded.done,
            revisions = excluded.revisions,
            last_visited = excluded.last_visited,
            notes = excluded.notes,
            updated_at = excluded.updated_at
        `).bind(user.id, topicId, done, revisions, lastVisited, notes, nowIso).run();

        const milestones = await refreshMilestones(env, user.id, user.optional_subject_id);
        return json({
          topic_id: topicId,
          progress: { done: Boolean(done), revisions, last_visited: lastVisited, notes, updated_at: nowIso },
          milestones,
        });
      }

      // Bulk progress update (e.g., mark section done / reset)
      if (path === '/api/progress/bulk' && method === 'POST') {
        const body = await readJson(request);
        if (!body || !Array.isArray(body.topic_ids)) return err('topic_ids array required.');
        const ids = body.topic_ids.filter((id) => typeof id === 'string' && TOPIC_MAP[id]).slice(0, 600);
        if (ids.length === 0) return err('No valid topic IDs provided.');
        const done = body.done ? 1 : 0;
        const today = new Date().toISOString().slice(0, 10);
        const nowIso = new Date().toISOString();
        const stmts = ids.map((tid) =>
          env.DB.prepare(`
            INSERT INTO user_progress (user_id, topic_id, done, revisions, last_visited, notes, updated_at)
            VALUES (?, ?, ?, CASE WHEN ? = 1 THEN 1 ELSE 0 END, CASE WHEN ? = 1 THEN ? ELSE '' END, '', ?)
            ON CONFLICT(user_id, topic_id) DO UPDATE SET
              done = excluded.done,
              revisions = CASE
                WHEN excluded.done = 1 AND user_progress.revisions = 0 THEN 1
                ELSE user_progress.revisions
              END,
              last_visited = CASE
                WHEN excluded.done = 1 THEN ?
                ELSE user_progress.last_visited
              END,
              updated_at = excluded.updated_at
          `).bind(user.id, tid, done, done, done, today, nowIso, today)
        );
        // Execute in chunks of 80 for D1 batch limits
        for (let i = 0; i < stmts.length; i += 80) {
          await env.DB.batch(stmts.slice(i, i + 80));
        }
        const milestones = await refreshMilestones(env, user.id, user.optional_subject_id);
        return json({ updated: ids.length, milestones });
      }

      // Leaderboard (strictly privacy-safe: NEVER returns phone numbers or password hashes!)
      if (path === '/api/leaderboard' && method === 'GET') {
        const [overrides, usersRes, progressRes] = await Promise.all([
          loadOverridesMap(env),
          env.DB.prepare(
            'SELECT id, name, role, optional_subject_id, created_at, completed_core_at, completed_all_at, last_active_at FROM users ORDER BY created_at ASC'
          ).all(),
          env.DB.prepare(
            'SELECT user_id, topic_id, done, revisions, last_visited FROM user_progress WHERE done = 1 OR revisions > 0'
          ).all(),
        ]);

        // Pull book-covered topics safely (zero double-counting with manual progress or other books)
        let bookCoverageRows = [];
        try {
          const br = await env.DB.prepare(`
            SELECT m.user_id, m.syllabus_topic_id AS topic_id, m.coverage_kind,
                   p.first_read, p.rev_1, p.rev_2, p.rev_3, p.last_studied_date
            FROM book_syllabus_mappings m
            JOIN book_items i ON i.id = m.book_item_id AND i.status = 'active'
            JOIN books b ON b.id = i.book_id AND b.status = 'active'
            LEFT JOIN book_item_progress p ON p.user_id = m.user_id AND p.book_item_id = m.book_item_id
            WHERE m.match_status != 'rejected'
          `).all();
          bookCoverageRows = br.results || [];
        } catch {
          bookCoverageRows = [];
        }

        const totals = getEffectiveTotals(overrides);
        const byUser = new Map();
        for (const u of usersRes.results || []) {
          byUser.set(u.id, {
            id: u.id,
            name: u.name,
            is_self: u.id === user.id,
            optional_subject_id: u.optional_subject_id || null,
            optional_name: u.optional_subject_id && OPTIONALS_MAP[u.optional_subject_id] ? OPTIONALS_MAP[u.optional_subject_id].name : null,
            optional_total: u.optional_subject_id && OPTIONALS_MAP[u.optional_subject_id] ? OPTIONALS_MAP[u.optional_subject_id].count : 0,
            created_at: u.created_at,
            completed_core_at: u.completed_core_at,
            completed_all_at: u.completed_all_at,
            last_active_at: u.last_active_at,
            done_topics: new Set(),
            partial_map: new Map(), // topic_id -> { total, done }
            core_done: 0,
            mains_extra_done: 0,
            opt_done: 0,
            p_done: 0,
            m_done: 0,
            pm_done: 0,
            total_revisions: 0,
            last_study_date: '',
          });
        }

        for (const r of progressRes.results || []) {
          const entry = byUser.get(r.user_id);
          if (!entry) continue;
          const info = TOPIC_MAP[r.topic_id];
          if (!info) continue;
          const cat = info[0];
          const isValidOpt = cat !== 'o' || (entry.optional_subject_id && info[2] === entry.optional_subject_id);
          if (!isValidOpt) continue;
          entry.total_revisions += r.revisions || 0;
          if (r.last_visited && r.last_visited > entry.last_study_date) entry.last_study_date = r.last_visited;
          if (r.done) entry.done_topics.add(r.topic_id);
        }

        for (const br of bookCoverageRows) {
          const entry = byUser.get(br.user_id);
          if (!entry || !TOPIC_MAP[br.topic_id]) continue;
          const active = Boolean(br.first_read || br.rev_1 || br.rev_2 || br.rev_3);
          if (br.last_studied_date && br.last_studied_date > entry.last_study_date) entry.last_study_date = br.last_studied_date;
          if (active) {
            if (br.coverage_kind === 'full') entry.done_topics.add(br.topic_id);
          }
          if (br.coverage_kind === 'partial') {
            const pm = entry.partial_map.get(br.topic_id) || { total: 0, done: 0 };
            pm.total++;
            if (active) pm.done++;
            entry.partial_map.set(br.topic_id, pm);
          }
        }

        for (const entry of byUser.values()) {
          for (const [tid, pm] of entry.partial_map.entries()) {
            if (pm.total >= 2 && pm.done >= pm.total) entry.done_topics.add(tid);
          }
          for (const tid of entry.done_topics) {
            const info = TOPIC_MAP[tid];
            if (!info) continue;
            const cat = info[0];
            if (cat === 'c') {
              entry.core_done++;
              const tag = overrides[tid]?.exam || info[1];
              if (tag === 'P') entry.p_done++;
              else if (tag === 'M') entry.m_done++;
              else entry.pm_done++;
            } else if (cat === 'm') {
              entry.mains_extra_done++;
            } else if (cat === 'o' && entry.optional_subject_id && info[2] === entry.optional_subject_id) {
              entry.opt_done++;
            }
          }
        }

        const nowMs = Date.now();
        const rows = [...byUser.values()].map((e) => {
          const corePct = totals.coreTotal ? Math.round((e.core_done / totals.coreTotal) * 1000) / 10 : 0;
          const overallTotal = totals.coreTotal + totals.mainsExtraTotal + e.optional_total;
          const overallDone = e.core_done + e.mains_extra_done + e.opt_done;
          const overallPct = overallTotal ? Math.round((overallDone / overallTotal) * 1000) / 10 : 0;
          const prelimsTotal = totals.coreByTag.P + totals.coreByTag['P+M'];
          const mainsTotal = totals.coreByTag.M + totals.coreByTag['P+M'];
          const prelimsPct = prelimsTotal ? Math.round(((e.p_done + e.pm_done) / prelimsTotal) * 1000) / 10 : 0;
          const mainsPct = mainsTotal ? Math.round(((e.m_done + e.pm_done) / mainsTotal) * 1000) / 10 : 0;
          const pOnlyPct = totals.coreByTag.P ? Math.round((e.p_done / totals.coreByTag.P) * 1000) / 10 : 0;
          const mOnlyPct = totals.coreByTag.M ? Math.round((e.m_done / totals.coreByTag.M) * 1000) / 10 : 0;
          const pmOnlyPct = totals.coreByTag['P+M'] ? Math.round((e.pm_done / totals.coreByTag['P+M']) * 1000) / 10 : 0;
          const optPct = e.optional_total ? Math.round((e.opt_done / e.optional_total) * 1000) / 10 : null;

          const startMs = Date.parse(e.created_at) || nowMs;
          const daysElapsed = Math.max(1 / 24, (nowMs - startMs) / 86400000);
          const completionHours = e.completed_core_at
            ? Math.max(0.01, (Date.parse(e.completed_core_at) - startMs) / 3600000)
            : null;
          const pacePerDay = Math.round((e.core_done / Math.max(1, Math.ceil(daysElapsed))) * 10) / 10;

          return {
            id: e.id,
            name: e.name,
            is_self: e.is_self,
            optional_name: e.optional_name,
            core_done: e.core_done,
            core_total: totals.coreTotal,
            core_pct: corePct,
            overall_done: overallDone,
            overall_total: overallTotal,
            overall_pct: overallPct,
            prelims_pct: prelimsPct,
            mains_pct: mainsPct,
            p_pct: pOnlyPct,
            m_pct: mOnlyPct,
            pm_pct: pmOnlyPct,
            opt_done: e.opt_done,
            opt_total: e.optional_total,
            opt_pct: optPct,
            total_revisions: e.total_revisions,
            completion_hours: completionHours,
            pace_per_day: pacePerDay,
            days_active: Math.max(1, Math.ceil(daysElapsed)),
            last_study_date: e.last_study_date || null,
            completed_core_at: e.completed_core_at || null,
          };
        });

        // Default ranking: Overall %, then quickest completion, then core done, then revisions
        rows.sort((a, b) => {
          if (b.core_pct !== a.core_pct) return b.core_pct - a.core_pct;
          if (a.completion_hours !== null && b.completion_hours !== null) return a.completion_hours - b.completion_hours;
          if (a.completion_hours !== null) return -1;
          if (b.completion_hours !== null) return 1;
          if (b.overall_pct !== a.overall_pct) return b.overall_pct - a.overall_pct;
          return b.total_revisions - a.total_revisions;
        });

        const fastestFinisher = rows
          .filter((r) => r.completion_hours !== null)
          .sort((a, b) => a.completion_hours - b.completion_hours)[0] || null;

        return json({
          totals,
          fastest_finisher: fastestFinisher ? { name: fastestFinisher.name, completion_hours: fastestFinisher.completion_hours } : null,
          leaderboard: rows,
        });
      }

      // Export user's own progress (JSON or CSV)
      if (path === '/api/export' && method === 'GET') {
        const format = (url.searchParams.get('format') || 'json').toLowerCase();
        const { results } = await env.DB.prepare(
          'SELECT topic_id, done, revisions, last_visited, notes, updated_at FROM user_progress WHERE user_id = ? ORDER BY topic_id ASC'
        ).bind(user.id).all();
        const dateTag = new Date().toISOString().slice(0, 10);
        if (format === 'csv') {
          const header = 'topic_id,done,revisions,last_visited,notes,updated_at';
          const lines = (results || []).map((r) =>
            [r.topic_id, r.done ? '1' : '0', r.revisions, r.last_visited, r.notes, r.updated_at].map(csvCell).join(',')
          );
          return new Response([header, ...lines].join('\n'), {
            headers: {
              'content-type': 'text/csv; charset=utf-8',
              'content-disposition': `attachment; filename="upsc-progress-${dateTag}.csv"`,
            },
          });
        }
        return new Response(
          JSON.stringify({ exported_at: new Date().toISOString(), user: publicSelf(user), progress: results || [] }, null, 2),
          {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'content-disposition': `attachment; filename="upsc-progress-${dateTag}.json"`,
            },
          }
        );
      }

      // ===== ADMIN-ONLY ENDPOINTS =====
      if (path.startsWith('/api/admin/')) {
        if (user.role !== 'admin') return err('Admin privileges required.', 403);

        // Update single topic's P / M / P+M tag
        const adminTopicMatch = path.match(/^\/api\/admin\/topics\/([^/]+)\/exam$/);
        if (adminTopicMatch && method === 'PUT') {
          const topicId = decodeURIComponent(adminTopicMatch[1]);
          const info = TOPIC_MAP[topicId];
          if (!info) return err('Unknown topic ID.', 404);
          const body = await readJson(request);
          if (!body || !VALID_EXAMS.has(body.exam)) return err("Tag must be one of 'P', 'M', or 'P+M'.");
          const newExam = body.exam;
          const reason = String(body.reason || '').trim().slice(0, 240);
          const nowIso = new Date().toISOString();

          const currentOverride = await env.DB.prepare(
            'SELECT exam FROM topic_tag_overrides WHERE topic_id = ?'
          ).bind(topicId).first();
          const oldExam = currentOverride?.exam || info[1];

          await env.DB.prepare(`
            INSERT INTO topic_tag_overrides (topic_id, exam, updated_by, updated_by_name, reason, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(topic_id) DO UPDATE SET
              exam = excluded.exam,
              updated_by = excluded.updated_by,
              updated_by_name = excluded.updated_by_name,
              reason = excluded.reason,
              updated_at = excluded.updated_at
          `).bind(topicId, newExam, user.id, user.name, reason, nowIso).run();

          if (oldExam !== newExam) {
            await env.DB.prepare(`
              INSERT INTO tag_audit_log (topic_id, old_exam, new_exam, changed_by, changed_by_name, reason, changed_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `).bind(topicId, oldExam, newExam, user.id, user.name, reason, nowIso).run();
          }

          return json({
            topic_id: topicId,
            old_exam: oldExam,
            exam: newExam,
            updated_at: nowIso,
            updated_by_name: user.name,
            reason,
          });
        }

        // Bulk update tags
        if (path === '/api/admin/topics/bulk-exam' && method === 'POST') {
          const body = await readJson(request);
          if (!body || !Array.isArray(body.topic_ids) || !VALID_EXAMS.has(body.exam)) {
            return err("Provide topic_ids array and exam ('P', 'M', or 'P+M').");
          }
          const newExam = body.exam;
          const reason = String(body.reason || 'Bulk admin update').trim().slice(0, 240);
          const ids = [...new Set(body.topic_ids.filter((id) => typeof id === 'string' && TOPIC_MAP[id]))].slice(0, 500);
          if (!ids.length) return err('No valid topic IDs.');

          const existing = await loadOverridesMap(env);
          const nowIso = new Date().toISOString();
          const stmts = [];
          for (const tid of ids) {
            const oldExam = existing[tid]?.exam || TOPIC_MAP[tid][1];
            stmts.push(
              env.DB.prepare(`
                INSERT INTO topic_tag_overrides (topic_id, exam, updated_by, updated_by_name, reason, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(topic_id) DO UPDATE SET
                  exam = excluded.exam, updated_by = excluded.updated_by,
                  updated_by_name = excluded.updated_by_name, reason = excluded.reason,
                  updated_at = excluded.updated_at
              `).bind(tid, newExam, user.id, user.name, reason, nowIso)
            );
            if (oldExam !== newExam) {
              stmts.push(
                env.DB.prepare(`
                  INSERT INTO tag_audit_log (topic_id, old_exam, new_exam, changed_by, changed_by_name, reason, changed_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                `).bind(tid, oldExam, newExam, user.id, user.name, reason, nowIso)
              );
            }
          }
          for (let i = 0; i < stmts.length; i += 80) {
            await env.DB.batch(stmts.slice(i, i + 80));
          }
          return json({ updated: ids.length, exam: newExam });
        }

        // Admin audit log & overrides overview
        if (path === '/api/admin/overrides' && method === 'GET') {
          const [overrides, auditRes] = await Promise.all([
            loadOverridesMap(env),
            env.DB.prepare(
              'SELECT id, topic_id, old_exam, new_exam, changed_by_name, reason, changed_at FROM tag_audit_log ORDER BY id DESC LIMIT 100'
            ).all(),
          ]);
          return json({ overrides, audit_log: auditRes.results || [] });
        }

        // Admin stats overview
        if (path === '/api/admin/stats' && method === 'GET') {
          const [userCount, overrideCount, optRes, recentUsers] = await Promise.all([
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM users').first(),
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM topic_tag_overrides').first(),
            env.DB.prepare(
              "SELECT optional_subject_id, COUNT(*) AS cnt FROM users WHERE optional_subject_id IS NOT NULL GROUP BY optional_subject_id ORDER BY cnt DESC"
            ).all(),
            env.DB.prepare(
              'SELECT name, phone, role, optional_subject_id, created_at, last_active_at FROM users ORDER BY created_at DESC LIMIT 20'
            ).all(),
          ]);
          return json({
            total_users: userCount?.cnt || 0,
            total_overrides: overrideCount?.cnt || 0,
            optionals_breakdown: (optRes.results || []).map((r) => ({
              id: r.optional_subject_id,
              name: OPTIONALS_MAP[r.optional_subject_id]?.name || r.optional_subject_id,
              count: r.cnt,
            })),
            users: (recentUsers.results || []).map((u) => ({
              name: u.name,
              phone_masked: maskPhone(u.phone),
              role: u.role,
              optional_name: u.optional_subject_id ? (OPTIONALS_MAP[u.optional_subject_id]?.name || u.optional_subject_id) : null,
              created_at: u.created_at,
              last_active_at: u.last_active_at,
            })),
          });
        }
      }

      return err('API endpoint not found.', 404);
    } catch (e) {
      console.error('Worker error:', e);
      return err('Internal server error. Verify D1 database is initialized.', 500);
    }
  },
};
