const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('token');
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  const text = await res.text();
  if (!res.ok) throw new Error(text || 'Request failed');
  return text;
}

export async function login(email, password) {
  const data = await apiFetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data;
}

export async function register(email, name, password) {
  const data = await apiFetch('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name, password }),
  });
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data;
}

export function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export function getCurrentUser() {
  const user = localStorage.getItem('user');
  return user ? JSON.parse(user) : null;
}

export async function refreshCurrentUser() {
  const data = await apiFetch('/auth/me', { headers: authHeaders() });
  localStorage.setItem('user', JSON.stringify(data.user));
  return data.user;
}

export function isAuthenticated() {
  return !!getToken();
}

export async function getRubrics() {
  const data = await apiFetch('/rubrics', { headers: authHeaders() });
  return data.rubrics;
}

export async function getRubric(id) {
  return apiFetch(`/rubrics/${id}`, { headers: authHeaders() });
}

export async function createRubric(payload) {
  return apiFetch('/rubrics', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateRubric(id, payload) {
  return apiFetch(`/rubrics/${id}`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function duplicateRubric(id) {
  return apiFetch(`/rubrics/${id}/duplicate`, {
    method: 'POST',
    headers: authHeaders(),
  });
}

export async function deleteRubric(id) {
  return apiFetch(`/rubrics/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export async function uploadSubmission(file, rubricId, studentIdentifier) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('rubricId', rubricId);
  if (studentIdentifier) formData.append('studentIdentifier', studentIdentifier);

  const res = await fetch(`${API_BASE}/submissions`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}

export async function uploadSubmissionBatch(files, rubricId, studentIdentifierPrefix) {
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file));
  formData.append('rubricId', rubricId);
  if (studentIdentifierPrefix) formData.append('studentIdentifierPrefix', studentIdentifierPrefix);

  const res = await fetch(`${API_BASE}/submissions/batch`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Batch upload failed');
  return data;
}

export async function triggerScoring(submissionId) {
  return apiFetch(`/submissions/${submissionId}/score`, {
    method: 'POST',
    headers: authHeaders(),
  });
}

export async function retryScoring(submissionId) {
  return apiFetch(`/submissions/${submissionId}/score/retry`, {
    method: 'POST',
    headers: authHeaders(),
  });
}

export async function getLatestScoringJob(submissionId) {
  return apiFetch(`/submissions/${submissionId}/score-job`, { headers: authHeaders() });
}

export async function getScoringJob(jobId) {
  return apiFetch(`/submissions/jobs/${jobId}`, { headers: authHeaders() });
}

export async function getSubmissions() {
  const data = await apiFetch('/submissions', { headers: authHeaders() });
  return data.submissions;
}

export async function getSubmission(id) {
  return apiFetch(`/submissions/${id}`, { headers: authHeaders() });
}

export async function overrideScore(submissionId, scoreId, newScore, justification) {
  return apiFetch(`/submissions/${submissionId}/scores/${scoreId}/override`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ newScore, justification }),
  });
}

export async function deleteSubmission(id) {
  return apiFetch(`/submissions/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export async function exportReport(submissionId, format = 'json') {
  const res = await fetch(`${API_BASE}/reports/${submissionId}/export?format=${format}`, {
    headers: authHeaders(),
  });
  if (format === 'csv') {
    const text = await res.text();
    // Trigger download
    const blob = new Blob([text], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${submissionId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Export failed');
  return data;
}

export async function adminGetUsers(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/admin/users${query ? `?${query}` : ''}`, { headers: authHeaders() });
}

export async function adminUpdateUserRole(userId, role) {
  return apiFetch(`/admin/users/${userId}/role`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
}

export async function adminGetSubmissions(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/admin/submissions${query ? `?${query}` : ''}`, { headers: authHeaders() });
}

export async function adminGetSubmission(id) {
  return apiFetch(`/admin/submissions/${id}`, { headers: authHeaders() });
}

export async function adminGetGrades(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/admin/grades${query ? `?${query}` : ''}`, { headers: authHeaders() });
}

export async function adminGetOverrides(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/admin/overrides${query ? `?${query}` : ''}`, { headers: authHeaders() });
}

export async function adminGetAuditLogs(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/admin/audit-logs${query ? `?${query}` : ''}`, { headers: authHeaders() });
}
