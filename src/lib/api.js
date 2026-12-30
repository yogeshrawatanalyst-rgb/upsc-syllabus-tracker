async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json();
  }
  if (!res.ok) {
    const msg = data?.error || `Request failed (${res.status})`;
    const e = new Error(msg);
    e.status = res.status;
    throw e;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
  bootstrap: () => request('/api/bootstrap'),
  setOptional: (optional_subject_id) =>
    request('/api/user/optional', { method: 'PUT', body: JSON.stringify({ optional_subject_id }) }),
  saveProgress: (topicId, payload) =>
    request(`/api/progress/${encodeURIComponent(topicId)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  bulkProgress: (topic_ids, done) =>
    request('/api/progress/bulk', { method: 'POST', body: JSON.stringify({ topic_ids, done }) }),
  leaderboard: () => request('/api/leaderboard'),
  adminSetExam: (topicId, exam, reason = '') =>
    request(`/api/admin/topics/${encodeURIComponent(topicId)}/exam`, {
      method: 'PUT',
      body: JSON.stringify({ exam, reason }),
    }),
  adminBulkExam: (topic_ids, exam, reason = '') =>
    request('/api/admin/topics/bulk-exam', {
      method: 'POST',
      body: JSON.stringify({ topic_ids, exam, reason }),
    }),
  adminOverrides: () => request('/api/admin/overrides'),
  adminStats: () => request('/api/admin/stats'),
};
