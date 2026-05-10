const request = require('supertest');
const app = require('../backend/server');
const { stopQueueWorker } = require('../backend/services/jobQueue');

function uniqueEmail(prefix = 'user') {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`;
}

async function login(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res;
}

async function waitForSubmissionStatus(token, submissionId, expectedStatus, attempts = 12) {
  for (let i = 0; i < attempts; i += 1) {
    const detail = await request(app)
      .get(`/api/submissions/${submissionId}`)
      .set('Authorization', `Bearer ${token}`);

    if (detail.statusCode === 200 && detail.body.submission?.status === expectedStatus) {
      return detail.body;
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  throw new Error(`Submission ${submissionId} did not reach ${expectedStatus}`);
}

describe('API integration tests', () => {
  let instructorToken;
  let adminToken;
  let viewerToken;

  beforeAll(async () => {
    const instructor = await login('instructor@demo.com', 'demo123');
    const admin = await login('admin@demo.com', 'admin123');
    const viewer = await login('viewer@demo.com', 'viewer123');

    instructorToken = instructor.body.token;
    adminToken = admin.body.token;
    viewerToken = viewer.body.token;
  });

  afterAll(() => {
    stopQueueWorker();
  });

  test('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('POST /api/auth/register validates missing fields', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'missing-fields@example.com' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/required/i);
  });

  test('seeded logins work for admin/instructor/viewer', async () => {
    expect(instructorToken).toBeTruthy();
    expect(adminToken).toBeTruthy();
    expect(viewerToken).toBeTruthy();
  });

  test('GET /api/submissions without auth returns 401', async () => {
    const res = await request(app).get('/api/submissions');
    expect(res.statusCode).toBe(401);
  });

  test('VIEWER cannot upload submissions', async () => {
    const rubricRes = await request(app)
      .get('/api/rubrics')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(rubricRes.statusCode).toBe(200);
    expect(rubricRes.body.rubrics.length).toBeGreaterThan(0);

    const rubricId = rubricRes.body.rubrics[0].id;
    const uploadRes = await request(app)
      .post('/api/submissions')
      .set('Authorization', `Bearer ${viewerToken}`)
      .field('rubricId', rubricId)
      .attach('file', Buffer.from('This is a viewer upload attempt and should not be allowed by RBAC policy.'), 'blocked.txt');

    expect([403, 404]).toContain(uploadRes.statusCode);
  });

  test('admin can create and role-update users', async () => {
    const createRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: uniqueEmail('created-by-admin'),
        name: 'New Reviewer',
        password: 'password123',
        role: 'VIEWER',
      });

    expect(createRes.statusCode).toBe(201);
    const userId = createRes.body.id;

    const promoteRes = await request(app)
      .patch(`/api/admin/users/${userId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'INSTRUCTOR' });

    expect(promoteRes.statusCode).toBe(200);
    expect(promoteRes.body.role).toBe('INSTRUCTOR');
  });

  test('cannot demote the last admin', async () => {
    const usersRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);

    const admin = usersRes.body.users.find((u) => u.role === 'ADMIN');
    const demoteRes = await request(app)
      .patch(`/api/admin/users/${admin.id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'INSTRUCTOR' });

    expect(demoteRes.statusCode).toBe(400);
  });

  test('queue scoring flow works with status/job endpoints', async () => {
    const rubricRes = await request(app)
      .get('/api/rubrics')
      .set('Authorization', `Bearer ${instructorToken}`);
    const rubricId = rubricRes.body.rubrics[0].id;

    const uploadRes = await request(app)
      .post('/api/submissions')
      .set('Authorization', `Bearer ${instructorToken}`)
      .field('rubricId', rubricId)
      .field('studentIdentifier', 'TEST001')
      .attach('file', Buffer.from('This paper has enough content for extraction and scoring. It contains argumentation, evidence, and structure. Therefore, it should be graded successfully. In conclusion, async queue should process it.'), 'queue-paper.txt');

    expect(uploadRes.statusCode).toBe(201);
    const submissionId = uploadRes.body.submissionId;

    const enqueueRes = await request(app)
      .post(`/api/submissions/${submissionId}/score`)
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(enqueueRes.statusCode).toBe(202);
    expect(enqueueRes.body.job.status).toBe('PENDING');

    const statusRes = await request(app)
      .get(`/api/submissions/${submissionId}/score-job`)
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(statusRes.statusCode).toBe(200);

    const scored = await waitForSubmissionStatus(instructorToken, submissionId, 'SCORED');
    expect(scored.scores.length).toBeGreaterThan(0);
  });

  test('override history and admin audit access work', async () => {
    const listRes = await request(app)
      .get('/api/submissions')
      .set('Authorization', `Bearer ${instructorToken}`);
    const target = listRes.body.submissions[0];

    const detailRes = await request(app)
      .get(`/api/submissions/${target.id}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    const score = detailRes.body.scores[0];
    const overrideRes = await request(app)
      .patch(`/api/submissions/${target.id}/scores/${score.id}/override`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ newScore: Math.max(0, score.final_score - 1), justification: 'Manual calibration in review.' });

    expect(overrideRes.statusCode).toBe(200);

    const adminSubmission = await request(app)
      .get(`/api/admin/submissions/${target.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminSubmission.statusCode).toBe(200);
    expect(adminSubmission.body.overrides.length).toBeGreaterThan(0);

    const logsRes = await request(app)
      .get('/api/admin/audit-logs?action=SCORE_OVERRIDE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.statusCode).toBe(200);
    expect(Array.isArray(logsRes.body.logs)).toBe(true);
    expect(logsRes.body.logs.length).toBeGreaterThan(0);
  });

  test('instructor cannot access admin routes', async () => {
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.statusCode).toBe(403);
  });

  test('rubric CRUD still works for instructor', async () => {
    const registerRes = await request(app)
      .post('/api/auth/register')
      .send({ email: uniqueEmail('rubric'), name: 'Rubric Owner', password: 'password123' });

    expect(registerRes.statusCode).toBe(201);
    const token = registerRes.body.token;
    const auth = { Authorization: `Bearer ${token}` };

    const createRes = await request(app)
      .post('/api/rubrics')
      .set(auth)
      .send({
        name: 'Custom Rubric A',
        description: 'Custom rubric for testing',
        criteria: [
          { name: 'Thesis', description: 'Clear thesis', maxScore: 10, sortOrder: 1 },
          { name: 'Evidence', description: 'Uses evidence', maxScore: 10, sortOrder: 2 },
        ],
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.rubricId).toBeTruthy();
    const rubricId = createRes.body.rubricId;

    const getRes = await request(app).get(`/api/rubrics/${rubricId}`).set(auth);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.criteria.length).toBe(2);

    const updateRes = await request(app)
      .put(`/api/rubrics/${rubricId}`)
      .set(auth)
      .send({
        name: 'Custom Rubric A v2',
        description: 'Updated',
        criteria: [
          { name: 'Thesis Quality', description: 'Improved title', maxScore: 15, sortOrder: 1 },
        ],
      });
    expect(updateRes.statusCode).toBe(200);

    const duplicateRes = await request(app)
      .post(`/api/rubrics/${rubricId}/duplicate`)
      .set(auth)
      .send({});
    expect(duplicateRes.statusCode).toBe(201);

    const deleteRes = await request(app)
      .delete(`/api/rubrics/${rubricId}`)
      .set(auth);
    expect(deleteRes.statusCode).toBe(200);
  });
});
