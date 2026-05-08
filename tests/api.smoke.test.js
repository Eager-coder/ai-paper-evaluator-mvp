const request = require('supertest');
const app = require('../backend/server');

function uniqueEmail() {
  return `rubric-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`;
}

describe('API smoke tests', () => {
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

  test('POST /api/auth/login works for demo account', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'instructor@demo.com', password: 'demo123' });

    expect(res.statusCode).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('instructor@demo.com');
  });

  test('GET /api/submissions without auth returns 401', async () => {
    const res = await request(app).get('/api/submissions');
    expect(res.statusCode).toBe(401);
  });

  test('POST /api/submissions/batch without auth returns 401', async () => {
    const res = await request(app).post('/api/submissions/batch');
    expect(res.statusCode).toBe(401);
  });

  test('POST /api/submissions/batch uploads multiple files with auth', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'instructor@demo.com', password: 'demo123' });
    expect(loginRes.statusCode).toBe(200);

    const token = loginRes.body.token;
    const rubricRes = await request(app)
      .get('/api/rubrics')
      .set('Authorization', `Bearer ${token}`);
    expect(rubricRes.statusCode).toBe(200);
    expect(rubricRes.body.rubrics.length).toBeGreaterThan(0);

    const rubricId = rubricRes.body.rubrics[0].id;
    const batchRes = await request(app)
      .post('/api/submissions/batch')
      .set('Authorization', `Bearer ${token}`)
      .field('rubricId', rubricId)
      .attach('files', Buffer.from('First paper text with enough words to pass extraction threshold.'), 'paper-1.txt')
      .attach('files', Buffer.from('Second paper text with enough words to pass extraction threshold as well.'), 'paper-2.txt');

    expect(batchRes.statusCode).toBe(201);
    expect(batchRes.body.uploadedCount).toBe(2);
    expect(batchRes.body.failedCount).toBe(0);
    expect(Array.isArray(batchRes.body.submissions)).toBe(true);
  });

  test('rubric CRUD happy path: create, read, update, duplicate, delete', async () => {
    const registerRes = await request(app)
      .post('/api/auth/register')
      .send({ email: uniqueEmail(), name: 'Rubric Owner', password: 'password123' });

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
