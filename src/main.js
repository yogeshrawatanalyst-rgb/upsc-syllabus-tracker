import './styles/main.css';
import coreData from './data/core_syllabus.json';
import mainsExtraData from './data/mains_extra.json';
import optionalsData from './data/optionals.json';
import auditReport from './data/tag_audit_report.json';
import { api } from './lib/api.js';
import { icons } from './lib/icons.js';
import {
  esc,
  todayISO,
  daysSince,
  pct,
  formatDuration,
  formatShortDate,
  tagClass,
  tagAdminClass,
  toast,
} from './lib/utils.js';
import {
  buildCoverageIndex,
  buildRevisionQueue,
  computeBookSummary,
  stageBadgeClass,
} from './lib/coverage.js';
import {
  renderBooksLibrary,
  renderBookWorkspace,
  renderRevisionsView,
} from './books_ui.js';
import {
  renderBooksModal,
  handleSpreadsheetFileSelected,
  submitBookImport,
} from './books_modals.js';

// Pre-indexed static syllabus lookups
const CORE_ITEMS = coreData.items;
const MAINS_EXTRA_ITEMS = mainsExtraData.items;
const OPTIONAL_SUBJECTS = optionalsData.subjects;
const OPTIONAL_ITEMS_BY_ID = new Map();
for (const it of optionalsData.items) {
  if (!OPTIONAL_ITEMS_BY_ID.has(it.optional_id)) OPTIONAL_ITEMS_BY_ID.set(it.optional_id, []);
  OPTIONAL_ITEMS_BY_ID.get(it.optional_id).push(it);
}
const ALL_TOPIC_BY_ID = new Map();
for (const it of [...CORE_ITEMS, ...MAINS_EXTRA_ITEMS, ...optionalsData.items]) {
  ALL_TOPIC_BY_ID.set(it.id, it);
}
const OPTIONAL_BY_ID = new Map(OPTIONAL_SUBJECTS.map((o) => [o.id, o]));
const CORE_SUBJECT_ORDER = coreData.subjects.map((s) => s.subject);
const MAINS_EXTRA_ORDER = [...new Set(MAINS_EXTRA_ITEMS.map((i) => i.subject))];

// App State
const state = {
  loading: true,
  user: null,
  overrides: {}, // topicId -> { exam, updated_by_name, reason, updated_at }
  progress: {}, // topicId -> { done, revisions, last_visited, notes, updated_at }
  auditCount: 0,

  view: 'tracker', // 'tracker' | 'leaderboard' | 'optional' | 'admin'
  viewAsUser: false, // Admin-only UI preview toggle
  authMode: 'login', // 'login' | 'register'
  authError: '',
  authBusy: false,
  authNameDraft: '',
  authPhoneDraft: '',

  // Tracker filters
  scope: 'core', // 'all' | 'core' | 'mains_extra' | 'optional'
  selectedSubject: 'ALL',
  examFilter: 'ALL', // 'ALL' | 'P' | 'M' | 'P+M'
  statusFilter: 'ALL', // 'ALL' | 'PENDING' | 'DONE' | 'DUE'
  search: '',
  revThresholdDays: parseInt(localStorage.getItem('upsc-rev-days') || '14', 10) || 14,
  renderLimit: 180,
  collapsedSections: new Set(),
  collapsedGroups: new Set(),
  openNoteIds: new Set(),
  mobileSubjectsOpen: false,

  // Leaderboard
  lbData: null,
  lbLoading: false,
  lbSort: 'core_pct', // 'core_pct' | 'overall_pct' | 'prelims_pct' | 'mains_pct' | 'speed' | 'revisions'

  // Optional selector
  optSearch: '',
  optGroup: 'ALL',
  optPreviewId: null,

  // Admin
  adminTab: 'editor', // 'editor' | 'audit' | 'changelog' | 'users'
  adminSearch: '',
  adminExamFilter: 'ALL',
  adminScope: 'core',
  adminSelectedIds: new Set(),
  adminLimit: 80,
  adminStats: null,
  adminChangelog: null,
  adminLoading: false,

  // Books & Resources module
  booksData: null,
  booksLoading: false,
  booksError: '',
  activeBookId: null,
  bookSubTab: 'chapters',
  bookShowArchived: false,
  expandedBookItemIds: new Set(),
  mappingFilter: 'all',
  mappingSearch: '',
  bookModal: null,
  importPreview: null,
};

let _coverageCache = null;
function getCoverage() {
  if (!_coverageCache) {
    _coverageCache = buildCoverageIndex({ booksData: state.booksData, manualProgress: state.progress });
  }
  return _coverageCache;
}
function invalidateCoverage() {
  _coverageCache = null;
}

const ALL_TOPICS_LIST = [...CORE_ITEMS, ...MAINS_EXTRA_ITEMS, ...optionalsData.items];

function isRealAdmin() {
  return state.user?.role === 'admin';
}

function isEffectiveAdmin() {
  return isRealAdmin() && !state.viewAsUser;
}

function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('upsc-theme', next);
  const btn = document.getElementById('theme-toggle-btn');
  if (btn) btn.innerHTML = next === 'dark' ? icons.sun : icons.moon;
}

function getExamTag(topic) {
  return state.overrides[topic.id]?.exam || topic.exam;
}

function getProg(topicId) {
  return state.progress[topicId] || { done: false, revisions: 0, last_visited: '', notes: '' };
}

function isNeedsRevision(topicId) {
  const p = getProg(topicId);
  if (!p.done) return false;
  if (!p.last_visited) return true;
  const age = daysSince(p.last_visited);
  return age !== null && age >= state.revThresholdDays;
}

function getUserOptionalItems() {
  if (!state.user?.optional_subject_id) return [];
  return OPTIONAL_ITEMS_BY_ID.get(state.user.optional_subject_id) || [];
}

function getActiveScopeTopics() {
  const optItems = getUserOptionalItems();
  if (state.scope === 'core') return CORE_ITEMS;
  if (state.scope === 'mains_extra') return MAINS_EXTRA_ITEMS;
  if (state.scope === 'optional') return optItems;
  return [...CORE_ITEMS, ...MAINS_EXTRA_ITEMS, ...optItems];
}

function computeStats() {
  const optItems = getUserOptionalItems();
  const allActive = [...CORE_ITEMS, ...MAINS_EXTRA_ITEMS, ...optItems];

  const cov = getCoverage();
  const countSet = (items) => {
    let done = 0;
    let partial = 0;
    let firstRead = 0;
    let revised = 0;
    let pyq = 0;
    let mastered = 0;
    let unmapped = 0;
    let multiSource = 0;
    let revSum = 0;
    let due = 0;
    const byTag = { P: { total: 0, done: 0 }, M: { total: 0, done: 0 }, 'P+M': { total: 0, done: 0 } };
    for (const t of items) {
      const tag = getExamTag(t);
      const p = getProg(t.id);
      const c = cov.get(t.id);
      byTag[tag].total++;
      if (!c.is_mapped) unmapped++;
      if (c.multi_source) multiSource++;
      if (c.is_partial) partial++;
      if (c.is_completed) {
        done++;
        byTag[tag].done++;
        if (isNeedsRevision(t.id)) due++;
      }
      if (c.first_read) firstRead++;
      if (c.revised) revised++;
      if (c.pyq_done) pyq++;
      if (c.mastered) mastered++;
      revSum += p.revisions || 0;
    }
    return { total: items.length, done, partial, firstRead, revised, pyq, mastered, unmapped, multiSource, revSum, due, byTag };
  };

  const overall = countSet(allActive);
  const core = countSet(CORE_ITEMS);
  const mainsExtra = countSet(MAINS_EXTRA_ITEMS);
  const opt = countSet(optItems);

  const prelimsTotal = core.byTag.P.total + core.byTag['P+M'].total;
  const prelimsDone = core.byTag.P.done + core.byTag['P+M'].done;
  const mainsTotal = core.byTag.M.total + core.byTag['P+M'].total + mainsExtra.total + opt.total;
  const mainsDone = core.byTag.M.done + core.byTag['P+M'].done + mainsExtra.done + opt.done;

  return { overall, core, mainsExtra, opt, prelimsTotal, prelimsDone, mainsTotal, mainsDone };
}

