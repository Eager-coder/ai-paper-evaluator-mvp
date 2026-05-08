const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('token');
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function login(email, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Login failed');
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data;
}

export async function register(email, name, password) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration failed');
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

export function isAuthenticated() {
  return !!getToken();
}

export async function getRubrics() {
  const res = await fetch(`${API_BASE}/rubrics`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch rubrics');
  return data.rubrics;
}

export async function getRubric(id) {
  const res = await fetch(`${API_BASE}/rubrics/${id}`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch rubric');
  return data;
}

export async function createRubric(payload) {
  const res = await fetch(`${API_BASE}/rubrics`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create rubric');
  return data;
}

export async function updateRubric(id, payload) {
  const res = await fetch(`${API_BASE}/rubrics/${id}`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update rubric');
  return data;
}

export async function duplicateRubric(id) {
  const res = await fetch(`${API_BASE}/rubrics/${id}/duplicate`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to duplicate rubric');
  return data;
}

export async function deleteRubric(id) {
  const res = await fetch(`${API_BASE}/rubrics/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to delete rubric');
  return data;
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
  const res = await fetch(`${API_BASE}/submissions/${submissionId}/score`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Scoring failed');
  return data;
}

export async function getSubmissions() {
  const res = await fetch(`${API_BASE}/submissions`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch submissions');
  return data.submissions;
}

export async function getSubmission(id) {
  const res = await fetch(`${API_BASE}/submissions/${id}`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch submission');
  return data;
}

export async function overrideScore(submissionId, scoreId, newScore, justification) {
  const res = await fetch(`${API_BASE}/submissions/${submissionId}/scores/${scoreId}/override`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ newScore, justification }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Override failed');
  return data;
}

export async function deleteSubmission(id) {
  const res = await fetch(`${API_BASE}/submissions/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Delete failed');
  return data;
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
