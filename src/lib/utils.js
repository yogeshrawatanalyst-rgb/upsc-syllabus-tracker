export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysSince(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const then = new Date(`${dateStr}T00:00:00`);
  const now = new Date(`${todayISO()}T00:00:00`);
  return Math.floor((now - then) / 86400000);
}

export function pct(done, total) {
  if (!total) return 0;
  return Math.round((done / total) * 1000) / 10;
}

export function formatDuration(hours) {
  if (hours == null || !Number.isFinite(hours)) return '—';
  if (hours < 24) return `${Math.max(0.1, Math.round(hours * 10) / 10)}h`;
  const days = Math.floor(hours / 24);
  const remH = Math.round(hours % 24);
  return remH ? `${days}d ${remH}h` : `${days}d`;
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
}

export function tagClass(exam) {
  if (exam === 'P') return 'tag-p';
  if (exam === 'M') return 'tag-m';
  return 'tag-pm';
}

export function tagAdminClass(exam) {
  if (exam === 'P') return 'is-p';
  if (exam === 'M') return 'is-m';
  return 'is-pm';
}

export function toast(message, durationMs = 2600) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}