function getFilteredTrackerItems() {
  const base = getActiveScopeTopics();
  const q = state.search.trim().toLowerCase();
  const cov = getCoverage();
  return base.filter((t) => {
    if (state.selectedSubject !== 'ALL' && t.subject !== state.selectedSubject) return false;
    const tag = getExamTag(t);
    if (state.examFilter !== 'ALL' && tag !== state.examFilter) return false;
    const p = getProg(t.id);
    const c = cov.get(t.id);
    if (state.statusFilter === 'DONE' && !c.is_completed) return false;
    if (state.statusFilter === 'PENDING' && c.is_completed) return false;
    if (state.statusFilter === 'PARTIAL' && !c.is_partial) return false;
    if (state.statusFilter === 'UNMAPPED' && c.is_mapped) return false;
    if (state.statusFilter === 'MULTI' && !c.multi_source) return false;
    if (state.statusFilter === 'DUE' && !isNeedsRevision(t.id)) return false;
    if (q) {
      const hay = `${t.subject} ${t.section} ${t.main_topic} ${t.sub_topic || ''} ${t.topic} ${p.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// Clean human-readable edition label (no institute line)
const EDITION_LABEL = (coreData.source || 'IAS 2026-27 Edition').trim();

// =========================================================================
// Rendering
// =========================================================================
function render() {
  invalidateCoverage();
  const app = document.getElementById('app');
  if (state.loading) {
    app.innerHTML = `<div class="loading-screen"><div class="spinner"></div><span>Loading UPSC Syllabus Tracker…</span></div>`;
    return;
  }
  if (!state.user) {
    app.innerHTML = renderAuth();
    return;
  }

  let bodyHtml = '';
  if (state.view === 'tracker') bodyHtml = renderTracker();
  else if (state.view === 'books') bodyHtml = renderBooksLibrary(state);
  else if (state.view === 'book') bodyHtml = renderBookWorkspace(state, ALL_TOPIC_BY_ID, getCoverage());
  else if (state.view === 'revisions') bodyHtml = renderRevisionsView(state, ALL_TOPIC_BY_ID);
  else if (state.view === 'leaderboard') bodyHtml = renderLeaderboard();
  else if (state.view === 'optional') bodyHtml = renderOptionalSelector();
  else if (state.view === 'admin' && isEffectiveAdmin()) bodyHtml = renderAdmin();
  else bodyHtml = renderTracker();

  app.innerHTML = `
    <div class="app-shell">
      ${isRealAdmin() && state.viewAsUser ? `
        <div class="preview-banner">
          <span>Viewing app as a normal user (read-only tags, Admin tab hidden).</span>
          <button data-action="toggle-view-as-user" type="button">Switch to Admin</button>
        </div>
      ` : ''}
      ${renderTopbar()}
      <main class="main-container">${bodyHtml}</main>
    </div>
  `;
  renderModal();
}

function renderTopbar() {
  const showAdmin = isEffectiveAdmin();
  const realAdmin = isRealAdmin();
  const themeIcon = getTheme() === 'dark' ? icons.sun : icons.moon;
  const revDueCount = state.booksData
    ? buildRevisionQueue({ booksData: state.booksData, topicById: ALL_TOPIC_BY_ID, todayStr: todayISO() }).queue.filter((q) => q.is_due).length
    : 0;
  return `
    <header class="topbar">
      <div class="topbar-left">
        <button class="topbar-brand" data-action="nav" data-view="tracker" type="button">
          <span class="brand-mark">${icons.logo}</span>
          <span>UPSC Tracker</span>
        </button>
        <nav class="topnav" aria-label="Main navigation">
          <button class="nav-btn ${state.view === 'tracker' ? 'active' : ''}" data-action="nav" data-view="tracker" type="button">
            ${icons.list}<span>Syllabus</span>
          </button>
          <button class="nav-btn ${state.view === 'books' || state.view === 'book' ? 'active' : ''}" data-action="nav" data-view="books" type="button">
            ${icons.layers}<span>Books &amp; Resources</span>
          </button>
          <button class="nav-btn ${state.view === 'revisions' ? 'active' : ''}" data-action="nav" data-view="revisions" type="button">
            ${icons.repeat}<span>Revisions</span>${revDueCount > 0 ? `<span class="badge-count">${revDueCount}</span>` : ''}
          </button>
          <button class="nav-btn ${state.view === 'leaderboard' ? 'active' : ''}" data-action="nav" data-view="leaderboard" type="button">
            ${icons.trophy}<span>Leaderboard</span>
          </button>
          <button class="nav-btn ${state.view === 'optional' ? 'active' : ''}" data-action="nav" data-view="optional" type="button">
            ${icons.book}<span>Optional</span>
          </button>
          ${showAdmin ? `
          <button class="nav-btn ${state.view === 'admin' ? 'active' : ''}" data-action="nav" data-view="admin" type="button">
            ${icons.shield}<span>Admin</span>
          </button>` : ''}
        </nav>
      </div>
      <div class="topbar-right">
        ${realAdmin ? `
          <button class="view-mode-btn ${state.viewAsUser ? 'is-preview' : ''}" data-action="toggle-view-as-user" type="button" title="${state.viewAsUser ? 'Switch back to Admin view' : 'Preview as a normal user'}">
            ${state.viewAsUser ? icons.shield : icons.eye}
            <span>${state.viewAsUser ? 'Switch to Admin' : 'View as User'}</span>
          </button>
        ` : ''}
        <div class="user-pill" title="Signed in as ${esc(state.user.name)} (${esc(state.user.phone_masked)})">
          <span class="user-pill-name">${esc(state.user.name)}</span>
          ${showAdmin ? '<span class="role-chip">Admin</span>' : ''}
        </div>
        <button id="theme-toggle-btn" class="btn btn-icon btn-sm" data-action="toggle-theme" type="button" title="Toggle light / dark theme" aria-label="Toggle theme">
          ${themeIcon}
        </button>
        <button class="btn btn-icon btn-sm" data-action="logout" type="button" title="Sign out" aria-label="Sign out">
          ${icons.logout}
        </button>
      </div>
    </header>
  `;
}

function renderAuth() {
  const themeIcon = getTheme() === 'dark' ? icons.sun : icons.moon;
  const isLogin = state.authMode === 'login';
  return `
    <div class="auth-shell">
      <section class="auth-hero">
        <div class="auth-brand">
          <span class="brand-mark">${icons.logo}</span>
          <span>UPSC Syllabus Tracker</span>
        </div>
        <div class="auth-hero-copy">
          <h1>Every microtopic.<br/>Organised with clarity.</h1>
          <p>
            Track your entire UPSC Civil Services journey across Prelims, Mains, Essay, Qualifying Papers,
            and your chosen Optional Subject — neatly grouped and synced across devices.
          </p>
          <div class="auth-stats">
            <div class="auth-stat">
              <strong>${CORE_ITEMS.length.toLocaleString()}</strong>
              <span>GS Microtopics</span>
            </div>
            <div class="auth-stat">
              <strong>${OPTIONAL_SUBJECTS.length}</strong>
              <span>Official Optionals</span>
            </div>
            <div class="auth-stat">
              <strong>P · M · P+M</strong>
              <span>Verified Tags</span>
            </div>
          </div>
        </div>
        <div class="auth-hero-foot">
          <span>${esc(EDITION_LABEL)} · Official UPSC Mains Syllabus</span>
          <span>Cloudflare Workers + D1</span>
        </div>
      </section>

      <section class="auth-pane">
        <div class="auth-theme-pos">
          <button id="theme-toggle-btn" class="btn btn-icon btn-sm" data-action="toggle-theme" type="button" aria-label="Toggle theme">
            ${themeIcon}
          </button>
        </div>
        <div class="auth-card">
          <h2>${isLogin ? 'Welcome back' : 'Create your account'}</h2>
          <p class="auth-sub">${isLogin ? 'Sign in with your phone number and password.' : 'Use your name, 10-digit mobile number, and a password.'}</p>

          <div class="seg-tabs" role="tablist">
            <button class="seg-tab ${isLogin ? 'active' : ''}" data-action="auth-mode" data-mode="login" type="button" role="tab">Sign In</button>
            <button class="seg-tab ${!isLogin ? 'active' : ''}" data-action="auth-mode" data-mode="register" type="button" role="tab">Create Account</button>
          </div>

          <form id="auth-form" class="form-stack" novalidate>
            ${!isLogin ? `
              <div>
                <label class="field-label" for="auth-name">Full Name</label>
                <input id="auth-name" class="input" name="name" type="text" placeholder="e.g. Aarav Sharma" autocomplete="name" value="${esc(state.authNameDraft)}" required />
              </div>
            ` : ''}
            <div>
              <label class="field-label" for="auth-phone">Mobile Number (10 digits)</label>
              <input id="auth-phone" class="input mono" name="phone" type="tel" inputmode="numeric" placeholder="9876543210" autocomplete="tel" value="${esc(state.authPhoneDraft)}" required />
            </div>
            <div>
              <label class="field-label" for="auth-password">Password</label>
              <input id="auth-password" class="input" name="password" type="password" placeholder="${isLogin ? 'Enter password' : 'Minimum 6 characters'}" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required />
            </div>
            ${state.authError ? `<div class="form-error" role="alert">${esc(state.authError)}</div>` : ''}
            <button class="btn btn-primary" type="submit" ${state.authBusy ? 'disabled' : ''}>
              ${state.authBusy ? 'Please wait…' : (isLogin ? 'Sign In' : 'Create Account & Start')}
            </button>
          </form>

          <p class="auth-hint">
            Your phone number is used strictly for login and never shown on the leaderboard.
            Only the administrator can edit P, M, and P+M topic tags.
          </p>
        </div>
      </section>
    </div>
  `;
}

function renderTracker() {
  const stats = computeStats();
  const filtered = getFilteredTrackerItems();
  const optSubj = state.user.optional_subject_id ? OPTIONAL_BY_ID.get(state.user.optional_subject_id) : null;
  const scopeTopics = getActiveScopeTopics();

  // Subject sidebar stats
  const subjStats = new Map();
  for (const t of scopeTopics) {
    const entry = subjStats.get(t.subject) || { total: 0, done: 0 };
    entry.total++;
    if (getCoverage().get(t.id).is_completed) entry.done++;
    subjStats.set(t.subject, entry);
  }
  const orderedSubjects = [];
  if (state.scope === 'core' || state.scope === 'all') {
    for (const s of CORE_SUBJECT_ORDER) if (subjStats.has(s)) orderedSubjects.push(s);
  }
  if (state.scope === 'mains_extra' || state.scope === 'all') {
    for (const s of MAINS_EXTRA_ORDER) if (subjStats.has(s)) orderedSubjects.push(s);
  }
  for (const s of subjStats.keys()) if (!orderedSubjects.includes(s)) orderedSubjects.push(s);

  const visible = filtered.slice(0, state.renderLimit);

  // Full accurate totals per section and per (section -> main_topic) group
  const sectionTotals = new Map();
  const groupTotals = new Map();
  for (const t of filtered) {
    const secKey = `${t.subject}|||${t.section}`;
    const secT = sectionTotals.get(secKey) || { total: 0, done: 0 };
    secT.total++;
    if (getCoverage().get(t.id).is_completed) secT.done++;
    sectionTotals.set(secKey, secT);

    const grpKey = `${secKey}|||${t.main_topic}`;
    const grpT = groupTotals.get(grpKey) || { total: 0, done: 0 };
    grpT.total++;
    if (getCoverage().get(t.id).is_completed) grpT.done++;
    groupTotals.set(grpKey, grpT);
  }

  // Build 3-level hierarchy: Section -> Main Topic Heading -> Sub-topic -> Microtopics
  const sections = [];
  const secMap = new Map();
  for (const t of visible) {
    const secKey = `${t.subject}|||${t.section}`;
    if (!secMap.has(secKey)) {
      const secObj = { key: secKey, subject: t.subject, section: t.section, groups: [], grpMap: new Map() };
      secMap.set(secKey, secObj);
      sections.push(secObj);
    }
    const secObj = secMap.get(secKey);
    const grpKey = `${secKey}|||${t.main_topic}`;
    if (!secObj.grpMap.has(grpKey)) {
      const grpObj = { key: grpKey, title: t.main_topic, subGroups: [], subMap: new Map() };
      secObj.grpMap.set(grpKey, grpObj);
      secObj.groups.push(grpObj);
    }
    const grpObj = secObj.grpMap.get(grpKey);
    const subTitle = (t.sub_topic || '').trim();
    if (!grpObj.subMap.has(subTitle)) {
      const subObj = { title: subTitle, items: [] };
      grpObj.subMap.set(subTitle, subObj);
      grpObj.subGroups.push(subObj);
    }
    grpObj.subMap.get(subTitle).items.push(t);
  }

  const allGroupsCollapsed = sections.length > 0 && sections.every((s) => s.groups.every((g) => state.collapsedGroups.has(g.key)));

  const activeBook = (state.booksData?.books || []).find((b) => b.status !== 'archived');
  const activeBookSum = activeBook ? computeBookSummary(activeBook, state.booksData.items || [], state.booksData.item_progress || {}) : null;

  return `
    <div class="page-head">
      <div>
        <h1>Syllabus Tracker</h1>
        <p>${esc(EDITION_LABEL)} · ${optSubj ? `Optional: ${esc(optSubj.name)}` : 'No optional selected yet'}</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-sm" href="/api/export?format=csv" download>${icons.download}<span>Export CSV</span></a>
        <a class="btn btn-sm" href="/api/export?format=json" download>${icons.download}<span>Export JSON</span></a>
      </div>
    </div>

    ${activeBook && activeBookSum?.next_chapter ? `
      <div class="continue-card">
        <div>
          <div class="continue-kicker">Continue Studying · ${esc(activeBook.author || activeBook.title)}</div>
          <h2>${activeBookSum.next_chapter.seq_number ? `${activeBookSum.next_chapter.seq_number}. ` : ''}${esc(activeBookSum.next_chapter.title)}</h2>
          <p>${activeBookSum.first_read}/${activeBookSum.total_chapters} chapters read · Completing a chapter updates linked syllabus topics automatically.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" data-action="toggle-book-dim" data-item-id="${esc(activeBookSum.next_chapter.id)}" data-field="first_read" type="button">Mark 1st Read Done</button>
          <button class="btn btn-sm" data-action="open-book" data-book-id="${esc(activeBook.id)}" type="button">Open Book</button>
        </div>
      </div>
    ` : ''}

    <section class="kpi-grid" aria-label="Progress summary">
      <div class="kpi-card">
        <div class="kpi-label"><span>Unique Coverage</span><span>${pct(stats.overall.done, stats.overall.total)}%</span></div>
        <div class="kpi-value">${stats.overall.done}<span style="font-size:13.5px;color:var(--ink-muted);font-weight:400"> / ${stats.overall.total}</span></div>
        <div class="kpi-sub">${stats.overall.partial} partial · ${stats.overall.multiSource} multi-source</div>
        <div class="bar"><div class="bar-fill" style="width:${pct(stats.overall.done, stats.overall.total)}%"></div></div>
      </div>
      <button class="kpi-card clickable" data-action="quick-exam" data-exam="P" type="button">
        <div class="kpi-label"><span>Prelims Total</span><span>P + P+M</span></div>
        <div class="kpi-value">${pct(stats.prelimsDone, stats.prelimsTotal)}%</div>
        <div class="kpi-sub">${stats.prelimsDone} / ${stats.prelimsTotal} done</div>
        <div class="bar"><div class="bar-fill" style="width:${pct(stats.prelimsDone, stats.prelimsTotal)}%"></div></div>
      </button>
      <button class="kpi-card clickable" data-action="quick-exam" data-exam="M" type="button">
        <div class="kpi-label"><span>Mains Total</span><span>M + P+M</span></div>
        <div class="kpi-value">${pct(stats.mainsDone, stats.mainsTotal)}%</div>
        <div class="kpi-sub">${stats.mainsDone} / ${stats.mainsTotal} done</div>
        <div class="bar"><div class="bar-fill" style="width:${pct(stats.mainsDone, stats.mainsTotal)}%"></div></div>
      </button>
      <div class="kpi-card">
        <div class="kpi-label"><span>Dimensions</span><span>Unique</span></div>
        <div class="kpi-value">${stats.overall.firstRead}</div>
        <div class="kpi-sub">Rev: ${stats.overall.revised} · PYQ: ${stats.overall.pyq} · Mastered: ${stats.overall.mastered}</div>
      </div>
      <button class="kpi-card clickable" data-action="set-status-filter" data-status="UNMAPPED" type="button">
        <div class="kpi-label"><span>Unmapped</span><span>Core + Opt</span></div>
        <div class="kpi-value">${stats.overall.unmapped}</div>
        <div class="kpi-sub">Tap to view unmapped topics</div>
      </button>
    </section>

    <div class="scope-tabs" role="tablist" aria-label="Syllabus scope">
      <button class="scope-tab ${state.scope === 'core' ? 'active' : ''}" data-action="set-scope" data-scope="core" type="button">
        Core GS <span class="count">${CORE_ITEMS.length}</span>
      </button>
      <button class="scope-tab ${state.scope === 'mains_extra' ? 'active' : ''}" data-action="set-scope" data-scope="mains_extra" type="button">
        Essay &amp; Qualifying <span class="count">${MAINS_EXTRA_ITEMS.length}</span>
      </button>
      <button class="scope-tab ${state.scope === 'optional' ? 'active' : ''}" data-action="set-scope" data-scope="optional" type="button">
        ${optSubj ? esc(optSubj.name) : 'My Optional'} <span class="count">${optSubj ? optSubj.topic_count : 'Pick 1'}</span>
      </button>
      <button class="scope-tab ${state.scope === 'all' ? 'active' : ''}" data-action="set-scope" data-scope="all" type="button">
        All Syllabus <span class="count">${stats.overall.total}</span>
      </button>
    </div>

    ${state.scope === 'optional' && !optSubj ? `
      <div class="empty-state">
        <h3>Choose your Optional Subject (1 of 48)</h3>
        <p>Select your UPSC Mains Optional Subject to unlock its official Paper I &amp; Paper II syllabus tracker.</p>
        <button class="btn btn-primary" data-action="nav" data-view="optional" type="button">Browse All 48 Optionals</button>
      </div>
    ` : `
      <div class="tracker-layout">
        <aside class="subject-panel ${state.mobileSubjectsOpen ? 'open' : ''}" aria-label="Subjects">
          <div class="subject-panel-title">Subjects (${orderedSubjects.length})</div>
          <button class="subject-item ${state.selectedSubject === 'ALL' ? 'active' : ''}" data-action="select-subject" data-subject="ALL" type="button">
            <div class="subject-item-top">
              <span class="subject-item-name">All Subjects</span>
              <span class="subject-item-meta">${scopeTopics.filter((t) => getCoverage().get(t.id).is_completed).length}/${scopeTopics.length}</span>
            </div>
            <div class="bar"><div class="bar-fill" style="width:${pct(scopeTopics.filter((t) => getCoverage().get(t.id).is_completed).length, scopeTopics.length)}%"></div></div>
          </button>
          <div class="subject-divider"></div>
          ${orderedSubjects.map((name) => {
            const s = subjStats.get(name);
            return `
              <button class="subject-item ${state.selectedSubject === name ? 'active' : ''}" data-action="select-subject" data-subject="${esc(name)}" type="button">
                <div class="subject-item-top">
                  <span class="subject-item-name" title="${esc(name)}">${esc(name)}</span>
                  <span class="subject-item-meta">${s.done}/${s.total}</span>
                </div>
                <div class="bar"><div class="bar-fill" style="width:${pct(s.done, s.total)}%"></div></div>
              </button>
            `;
          }).join('')}
        </aside>

        <div>
          <div class="toolbar">
            <div class="toolbar-row">
              <button class="btn btn-sm mobile-subjects-toggle" data-action="toggle-mobile-subjects" type="button">
                ${icons.filter}<span>Subjects</span>
              </button>
              <div class="search-wrap">
                ${icons.search}
                <input id="tracker-search" class="input" type="search" placeholder="Search headings, subtopics, or notes…" value="${esc(state.search)}" />
              </div>
              <div class="pill-group" role="group" aria-label="Filter by exam stage">
                <button class="pill-btn ${state.examFilter === 'ALL' ? 'active' : ''}" data-action="set-exam-filter" data-exam="ALL" type="button">All</button>
                <button class="pill-btn ${state.examFilter === 'P' ? 'active' : ''}" data-action="set-exam-filter" data-exam="P" type="button" title="Prelims Only">P</button>
                <button class="pill-btn ${state.examFilter === 'M' ? 'active' : ''}" data-action="set-exam-filter" data-exam="M" type="button" title="Mains Only">M</button>
                <button class="pill-btn ${state.examFilter === 'P+M' ? 'active' : ''}" data-action="set-exam-filter" data-exam="P+M" type="button" title="Both Prelims & Mains">P+M</button>
              </div>
            </div>
            <div class="toolbar-row" style="justify-content:space-between;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <div class="pill-group" role="group" aria-label="Filter by status">
                  <button class="pill-btn ${state.statusFilter === 'ALL' ? 'active' : ''}" data-action="set-status-filter" data-status="ALL" type="button">All</button>
                  <button class="pill-btn ${state.statusFilter === 'PENDING' ? 'active' : ''}" data-action="set-status-filter" data-status="PENDING" type="button">Pending</button>
                  <button class="pill-btn ${state.statusFilter === 'PARTIAL' ? 'active' : ''}" data-action="set-status-filter" data-status="PARTIAL" type="button">Partial</button>
                  <button class="pill-btn ${state.statusFilter === 'DONE' ? 'active' : ''}" data-action="set-status-filter" data-status="DONE" type="button">Done</button>
                  <button class="pill-btn ${state.statusFilter === 'DUE' ? 'active' : ''}" data-action="set-status-filter" data-status="DUE" type="button">Needs Revision</button>
                  <button class="pill-btn ${state.statusFilter === 'UNMAPPED' ? 'active' : ''}" data-action="set-status-filter" data-status="UNMAPPED" type="button">Unmapped</button>
                  <button class="pill-btn ${state.statusFilter === 'MULTI' ? 'active' : ''}" data-action="set-status-filter" data-status="MULTI" type="button">Multi-source</button>
                </div>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-muted);">
                  Due after
                  <select id="rev-threshold-select" class="select" style="width:auto;height:32px;padding:0 9px;font-size:12.5px;">
                    ${[7, 14, 30, 60].map((d) => `<option value="${d}" ${state.revThresholdDays === d ? 'selected' : ''}>${d} days</option>`).join('')}
                  </select>
                </label>
              </div>
              <div class="toolbar-summary">
                <span class="mono">${visible.length} of ${filtered.length} topics</span>
                ${sections.length ? `
                  <button class="btn btn-ghost btn-sm" data-action="toggle-all-groups" data-collapse="${allGroupsCollapsed ? '0' : '1'}" type="button">
                    ${allGroupsCollapsed ? 'Expand headings' : 'Collapse headings'}
                  </button>
                ` : ''}
                ${(state.search || state.examFilter !== 'ALL' || state.statusFilter !== 'ALL' || state.selectedSubject !== 'ALL')
                  ? `<button class="btn btn-ghost btn-sm" data-action="reset-filters" type="button">Reset</button>` : ''}
              </div>
            </div>
          </div>

          ${filtered.length === 0 ? `
            <div class="empty-state">
              <h3>No topics match these filters</h3>
              <p>Try clearing your search or switching the exam tag or status filter.</p>
              <button class="btn" data-action="reset-filters" type="button">Reset filters</button>
            </div>
          ` : sections.map((sec) => {
            const st = sectionTotals.get(sec.key);
            const secCollapsed = state.collapsedSections.has(sec.key);
            const allDone = st.done === st.total && st.total > 0;
            return `
              <section class="section-card ${secCollapsed ? 'collapsed' : ''}">
                <div class="section-header" data-action="toggle-section" data-section-key="${esc(sec.key)}">
                  <div class="section-title-group">
                    <span class="section-chevron">${icons.chevron}</span>
                    <div>
                      <div class="section-title">${esc(sec.section)}</div>
                      ${state.selectedSubject === 'ALL' ? `<div class="section-subj-kicker">${esc(sec.subject)}</div>` : ''}
                    </div>
                  </div>
                  <div class="section-right">
                    <span class="section-progress-text">${st.done}/${st.total} (${pct(st.done, st.total)}%)</span>
                    <div class="section-mini-bar"><div class="bar-fill" style="width:${pct(st.done, st.total)}%"></div></div>
                    <button class="btn btn-sm" data-action="bulk-section-done" data-section-key="${esc(sec.key)}" data-mark="${allDone ? '0' : '1'}" type="button">
                      ${allDone ? 'Unmark' : 'Mark all'}
                    </button>
                  </div>
                </div>
                ${secCollapsed ? '' : `
                  <div>
                    ${sec.groups.map((grp) => {
                      const gt = groupTotals.get(grp.key);
                      const grpCollapsed = state.collapsedGroups.has(grp.key);
                      return `
                        <div class="topic-group ${grpCollapsed ? 'collapsed' : ''}">
                          <div class="topic-group-header" data-action="toggle-group" data-group-key="${esc(grp.key)}">
                            <div class="topic-group-left">
                              <span class="group-chevron">${icons.chevron}</span>
                              <span class="topic-group-title">${esc(grp.title)}</span>
                            </div>
                            <span class="topic-group-count">${gt.done} / ${gt.total}</span>
                          </div>
                          ${grpCollapsed ? '' : grp.subGroups.map((sub, subIdx) => `
                            ${sub.title ? `<div class="subtopic-header ${subIdx === 0 ? 'subtopic-first' : ''}">${esc(sub.title)}</div>` : ''}
                            ${sub.items.map(renderTopicRow).join('')}
                          `).join('')}
                        </div>
                      `;
                    }).join('')}
                  </div>
                `}
              </section>
            `;
          }).join('')}

          ${filtered.length > visible.length ? `
            <div class="load-more-wrap">
              <button class="btn" data-action="load-more" type="button">
                Show more (${filtered.length - visible.length} remaining)
              </button>
            </div>
          ` : ''}
        </div>
      </div>
    `}
  `;
}

function renderTopicRow(t) {
  const p = getProg(t.id);
  const cov = getCoverage().get(t.id);
  const tag = getExamTag(t);
  const due = isNeedsRevision(t.id);
  const age = daysSince(p.last_visited);
  const canEditTag = isEffectiveAdmin();
  const noteOpen = state.openNoteIds.has(t.id);
  const isOverridden = Boolean(state.overrides[t.id]);
  const visuallyDone = cov.is_completed;
  const bookSources = cov.sources.filter((s) => s.type === 'book');

  return `
    <article class="topic-row ${visuallyDone ? 'is-done' : ''}" data-topic-id="${esc(t.id)}">
      <div class="topic-main">
        <button class="checkbox-btn ${p.done ? 'checked' : (visuallyDone ? 'checked' : '')}" data-action="toggle-done" data-id="${esc(t.id)}" type="button" aria-label="Mark ${esc(t.topic)} as ${p.done ? 'incomplete' : 'complete'}" title="${bookSources.length && !p.done ? 'Synced from Books & Resources (click to also save manual mark)' : ''}">
          ${visuallyDone ? icons.check : ''}
        </button>

        <div class="topic-body">
          <div class="topic-text">${esc(t.topic)}</div>
          ${(cov.stage !== 'Not Started' || due || bookSources.length || cov.all_links.length || (canEditTag && isOverridden)) ? `
            <div class="topic-status-line">
              ${cov.stage !== 'Not Started' ? `<span class="cov-pill ${stageBadgeClass(cov.stage)}">${esc(cov.stage)}</span>` : ''}
              ${due ? `<span class="tag-due" title="${age !== null ? `Last visited ${age} days ago` : 'No visit date recorded'}">Needs revision${age !== null ? ` · ${age}d` : ''}</span>` : ''}
              ${canEditTag && isOverridden ? `<span class="edited-hint">Tag updated by admin</span>` : ''}
              ${cov.all_links.length > 0 ? `<button class="source-link" data-action="open-topic-sources" data-topic-id="${esc(t.id)}" type="button">${cov.all_links.length} book link${cov.all_links.length === 1 ? '' : 's'}</button>` : ''}
            </div>
          ` : ''}
          ${bookSources.length ? `
            <div class="source-line">
              <span>Studied from:</span>
              ${bookSources.map((s) => `<button class="source-link" data-action="jump-to-book-item" data-book-id="${esc(s.book_id)}" data-item-id="${esc(s.item_id)}" type="button">${esc(s.book_short)} — ${esc(s.chapter_title)}</button>`).join('')}
              ${cov.multi_source ? `<span class="lb-sub">· counted once</span>` : ''}
            </div>
          ` : ''}
          ${p.notes && !noteOpen ? `<div class="topic-note-preview">${esc(p.notes)}</div>` : ''}
        </div>

        <div class="topic-controls">
          ${canEditTag ? `
            <select class="tag-admin-select ${tagAdminClass(tag)}" data-action="admin-change-tag" data-id="${esc(t.id)}" title="Admin: change P / M / P+M tag">
              <option value="P" ${tag === 'P' ? 'selected' : ''}>P</option>
              <option value="M" ${tag === 'M' ? 'selected' : ''}>M</option>
              <option value="P+M" ${tag === 'P+M' ? 'selected' : ''}>P+M</option>
            </select>
          ` : `
            <span class="tag ${tagClass(tag)}" title="${tag === 'P' ? 'Prelims Only' : tag === 'M' ? 'Mains Only' : 'Both Prelims & Mains'}">${tag}</span>
          `}

          <div class="rev-stepper" title="Revision count">
            <button data-action="rev-delta" data-id="${esc(t.id)}" data-delta="-1" type="button" aria-label="Decrease revision count">−</button>
            <span>R${p.revisions || 0}</span>
            <button data-action="rev-delta" data-id="${esc(t.id)}" data-delta="1" type="button" aria-label="Increase revision count">+</button>
          </div>

          <input class="date-input" type="date" value="${esc(p.last_visited || '')}" data-action="set-date" data-id="${esc(t.id)}" aria-label="Last visited date" title="Date of last visit" />

          <button class="note-btn ${p.notes ? 'has-note' : ''}" data-action="toggle-note" data-id="${esc(t.id)}" type="button" title="Add or edit short note">
            ${icons.note}<span>${p.notes ? 'Note' : 'Add'}</span>
          </button>
        </div>
      </div>

      ${noteOpen ? `
        <div class="note-drawer">
          <textarea class="textarea" id="note-input-${esc(t.id)}" placeholder="Write a short note, source reference, PYQ year, or key takeaway…">${esc(p.notes || '')}</textarea>
          <div class="note-drawer-actions">
            <span style="font-size:12px;color:var(--ink-muted);">Saved privately to your account.</span>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-sm" data-action="toggle-note" data-id="${esc(t.id)}" type="button">Cancel</button>
              <button class="btn btn-primary btn-sm" data-action="save-note" data-id="${esc(t.id)}" type="button">Save Note</button>
            </div>
          </div>
        </div>
      ` : ''}
    </article>
  `;
}

function renderLeaderboard() {
  if (state.lbLoading && !state.lbData) {
    return `<div class="empty-state"><div class="spinner" style="margin:0 auto 10px;"></div><p>Loading leaderboard…</p></div>`;
  }
  const data = state.lbData;
  if (!data) {
    return `<div class="empty-state"><h3>Leaderboard unavailable</h3><button class="btn" data-action="refresh-lb" type="button">Retry</button></div>`;
  }

  const rows = [...data.leaderboard];
  rows.sort((a, b) => {
    switch (state.lbSort) {
      case 'overall_pct':
        return b.overall_pct - a.overall_pct || b.overall_done - a.overall_done;
      case 'prelims_pct':
        return b.prelims_pct - a.prelims_pct || b.core_done - a.core_done;
      case 'mains_pct':
        return b.mains_pct - a.mains_pct || b.overall_done - a.overall_done;
      case 'revisions':
        return b.total_revisions - a.total_revisions || b.core_pct - a.core_pct;
      case 'speed':
        if (a.completion_hours !== null && b.completion_hours !== null) return a.completion_hours - b.completion_hours;
        if (a.completion_hours !== null) return -1;
        if (b.completion_hours !== null) return 1;
        return b.pace_per_day - a.pace_per_day || b.core_pct - a.core_pct;
      default:
        if (b.core_pct !== a.core_pct) return b.core_pct - a.core_pct;
        if (a.completion_hours !== null && b.completion_hours !== null) return a.completion_hours - b.completion_hours;
        if (a.completion_hours !== null) return -1;
        if (b.completion_hours !== null) return 1;
        return b.total_revisions - a.total_revisions;
    }
  });

  const selfIdx = rows.findIndex((r) => r.is_self);
  const avgCore = rows.length ? Math.round((rows.reduce((acc, r) => acc + r.core_pct, 0) / rows.length) * 10) / 10 : 0;
  const paceLeader = [...rows].sort((a, b) => b.pace_per_day - a.pace_per_day)[0];

  return `
    <div class="page-head">
      <div>
        <h1>Leaderboard</h1>
        <p>Core GS % compares everyone on the same ${data.totals.coreTotal} topics. Phone numbers are never shared.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-sm" data-action="refresh-lb" type="button">Refresh</button>
      </div>
    </div>

    <section class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));">
      <div class="kpi-card">
        <div class="kpi-label"><span>Your Rank</span><span>of ${rows.length}</span></div>
        <div class="kpi-value">${selfIdx >= 0 ? `#${selfIdx + 1}` : '—'}</div>
        <div class="kpi-sub">${selfIdx >= 0 ? `${rows[selfIdx].core_pct}% Core GS` : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Fastest Finisher</span><span>100% GS</span></div>
        <div class="kpi-value">${data.fastest_finisher ? formatDuration(data.fastest_finisher.completion_hours) : 'Open'}</div>
        <div class="kpi-sub">${data.fastest_finisher ? esc(data.fastest_finisher.name) : 'No one at 100% yet'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Pace Leader</span><span>Topics / day</span></div>
        <div class="kpi-value">${paceLeader ? paceLeader.pace_per_day : 0}</div>
        <div class="kpi-sub">${paceLeader ? esc(paceLeader.name) : '—'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Average Progress</span><span>Core GS</span></div>
        <div class="kpi-value">${avgCore}%</div>
        <div class="kpi-sub">${rows.length} aspirant${rows.length === 1 ? '' : 's'}</div>
      </div>
    </section>

    <div class="lb-controls">
      <div class="pill-group" role="group" aria-label="Sort leaderboard">
        <button class="pill-btn ${state.lbSort === 'core_pct' ? 'active' : ''}" data-action="lb-sort" data-sort="core_pct" type="button">Core GS %</button>
        <button class="pill-btn ${state.lbSort === 'overall_pct' ? 'active' : ''}" data-action="lb-sort" data-sort="overall_pct" type="button">Overall %</button>
        <button class="pill-btn ${state.lbSort === 'prelims_pct' ? 'active' : ''}" data-action="lb-sort" data-sort="prelims_pct" type="button">Prelims %</button>
        <button class="pill-btn ${state.lbSort === 'mains_pct' ? 'active' : ''}" data-action="lb-sort" data-sort="mains_pct" type="button">Mains %</button>
        <button class="pill-btn ${state.lbSort === 'speed' ? 'active' : ''}" data-action="lb-sort" data-sort="speed" type="button">Quickest / Pace</button>
        <button class="pill-btn ${state.lbSort === 'revisions' ? 'active' : ''}" data-action="lb-sort" data-sort="revisions" type="button">Revisions</button>
      </div>
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>Aspirant</th>
            <th>Core GS</th>
            <th>Prelims / Mains</th>
            <th>Overall</th>
            <th>Speed / Pace</th>
            <th>Revisions</th>
            <th>Last Study</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr class="${r.is_self ? 'is-self' : ''}">
              <td><span class="rank-badge ${i === 0 ? 'rank-1' : ''}">#${i + 1}</span></td>
              <td>
                <div class="lb-name-cell">
                  <div class="lb-name-row">
                    <span>${esc(r.name)}</span>
                    ${r.is_self ? `<span class="role-chip">You</span>` : ''}
                  </div>
                  <div class="lb-sub">${r.optional_name ? `Optional: ${esc(r.optional_name)}` : 'No optional selected'}</div>
                </div>
              </td>
              <td class="lb-bar-cell">
                <div class="lb-bar-top"><strong>${r.core_pct}%</strong><span style="color:var(--ink-muted)">${r.core_done}/${r.core_total}</span></div>
                <div class="bar"><div class="bar-fill" style="width:${r.core_pct}%"></div></div>
              </td>
              <td class="mono" style="font-size:12.5px;">
                <div>P: ${r.prelims_pct}%</div>
                <div style="color:var(--ink-muted);">M: ${r.mains_pct}%</div>
              </td>
              <td class="mono">
                <strong>${r.overall_pct}%</strong>
                <div class="lb-sub">${r.overall_done}/${r.overall_total}</div>
              </td>
              <td class="mono" style="font-size:12.5px;">
                ${r.completion_hours !== null
                  ? `<strong>${formatDuration(r.completion_hours)}</strong><div class="lb-sub">Completed</div>`
                  : `${r.pace_per_day}/day<div class="lb-sub">Day ${r.days_active}</div>`}
              </td>
              <td class="mono">${r.total_revisions}</td>
              <td class="mono" style="font-size:12.5px;color:var(--ink-muted);">${r.last_study_date || '—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderOptionalSelector() {
  const currentId = state.user.optional_subject_id;
  const current = currentId ? OPTIONAL_BY_ID.get(currentId) : null;
  const groups = ['ALL', ...new Set(OPTIONAL_SUBJECTS.map((o) => o.group))];
  const q = state.optSearch.trim().toLowerCase();

  const filtered = OPTIONAL_SUBJECTS.filter((o) => {
    if (state.optGroup !== 'ALL' && o.group !== state.optGroup) return false;
    if (q && !`${o.name} ${o.group}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return `
    <div class="page-head">
      <div>
        <h1>Optional Subject</h1>
        <p>Select strictly 1 official UPSC Mains Optional Subject (Paper I &amp; Paper II).</p>
      </div>
    </div>

    ${current ? `
      <div class="opt-current-banner">
        <div>
          <div class="opt-card-group">Active Optional</div>
          <div style="font-family:var(--font-display);font-size:19px;font-weight:600;letter-spacing:-0.02em;">${esc(current.name)}</div>
          <div style="font-size:13px;color:var(--ink-muted);margin-top:2px;">${current.topic_count} Paper I &amp; II units tracked · Switching keeps your saved notes safe.</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" data-action="open-my-optional" type="button">Open in Tracker</button>
          <button class="btn btn-sm" data-action="clear-optional" type="button">Remove</button>
        </div>
      </div>
    ` : ''}

    <div class="toolbar" style="position:static;border:none;padding-top:0;">
      <div class="toolbar-row">
        <div class="search-wrap" style="max-width:340px;">
          ${icons.search}
          <input id="opt-search" class="input" type="search" placeholder="Search all 48 optionals…" value="${esc(state.optSearch)}" />
        </div>
        <div class="pill-group" style="flex-wrap:wrap;">
          ${groups.map((g) => `
            <button class="pill-btn ${state.optGroup === g ? 'active' : ''}" data-action="opt-group" data-group="${esc(g)}" type="button">
              ${g === 'ALL' ? `All (${OPTIONAL_SUBJECTS.length})` : esc(g.replace('Humanities & Social Sciences', 'Humanities').replace('Sciences & Agriculture', 'Sciences').replace('Commerce, Economics & Law', 'Commerce & Law'))}
            </button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="opt-grid">
      ${filtered.map((o) => {
        const selected = o.id === currentId;
        return `
          <div class="opt-card ${selected ? 'selected' : ''}">
            <div>
              <div class="opt-card-group">${esc(o.group)}</div>
              <h3>${esc(o.name)}</h3>
              <div class="opt-card-meta mono">${o.topic_count} topics · Paper I &amp; Paper II</div>
            </div>
            <div class="opt-card-actions">
              <button class="btn ${selected ? 'btn-primary' : ''} btn-sm" style="flex:1;" data-action="select-optional" data-opt-id="${esc(o.id)}" type="button" ${selected ? 'disabled' : ''}>
                ${selected ? 'Selected' : (currentId ? 'Switch to This' : 'Select Optional')}
              </button>
              <button class="btn btn-sm" data-action="preview-optional" data-opt-id="${esc(o.id)}" type="button">Syllabus</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderAdmin() {
  const overrideCount = Object.keys(state.overrides).length;
  const tagCounts = { P: 0, M: 0, 'P+M': 0 };
  for (const t of CORE_ITEMS) tagCounts[getExamTag(t)]++;

  let tabBody = '';
  if (state.adminTab === 'editor') tabBody = renderAdminEditor();
  else if (state.adminTab === 'audit') tabBody = renderAdminAudit();
  else if (state.adminTab === 'changelog') tabBody = renderAdminChangelog();
  else if (state.adminTab === 'users') tabBody = renderAdminUsers();

  return `
    <div class="page-head">
      <div>
        <h1>Admin Control Panel</h1>
        <p>Manage whether each topic is Prelims Only (P), Mains Only (M), or Both (P+M).</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-sm" data-action="toggle-view-as-user" type="button">
          ${icons.eye}<span>View as User</span>
        </button>
      </div>
    </div>

    <section class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));">
      <div class="kpi-card">
        <div class="kpi-label"><span>Core GS Topics</span><span>Live</span></div>
        <div class="kpi-value">${CORE_ITEMS.length}</div>
        <div class="kpi-sub">P: ${tagCounts.P} · M: ${tagCounts.M} · P+M: ${tagCounts['P+M']}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Live Overrides</span><span>Saved</span></div>
        <div class="kpi-value">${overrideCount}</div>
        <div class="kpi-sub">Edited from Admin panel</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Audit Updates</span><span>Verified</span></div>
        <div class="kpi-value">${auditReport.tag_changes_count}</div>
        <div class="kpi-sub">Initial tag review</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Users</span><span>Registered</span></div>
        <div class="kpi-value">${state.adminStats ? state.adminStats.total_users : '—'}</div>
        <div class="kpi-sub">${state.adminStats ? `${state.adminStats.optionals_breakdown.length} optionals chosen` : 'Open Users tab'}</div>
      </div>
    </section>

    <div class="scope-tabs">
      <button class="scope-tab ${state.adminTab === 'editor' ? 'active' : ''}" data-action="admin-tab" data-tab="editor" type="button">Tag Editor</button>
      <button class="scope-tab ${state.adminTab === 'audit' ? 'active' : ''}" data-action="admin-tab" data-tab="audit" type="button">Audit Report (${auditReport.tag_changes_count})</button>
      <button class="scope-tab ${state.adminTab === 'changelog' ? 'active' : ''}" data-action="admin-tab" data-tab="changelog" type="button">Change Log</button>
      <button class="scope-tab ${state.adminTab === 'users' ? 'active' : ''}" data-action="admin-tab" data-tab="users" type="button">Users &amp; Optionals</button>
    </div>

    ${tabBody}
  `;
}

function renderAdminEditor() {
  const pool = state.adminScope === 'mains_extra' ? MAINS_EXTRA_ITEMS : CORE_ITEMS;
  const q = state.adminSearch.trim().toLowerCase();
  const filtered = pool.filter((t) => {
    const tag = getExamTag(t);
    if (state.adminExamFilter !== 'ALL' && tag !== state.adminExamFilter) return false;
    if (q) {
      const hay = `${t.subject} ${t.section} ${t.main_topic} ${t.sub_topic || ''} ${t.topic}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const visible = filtered.slice(0, state.adminLimit);
  const selCount = state.adminSelectedIds.size;

  return `
    ${selCount > 0 ? `
      <div class="admin-bulk-bar">
        <span class="mono">${selCount} topic${selCount === 1 ? '' : 's'} selected</span>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <select id="admin-bulk-exam" class="select">
            <option value="P">Set to P (Prelims Only)</option>
            <option value="M">Set to M (Mains Only)</option>
            <option value="P+M" selected>Set to P+M (Both)</option>
          </select>
          <button class="btn btn-sm" data-action="admin-bulk-apply" type="button">Apply to selected</button>
          <button class="btn btn-sm" data-action="admin-bulk-clear" type="button">Clear</button>
        </div>
      </div>
    ` : ''}

    <div class="toolbar" style="position:static;border:none;padding-top:0;">
      <div class="toolbar-row">
        <div class="search-wrap">
          ${icons.search}
          <input id="admin-search" class="input" type="search" placeholder="Search any subject, heading, or microtopic…" value="${esc(state.adminSearch)}" />
        </div>
        <div class="pill-group">
          <button class="pill-btn ${state.adminExamFilter === 'ALL' ? 'active' : ''}" data-action="admin-exam-filter" data-exam="ALL" type="button">All</button>
          <button class="pill-btn ${state.adminExamFilter === 'P' ? 'active' : ''}" data-action="admin-exam-filter" data-exam="P" type="button">P</button>
          <button class="pill-btn ${state.adminExamFilter === 'M' ? 'active' : ''}" data-action="admin-exam-filter" data-exam="M" type="button">M</button>
          <button class="pill-btn ${state.adminExamFilter === 'P+M' ? 'active' : ''}" data-action="admin-exam-filter" data-exam="P+M" type="button">P+M</button>
        </div>
        <span class="mono" style="font-size:12.5px;color:var(--ink-muted);">${visible.length} / ${filtered.length}</span>
      </div>
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:38px;"></th>
            <th>Subject &amp; Section</th>
            <th>Heading &amp; Microtopic</th>
            <th>Tag</th>
          </tr>
        </thead>
        <tbody>
          ${visible.map((t) => {
            const tag = getExamTag(t);
            const checked = state.adminSelectedIds.has(t.id);
            const ov = state.overrides[t.id];
            return `
              <tr>
                <td>
                  <input type="checkbox" ${checked ? 'checked' : ''} data-action="admin-select-row" data-id="${esc(t.id)}" aria-label="Select topic" />
                </td>
                <td>
                  <div style="font-weight:600;font-size:13px;">${esc(t.subject)}</div>
                  <div class="lb-sub">${esc(t.section)}</div>
                </td>
                <td style="max-width:520px;">
                  <div style="font-size:12px;color:var(--ink-muted);font-weight:500;">${esc(t.main_topic)}${t.sub_topic ? ` › ${esc(t.sub_topic)}` : ''}</div>
                  <div style="font-size:13.5px;line-height:1.45;">${esc(t.topic)}</div>
                </td>
                <td>
                  <select class="tag-admin-select ${tagAdminClass(tag)}" data-action="admin-change-tag" data-id="${esc(t.id)}">
                    <option value="P" ${tag === 'P' ? 'selected' : ''}>P</option>
                    <option value="M" ${tag === 'M' ? 'selected' : ''}>M</option>
                    <option value="P+M" ${tag === 'P+M' ? 'selected' : ''}>P+M</option>
                  </select>
                  ${ov ? `<div class="lb-sub" style="margin-top:3px;font-size:11px;">edited</div>` : ''}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    ${filtered.length > visible.length ? `
      <div class="load-more-wrap">
        <button class="btn" data-action="admin-load-more" type="button">Show more (${filtered.length - visible.length} remaining)</button>
      </div>
    ` : ''}
  `;
}

function renderAdminAudit() {
  return `
    <div style="margin-bottom:14px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">
      During import of your ${esc(EDITION_LABEL)} syllabus (${auditReport.total_reviewed} topics),
      <strong>${auditReport.tag_changes_count} tags</strong> were updated to reflect actual UPSC Prelims/Mains overlap.
      You can change any of them anytime in the Tag Editor.
    </div>
    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Subject &amp; Heading</th>
            <th>Topic</th>
            <th>Change</th>
            <th>Reason</th>
          </tr>
        </thead>
        <tbody>
          ${auditReport.tag_changes.map((c) => `
            <tr>
              <td>
                <div style="font-weight:600;font-size:13px;">${esc(c.subject)}</div>
                <div class="lb-sub">${esc(c.main_topic)}</div>
              </td>
              <td style="max-width:300px;font-size:13px;">${esc(c.topic)}</td>
              <td style="white-space:nowrap;">
                <span class="tag ${tagClass(c.old_exam)}">${c.old_exam}</span>
                <span class="audit-arrow">→</span>
                <span class="tag ${tagClass(c.new_exam)}">${c.new_exam}</span>
              </td>
              <td style="font-size:12.5px;color:var(--ink-secondary);max-width:320px;">${esc(c.reason)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderAdminChangelog() {
  if (state.adminLoading && !state.adminChangelog) {
    return `<div class="empty-state"><div class="spinner" style="margin:0 auto 10px;"></div><p>Loading change log…</p></div>`;
  }
  const log = state.adminChangelog?.audit_log || [];
  if (!log.length) {
    return `<div class="empty-state"><h3>No live changes yet</h3><p>Whenever you change a topic between P, M, and P+M, it will appear here.</p></div>`;
  }
  return `
    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr><th>When</th><th>Topic</th><th>Change</th><th>By</th><th>Reason</th></tr>
        </thead>
        <tbody>
          ${log.map((row) => {
            const t = ALL_TOPIC_BY_ID.get(row.topic_id);
            return `
              <tr>
                <td class="mono" style="font-size:12px;white-space:nowrap;">${formatShortDate(row.changed_at)}</td>
                <td>
                  ${t ? `<div class="lb-sub">${esc(t.subject)} · ${esc(t.main_topic)}</div>` : ''}
                  <div style="font-size:13px;">${esc(t ? t.topic.slice(0, 100) : '')}</div>
                </td>
                <td style="white-space:nowrap;">
                  <span class="tag ${tagClass(row.old_exam)}">${row.old_exam}</span>
                  <span class="audit-arrow">→</span>
                  <span class="tag ${tagClass(row.new_exam)}">${row.new_exam}</span>
                </td>
                <td style="font-size:13px;">${esc(row.changed_by_name)}</td>
                <td style="font-size:12.5px;color:var(--ink-secondary);">${esc(row.reason || '—')}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderAdminUsers() {
  if (state.adminLoading && !state.adminStats) {
    return `<div class="empty-state"><div class="spinner" style="margin:0 auto 10px;"></div><p>Loading users…</p></div>`;
  }
  const users = state.adminStats?.users || [];
  const breakdown = state.adminStats?.optionals_breakdown || [];
  return `
    ${breakdown.length ? `
      <div class="section-card" style="padding:16px 18px;margin-bottom:16px;">
        <div class="subject-panel-title" style="padding:0 0 10px;">Selected Optionals</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${breakdown.map((b) => `<span class="tag tag-m" style="height:28px;font-size:12px;">${esc(b.name)}: ${b.count}</span>`).join('')}
        </div>
      </div>
    ` : ''}
    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr><th>Name</th><th>Phone</th><th>Role</th><th>Optional</th><th>Joined</th><th>Last Active</th></tr>
        </thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td style="font-weight:500;">${esc(u.name)}</td>
              <td class="mono" style="font-size:12.5px;">${esc(u.phone_masked)}</td>
              <td>${u.role === 'admin' ? '<span class="role-chip">Admin</span>' : '<span class="lb-sub">User</span>'}</td>
              <td style="font-size:13px;">${esc(u.optional_name || '—')}</td>
              <td class="mono" style="font-size:12.5px;">${formatShortDate(u.created_at)}</td>
              <td class="mono" style="font-size:12.5px;color:var(--ink-muted);">${formatShortDate(u.last_active_at)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (state.bookModal) {
    root.innerHTML = renderBooksModal(state, ALL_TOPIC_BY_ID, ALL_TOPICS_LIST, getCoverage());
    return;
  }
  if (!state.optPreviewId) {
    root.innerHTML = '';
    return;
  }
  const opt = OPTIONAL_BY_ID.get(state.optPreviewId);
  const items = OPTIONAL_ITEMS_BY_ID.get(state.optPreviewId) || [];
  if (!opt) {
    root.innerHTML = '';
    return;
  }
  const byPaper = { 'Paper I': [], 'Paper II': [] };
  for (const it of items) (byPaper[it.section] || (byPaper[it.section] = [])).push(it);
  const isCurrent = state.user?.optional_subject_id === opt.id;

  root.innerHTML = `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(opt.name)} syllabus preview">
        <div class="modal-head">
          <div>
            <div class="opt-card-group">${esc(opt.group)}</div>
            <h3>${esc(opt.name)}</h3>
          </div>
          <button class="btn btn-icon btn-sm" data-action="close-modal" type="button" aria-label="Close">${icons.close}</button>
        </div>
        <div class="modal-body">
          ${Object.entries(byPaper).map(([paper, list]) => `
            <div class="preview-paper">
              <h4>${esc(paper)} (${list.length} units)</h4>
              ${list.map((it) => `
                <div class="preview-item">
                  <strong>${esc(it.main_topic)}</strong>
                  <span>${esc(it.topic)}</span>
                </div>
              `).join('')}
            </div>
          `).join('')}
        </div>
        <div class="modal-foot">
          <button class="btn btn-sm" data-action="close-modal" type="button">Close</button>
          <button class="btn btn-primary btn-sm" data-action="select-optional" data-opt-id="${esc(opt.id)}" type="button" ${isCurrent ? 'disabled' : ''}>
            ${isCurrent ? 'Currently Selected' : 'Select This Optional'}
          </button>
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// Async Actions
// =========================================================================
async function loadBootstrap() {
  try {
    const session = await api.me();
    if (!session?.user) {
      state.user = null;
      return;
    }
    const data = await api.bootstrap();
    state.user = data.user;
    state.overrides = data.overrides || {};
    state.progress = data.progress || {};
    state.auditCount = data.audit_count || 0;
  } catch (e) {
    if (e.status === 401) {
      state.user = null;
    } else {
      toast(e.message || 'Failed to sync data.');
    }
  } finally {
    state.loading = false;
    render();
  }
}

async function fetchLeaderboard() {
  state.lbLoading = true;
  render();
  try {
    state.lbData = await api.leaderboard();
  } catch (e) {
    toast(e.message || 'Could not load leaderboard.');
  } finally {
    state.lbLoading = false;
    render();
  }
}

async function fetchAdminData(tab) {
  state.adminLoading = true;
  render();
  try {
    if (tab === 'changelog') {
      state.adminChangelog = await api.adminOverrides();
      state.overrides = state.adminChangelog.overrides || state.overrides;
    } else if (tab === 'users') {
      state.adminStats = await api.adminStats();
    }
  } catch (e) {
    toast(e.message || 'Could not load admin data.');
  } finally {
    state.adminLoading = false;
    render();
  }
}

async function updateTopicProgress(topicId, patch) {
  const prev = getProg(topicId);
  const next = { ...prev, ...patch };
  state.progress[topicId] = next;
  render();
  try {
    const res = await api.saveProgress(topicId, {
      done: next.done,
      revisions: next.revisions,
      last_visited: next.last_visited,
      notes: next.notes,
    });
    if (res.milestones) {
      state.user.completed_core_at = res.milestones.completed_core_at;
      state.user.completed_all_at = res.milestones.completed_all_at;
    }
  } catch (e) {
    state.progress[topicId] = prev;
    render();
    toast(e.message || 'Failed to save progress.');
  }
}

async function adminSetSingleTag(topicId, newExam) {
  const prevOv = state.overrides[topicId];
  state.overrides[topicId] = { exam: newExam, updated_by_name: state.user.name, reason: '', updated_at: new Date().toISOString() };
  render();
  try {
    const res = await api.adminSetExam(topicId, newExam);
    state.overrides[topicId] = {
      exam: res.exam,
      updated_by_name: res.updated_by_name,
      reason: res.reason,
      updated_at: res.updated_at,
    };
    state.adminChangelog = null;
    toast(`Topic tag updated to ${newExam}`);
  } catch (e) {
    if (prevOv) state.overrides[topicId] = prevOv;
    else delete state.overrides[topicId];
    render();
    toast(e.message || 'Could not update tag.');
  }
}

// =========================================================================
// Event Delegation
// =========================================================================
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'toggle-theme') {
    toggleTheme();
    return;
  }

  if (action === 'toggle-view-as-user') {
    if (!isRealAdmin()) return;
    state.viewAsUser = !state.viewAsUser;
    if (state.viewAsUser && state.view === 'admin') {
      state.view = 'tracker';
    }
    toast(state.viewAsUser ? 'Switched to User View' : 'Switched to Admin View');
    render();
    return;
  }

  if (action === 'auth-mode') {
    state.authMode = el.dataset.mode;
    state.authError = '';
    render();
    return;
  }

  if (action === 'logout') {
    await api.logout().catch(() => {});
    state.user = null;
    state.progress = {};
    state.booksData = null;
    state.booksError = '';
    state.booksLoading = false;
    state.activeBookId = null;
    state.bookModal = null;
    state.lbData = null;
    state.view = 'tracker';
    state.viewAsUser = false;
    invalidateCoverage();
    render();
    return;
  }

  if (action === 'nav') {
    const view = el.dataset.view;
    if (view === 'admin' && !isEffectiveAdmin()) return;
    state.view = view;
    if (view === 'leaderboard' && !state.lbData) fetchLeaderboard();
    else if (view === 'admin' && !state.adminStats) fetchAdminData('users');
    else if ((view === 'books' || view === 'revisions') && !state.booksData && !state.booksLoading) {
      render();
      await reloadBooks();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (action === 'set-scope') {
    state.scope = el.dataset.scope;
    state.selectedSubject = 'ALL';
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'select-subject') {
    state.selectedSubject = el.dataset.subject;
    state.renderLimit = 180;
    state.mobileSubjectsOpen = false;
    render();
    return;
  }

  if (action === 'toggle-mobile-subjects') {
    state.mobileSubjectsOpen = !state.mobileSubjectsOpen;
    render();
    return;
  }

  if (action === 'set-exam-filter') {
    state.examFilter = el.dataset.exam;
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'quick-exam') {
    state.scope = 'core';
    state.selectedSubject = 'ALL';
    state.examFilter = el.dataset.exam;
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'quick-due') {
    state.statusFilter = 'DUE';
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'set-status-filter') {
    state.statusFilter = el.dataset.status;
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'reset-filters') {
    state.search = '';
    state.examFilter = 'ALL';
    state.statusFilter = 'ALL';
    state.selectedSubject = 'ALL';
    state.renderLimit = 180;
    render();
    return;
  }

  if (action === 'load-more') {
    state.renderLimit += 180;
    render();
    return;
  }

  if (action === 'toggle-section') {
    if (ev.target.closest('button')) return;
    const key = el.dataset.sectionKey;
    if (state.collapsedSections.has(key)) state.collapsedSections.delete(key);
    else state.collapsedSections.add(key);
    render();
    return;
  }

  if (action === 'toggle-group') {
    const key = el.dataset.groupKey;
    if (state.collapsedGroups.has(key)) state.collapsedGroups.delete(key);
    else state.collapsedGroups.add(key);
    render();
    return;
  }

  if (action === 'toggle-all-groups') {
    const collapse = el.dataset.collapse === '1';
    if (!collapse) {
      state.collapsedGroups.clear();
    } else {
      for (const t of getFilteredTrackerItems()) {
        state.collapsedGroups.add(`${t.subject}|||${t.section}|||${t.main_topic}`);
      }
    }
    render();
    return;
  }

  if (action === 'bulk-section-done') {
    ev.stopPropagation();
    const key = el.dataset.sectionKey;
    const markDone = el.dataset.mark === '1';
    const items = getFilteredTrackerItems().filter((t) => `${t.subject}|||${t.section}` === key);
    if (!items.length) return;
    if (!confirm(`${markDone ? 'Mark all' : 'Unmark all'} ${items.length} topics in this section?`)) return;
    const today = todayISO();
    const prevSnapshot = {};
    for (const t of items) {
      prevSnapshot[t.id] = getProg(t.id);
      const prev = prevSnapshot[t.id];
      state.progress[t.id] = {
        ...prev,
        done: markDone,
        revisions: markDone ? Math.max(1, prev.revisions || 0) : prev.revisions || 0,
        last_visited: markDone ? today : prev.last_visited || '',
      };
    }
    render();
    try {
      await api.bulkProgress(items.map((t) => t.id), markDone);
      toast(`${items.length} topics updated`);
    } catch (e) {
      for (const [id, val] of Object.entries(prevSnapshot)) state.progress[id] = val;
      render();
      toast(e.message || 'Bulk update failed.');
    }
    return;
  }

  if (action === 'toggle-done') {
    const id = el.dataset.id;
    const prev = getProg(id);
    const done = !prev.done;
    const patch = { done };
    if (done) {
      if (!prev.last_visited) patch.last_visited = todayISO();
      if (!prev.revisions) patch.revisions = 1;
    }
    await updateTopicProgress(id, patch);
    return;
  }

  if (action === 'rev-delta') {
    const id = el.dataset.id;
    const delta = parseInt(el.dataset.delta, 10) || 0;
    const prev = getProg(id);
    const nextRev = Math.max(0, Math.min(999, (prev.revisions || 0) + delta));
    const patch = { revisions: nextRev };
    if (delta > 0) patch.last_visited = todayISO();
    await updateTopicProgress(id, patch);
    return;
  }

  if (action === 'toggle-note') {
    const id = el.dataset.id;
    if (state.openNoteIds.has(id)) state.openNoteIds.delete(id);
    else state.openNoteIds.add(id);
    render();
    if (state.openNoteIds.has(id)) {
      setTimeout(() => document.getElementById(`note-input-${id}`)?.focus(), 0);
    }
    return;
  }

  if (action === 'save-note') {
    const id = el.dataset.id;
    const ta = document.getElementById(`note-input-${id}`);
    const notes = ta ? ta.value.trim() : '';
    state.openNoteIds.delete(id);
    await updateTopicProgress(id, { notes });
    toast('Note saved');
    return;
  }

  // Leaderboard
  if (action === 'lb-sort') {
    state.lbSort = el.dataset.sort;
    render();
    return;
  }

  if (action === 'refresh-lb') {
    fetchLeaderboard();
    return;
  }

  // Optional Selector
  if (action === 'opt-group') {
    state.optGroup = el.dataset.group;
    render();
    return;
  }

  if (action === 'preview-optional') {
    state.optPreviewId = el.dataset.optId;
    renderModal();
    return;
  }

  if (action === 'close-modal' || (action === 'close-modal-bg' && ev.target === el)) {
    state.optPreviewId = null;
    renderModal();
    return;
  }

  if (action === 'select-optional') {
    const optId = el.dataset.optId;
    try {
      const res = await api.setOptional(optId);
      state.user = res.user;
      state.optPreviewId = null;
      state.lbData = null;
      toast(`Optional set to ${res.user.optional_name}`);
      render();
    } catch (e) {
      toast(e.message || 'Could not update optional subject.');
    }
    return;
  }

  if (action === 'clear-optional') {
    if (!confirm('Remove your active optional subject? Your notes and checkboxes remain safely saved if you re-select it later.')) return;
    try {
      const res = await api.setOptional(null);
      state.user = res.user;
      state.lbData = null;
      if (state.scope === 'optional') state.scope = 'core';
      toast('Optional removed');
      render();
    } catch (e) {
      toast(e.message || 'Could not remove optional.');
    }
    return;
  }

  if (action === 'open-my-optional') {
    state.view = 'tracker';
    state.scope = 'optional';
    state.selectedSubject = 'ALL';
    render();
    return;
  }

  // Admin
  if (action === 'admin-tab') {
    state.adminTab = el.dataset.tab;
    if (state.adminTab === 'changelog') fetchAdminData('changelog');
    else if (state.adminTab === 'users') fetchAdminData('users');
    else render();
    return;
  }

  if (action === 'admin-exam-filter') {
    state.adminExamFilter = el.dataset.exam;
    state.adminLimit = 80;
    render();
    return;
  }

  if (action === 'admin-load-more') {
    state.adminLimit += 80;
    render();
    return;
  }

  if (action === 'admin-bulk-clear') {
    state.adminSelectedIds.clear();
    render();
    return;
  }

  if (action === 'admin-bulk-apply') {
    const sel = document.getElementById('admin-bulk-exam');
    const exam = sel?.value || 'P+M';
    const ids = [...state.adminSelectedIds];
    if (!ids.length) return;
    try {
      await api.adminBulkExam(ids, exam, 'Bulk admin update');
      for (const id of ids) {
        state.overrides[id] = { exam, updated_by_name: state.user.name, reason: 'Bulk admin update', updated_at: new Date().toISOString() };
      }
      state.adminSelectedIds.clear();
      state.adminChangelog = null;
      toast(`Updated ${ids.length} topics to ${exam}`);
      render();
    } catch (e) {
      toast(e.message || 'Bulk tag update failed.');
    }
  }
});

// Change events
document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.id === 'rev-threshold-select') {
    state.revThresholdDays = parseInt(el.value, 10) || 14;
    localStorage.setItem('upsc-rev-days', String(state.revThresholdDays));
    render();
    return;
  }

  const action = el.dataset?.action;
  if (action === 'set-date') {
    await updateTopicProgress(el.dataset.id, { last_visited: el.value });
    return;
  }
  if (action === 'admin-change-tag') {
    await adminSetSingleTag(el.dataset.id, el.value);
    return;
  }
  if (action === 'admin-select-row') {
    const id = el.dataset.id;
    if (el.checked) state.adminSelectedIds.add(id);
    else state.adminSelectedIds.delete(id);
    render();
  }
});

// Debounced search inputs
let searchTimer = null;
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.id === 'tracker-search') {
    state.search = el.value;
    state.renderLimit = 180;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const pos = el.selectionStart;
      render();
      const nextEl = document.getElementById('tracker-search');
      if (nextEl) {
        nextEl.focus();
        try { nextEl.setSelectionRange(pos, pos); } catch {}
      }
    }, 120);
  } else if (el.id === 'opt-search') {
    state.optSearch = el.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const pos = el.selectionStart;
      render();
      const nextEl = document.getElementById('opt-search');
      if (nextEl) {
        nextEl.focus();
        try { nextEl.setSelectionRange(pos, pos); } catch {}
      }
    }, 100);
  } else if (el.id === 'admin-search') {
    state.adminSearch = el.value;
    state.adminLimit = 80;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const pos = el.selectionStart;
      render();
      const nextEl = document.getElementById('admin-search');
      if (nextEl) {
        nextEl.focus();
        try { nextEl.setSelectionRange(pos, pos); } catch {}
      }
    }, 120);
  }
});

// Auth form submit
document.addEventListener('submit', async (ev) => {
  if (ev.target.id !== 'auth-form') return;
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const phone = String(fd.get('phone') || '').trim();
  const password = String(fd.get('password') || '');
  const name = String(fd.get('name') || '').trim();

  state.authPhoneDraft = phone;
  if (state.authMode === 'register') state.authNameDraft = name;
  state.authBusy = true;
  state.authError = '';
  render();

  try {
    if (state.authMode === 'register') {
      await api.register({ name, phone, password });
    } else {
      await api.login({ phone, password });
    }
    state.authNameDraft = '';
    state.authPhoneDraft = '';
    await loadBootstrap();
    toast(state.authMode === 'register' ? 'Account created. Welcome!' : 'Signed in.');
  } catch (e) {
    state.authError = e.message || 'Authentication failed.';
    state.authBusy = false;
    render();
  } finally {
    state.authBusy = false;
  }
});

// Escape closes modal
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (state.bookModal) { state.bookModal = null; state.importPreview = null; renderModal(); }
    else if (state.optPreviewId) { state.optPreviewId = null; renderModal(); }
  }
});

// =========================================================================
// Books & Resources, Mapping Review & Spaced Revisions Events
// =========================================================================
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;

  if (a === 'close-book-modal' || (a === 'close-book-modal-bg' && ev.target === el)) {
    state.bookModal = null;
    state.importPreview = null;
    renderModal();
    return;
  }
  if (a === 'retry-books') {
    state.booksError = '';
    render();
    await reloadBooks();
    render();
    return;
  }
  if (a === 'toggle-archived-books') { state.bookShowArchived = !state.bookShowArchived; render(); return; }
  if (a === 'open-add-book') { state.bookModal = { type: 'add-book' }; renderModal(); return; }
  if (a === 'quick-add-book') {
    state.bookModal = { type: 'add-book', presetTitle: el.dataset.title, presetSubject: el.dataset.subject };
    renderModal();
    return;
  }
  if (a === 'open-edit-book') { state.bookModal = { type: 'edit-book', bookId: el.dataset.bookId }; renderModal(); return; }
  if (a === 'open-book') { state.activeBookId = el.dataset.bookId; state.bookSubTab = 'chapters'; state.view = 'book'; render(); window.scrollTo({ top: 0 }); return; }
  if (a === 'back-to-books') { state.view = 'books'; render(); return; }
  if (a === 'book-subtab') { state.bookSubTab = el.dataset.tab; render(); return; }
  if (a === 'mapping-filter') { state.mappingFilter = el.dataset.filter; render(); return; }
  if (a === 'open-add-section') { state.bookModal = { type: 'add-section', bookId: el.dataset.bookId }; renderModal(); return; }
  if (a === 'open-add-chapter') { state.bookModal = { type: 'add-chapter', bookId: el.dataset.bookId }; renderModal(); return; }
  if (a === 'open-add-subtopic') { state.bookModal = { type: 'add-subtopic', bookId: el.dataset.bookId, parentId: el.dataset.parentId }; renderModal(); return; }
  if (a === 'open-rename-chapter') { state.bookModal = { type: 'rename-chapter', itemId: el.dataset.itemId }; renderModal(); return; }
  if (a === 'open-add-mapping') { state.mappingSearch = ''; state.bookModal = { type: 'add-mapping', itemId: el.dataset.itemId }; renderModal(); return; }
  if (a === 'open-topic-sources') { state.bookModal = { type: 'topic-sources', topicId: el.dataset.topicId }; renderModal(); return; }
  if (a === 'open-import-modal') { state.importPreview = null; state.bookModal = { type: 'import-book', bookId: el.dataset.bookId }; renderModal(); return; }
  if (a === 'open-rev-settings') { state.bookModal = { type: 'rev-settings' }; renderModal(); return; }
  if (a === 'toggle-book-expand') {
    const id = el.dataset.itemId;
    if (state.expandedBookItemIds.has(id)) state.expandedBookItemIds.delete(id);
    else state.expandedBookItemIds.add(id);
    render();
    return;
  }
  if (a === 'jump-to-book-item') {
    state.bookModal = null;
    state.activeBookId = el.dataset.bookId;
    state.bookSubTab = 'chapters';
    state.expandedBookItemIds.add(el.dataset.itemId);
    state.view = 'book';
    render();
    return;
  }
  if (a === 'jump-to-topic') {
    const t = ALL_TOPIC_BY_ID.get(el.dataset.topicId);
    if (!t) return;
    state.bookModal = null;
    state.view = 'tracker';
    state.scope = t.category === 'core' ? 'core' : 'all';
    state.selectedSubject = t.subject;
    state.search = t.main_topic;
    state.examFilter = 'ALL';
    state.statusFilter = 'ALL';
    state.collapsedSections.clear();
    state.collapsedGroups.clear();
    render();
    return;
  }
  if (a === 'delete-book') {
    if (!confirm('Delete this book and all its chapters/mappings? Manual syllabus progress is preserved.')) return;
    try {
      await api.deleteBook(el.dataset.bookId);
      state.bookModal = null;
      if (state.activeBookId === el.dataset.bookId) { state.activeBookId = null; state.view = 'books'; }
      await reloadBooks();
      toast('Book deleted');
      render();
    } catch (e) { toast(e.message || 'Delete failed.'); }
    return;
  }
  if (a === 'delete-chapter') {
    if (!confirm('Delete this chapter from the book?')) return;
    try {
      await api.deleteBookItem(el.dataset.itemId);
      await reloadBooks();
      toast('Chapter deleted');
      render();
    } catch (e) { toast(e.message || 'Delete failed.'); }
    return;
  }
  if (a === 'move-chapter') {
    const id = el.dataset.itemId;
    const dir = parseInt(el.dataset.dir, 10) || 0;
    const chapters = (state.booksData?.items || []).filter((i) => i.book_id === state.activeBookId && !i.parent_item_id && i.status !== 'archived');
    const idx = chapters.findIndex((c) => c.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= chapters.length) return;
    const tmp = chapters[idx]; chapters[idx] = chapters[swapIdx]; chapters[swapIdx] = tmp;
    try {
      await api.reorderBookItems(state.activeBookId, chapters.map((c) => c.id));
      await reloadBooks();
      render();
    } catch (e) { toast(e.message || 'Reorder failed.'); }
    return;
  }
  if (a === 'toggle-book-dim') {
    const itemId = el.dataset.itemId;
    const field = el.dataset.field;
    if (!state.booksData) return;
    const prev = state.booksData.item_progress[itemId] || {};
    const nextVal = !prev[field];
    const optimistic = { ...prev, [field]: nextVal };
    if (nextVal && !optimistic.last_studied_date) optimistic.last_studied_date = todayISO();
    state.booksData.item_progress[itemId] = optimistic;
    state.lbData = null; // keep leaderboard fresh
    render();
    try {
      const res = await api.saveBookItemProgress(itemId, { [field]: nextVal });
      state.booksData.item_progress[itemId] = res.progress;
      if (field === 'first_read' && nextVal) toast('Synced live to Main Syllabus & Revisions');
      render();
    } catch (e) {
      state.booksData.item_progress[itemId] = prev;
      render();
      toast(e.message || 'Failed to save progress.');
    }
    return;
  }
  if (a === 'mark-rev-from-queue') {
    const itemId = el.dataset.itemId;
    const step = parseInt(el.dataset.revStep, 10) || 1;
    const field = step === 1 ? 'rev_1' : step === 2 ? 'rev_2' : 'rev_3';
    try {
      const res = await api.saveBookItemProgress(itemId, { [field]: true });
      state.booksData.item_progress[itemId] = res.progress;
      toast(`Marked ${field.replace('rev_', 'R')} complete — next interval scheduled!`);
      render();
    } catch (e) { toast(e.message || 'Update failed.'); }
    return;
  }
  if (a === 'save-book-note') {
    const itemId = el.dataset.itemId;
    const inp = document.getElementById(`bnote-${itemId}`);
    const personal_notes = inp ? inp.value.trim() : '';
    try {
      const res = await api.saveBookItemProgress(itemId, { personal_notes });
      state.booksData.item_progress[itemId] = res.progress;
      toast('Chapter note saved');
      render();
    } catch (e) { toast(e.message || 'Note save failed.'); }
    return;
  }
  if (a === 'confirm-add-mapping') {
    const itemId = el.dataset.itemId;
    const topicId = el.dataset.topicId;
    const kind = document.getElementById('map-coverage-kind')?.value || 'full';
    try {
      await api.saveMapping(itemId, { syllabus_topic_id: topicId, coverage_kind: kind, match_status: 'manual' });
      state.bookModal = null;
      await reloadBooks();
      toast('Syllabus topic linked!');
      render();
    } catch (e) { toast(e.message || 'Could not link topic.'); }
    return;
  }
  if (a === 'delete-mapping') {
    try {
      await api.deleteMapping(el.dataset.mappingId);
      await reloadBooks();
      toast('Link removed');
      render();
    } catch (e) { toast(e.message || 'Could not remove link.'); }
    return;
  }
  if (a === 'confirm-import-book') {
    await submitBookImport(el.dataset.bookId, state, reloadBooks, render);
    return;
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.id === 'book-import-file') {
    await handleSpreadsheetFileSelected(el.files?.[0], el.dataset.bookId, state, ALL_TOPICS_LIST, render);
    return;
  }
  const a = el.dataset?.action;
  if (a === 'set-book-confidence') {
    try {
      const res = await api.saveBookItemProgress(el.dataset.itemId, { confidence: el.value });
      state.booksData.item_progress[el.dataset.itemId] = res.progress;
      render();
    } catch (e) { toast(e.message || 'Could not update confidence.'); }
  } else if (a === 'set-book-date') {
    try {
      const res = await api.saveBookItemProgress(el.dataset.itemId, { last_studied_date: el.value });
      state.booksData.item_progress[el.dataset.itemId] = res.progress;
      render();
    } catch (e) { toast(e.message || 'Could not update date.'); }
  }
});

let mapSearchTimer = null;
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'map-topic-search') {
    state.mappingSearch = ev.target.value;
    clearTimeout(mapSearchTimer);
    mapSearchTimer = setTimeout(() => {
      const pos = ev.target.selectionStart;
      renderModal();
      const next = document.getElementById('map-topic-search');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }, 100);
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  if (form.id === 'book-form') {
    ev.preventDefault();
    const fd = new FormData(form);
    const payload = {
      title: String(fd.get('title') || '').trim(),
      author: String(fd.get('author') || '').trim(),
      subject: String(fd.get('subject') || 'Polity'),
      subtitle: String(fd.get('subtitle') || '').trim(),
    };
    if (form.dataset.mode === 'edit') payload.status = String(fd.get('status') || 'active');
    try {
      if (form.dataset.mode === 'edit') await api.updateBook(form.dataset.bookId, payload);
      else await api.createBook(payload);
      state.bookModal = null;
      await reloadBooks();
      toast(form.dataset.mode === 'edit' ? 'Book updated' : 'Book added!');
      render();
    } catch (e) { toast(e.message || 'Could not save book.'); }
  } else if (form.id === 'section-form') {
    ev.preventDefault();
    const fd = new FormData(form);
    try {
      await api.createBookSection(form.dataset.bookId, {
        code: String(fd.get('code') || '').trim(),
        title: String(fd.get('title') || '').trim(),
        checkpoint_text: String(fd.get('checkpoint_text') || '').trim(),
      });
      state.bookModal = null;
      await reloadBooks();
      toast('Section added');
      render();
    } catch (e) { toast(e.message || 'Could not add section.'); }
  } else if (form.id === 'chapter-form') {
    ev.preventDefault();
    const fd = new FormData(form);
    const mode = form.dataset.mode;
    const payload = {
      title: String(fd.get('title') || '').trim(),
      exam_note: String(fd.get('exam_note') || '').trim(),
    };
    if (fd.has('section_id')) payload.section_id = String(fd.get('section_id') || '') || null;
    try {
      if (mode === 'rename-chapter') await api.updateBookItem(form.dataset.itemId, payload);
      else {
        if (mode === 'add-subtopic') payload.parent_item_id = form.dataset.parentId;
        await api.createBookItem(form.dataset.bookId, payload);
      }
      state.bookModal = null;
      await reloadBooks();
      toast(mode === 'rename-chapter' ? 'Saved (all mappings & history kept!)' : 'Added!');
      render();
    } catch (e) { toast(e.message || 'Could not save.'); }
  } else if (form.id === 'rev-settings-form') {
    ev.preventDefault();
    const raw = String(new FormData(form).get('intervals') || '');
    const intervals = raw.split(/[\s,]+/).map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 365);
    try {
      const res = await api.saveRevisionSettings(intervals);
      state.booksData.revision_intervals = res.revision_intervals;
      state.bookModal = null;
      toast('Revision intervals updated');
      render();
    } catch (e) { toast(e.message || 'Invalid intervals.'); }
  }
});

// Boot
loadBootstrap();
