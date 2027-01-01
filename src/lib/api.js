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

  // Books & Resources module
  booksBundle: () => request('/api/books/bundle'),
  createBook: (payload) => request('/api/books', { method: 'POST', body: JSON.stringify(payload) }),
  updateBook: (bookId, payload) => request(`/api/books/${encodeURIComponent(bookId)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteBook: (bookId) => request(`/api/books/${encodeURIComponent(bookId)}`, { method: 'DELETE' }),
  createBookSection: (bookId, payload) => request(`/api/books/${encodeURIComponent(bookId)}/sections`, { method: 'POST', body: JSON.stringify(payload) }),
  createBookItem: (bookId, payload) => request(`/api/books/${encodeURIComponent(bookId)}/items`, { method: 'POST', body: JSON.stringify(payload) }),
  updateBookItem: (itemId, payload) => request(`/api/books/items/${encodeURIComponent(itemId)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteBookItem: (itemId) => request(`/api/books/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  reorderBookItems: (bookId, ordered_ids) => request(`/api/books/${encodeURIComponent(bookId)}/reorder`, { method: 'POST', body: JSON.stringify({ ordered_ids }) }),
  saveBookItemProgress: (itemId, payload) => request(`/api/books/items/${encodeURIComponent(itemId)}/progress`, { method: 'PUT', body: JSON.stringify(payload) }),
  saveMapping: (itemId, payload) => request(`/api/books/items/${encodeURIComponent(itemId)}/mappings`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteMapping: (mappingId) => request(`/api/books/mappings/${encodeURIComponent(mappingId)}`, { method: 'DELETE' }),
  importBookChapters: (bookId, payload) => request(`/api/books/${encodeURIComponent(bookId)}/import`, { method: 'POST', body: JSON.stringify(payload) }),
  saveRevisionSettings: (intervals) => request('/api/revisions/settings', { method: 'PUT', body: JSON.stringify({ intervals }) }),
};
