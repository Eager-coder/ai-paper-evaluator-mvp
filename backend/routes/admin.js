const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { db, logAudit } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken, requireRole('ADMIN'));

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit || '20', 10)));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

// GET /api/admin/users
router.get('/users', (req, res) => {
  const { role, search } = req.query;
  const { page, limit, offset } = parsePagination(req.query);
  const where = [];
  const args = [];

  if (role) {
    where.push('u.role = ?');
    args.push(role);
  }
  if (search) {
    where.push('(u.email LIKE ? OR u.name LIKE ?)');
    args.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const users = db.prepare(`
    SELECT u.id, u.email, u.name, u.role, u.created_at,
      (SELECT COUNT(*) FROM submissions s WHERE s.user_id = u.id) AS submissions_count,
      (SELECT COUNT(*) FROM audit_logs a WHERE a.user_id = u.id) AS events_count,
      (SELECT MAX(a.created_at) FROM audit_logs a WHERE a.user_id = u.id) AS last_activity
    FROM users u
    ${whereSql}
    ORDER BY u.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...args, limit, offset);

  const total = db.prepare(`SELECT COUNT(*) AS count FROM users u ${whereSql}`).get(...args).count;
  res.json({ users, pagination: { page, limit, total } });
});

// POST /api/admin/users
router.post('/users', (req, res) => {
  const { email, name, password, role = 'INSTRUCTOR' } = req.body;

  if (!email || !name || !password) {
    return res.status(400).json({ error: 'email, name and password are required' });
  }
  if (!['ADMIN', 'INSTRUCTOR', 'VIEWER'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Email already in use' });
  }

  const id = uuidv4();
  const hash = bcrypt.hashSync(password, bcrypt.genSaltSync(10));
  db.prepare('INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
    id,
    email,
    name,
    hash,
    role
  );

  logAudit('USER_CREATED_BY_ADMIN', 'USER', id, req.user.id, { email, role });
  return res.status(201).json({ id, email, name, role });
});

// PATCH /api/admin/users/:id/role
router.patch('/users/:id/role', (req, res) => {
  const { role } = req.body;
  if (!['ADMIN', 'INSTRUCTOR', 'VIEWER'].includes(role)) {
    return res.status(400).json({ error: 'Role must be ADMIN, INSTRUCTOR, or VIEWER' });
  }

  const user = db.prepare('SELECT id, role, email, name FROM users WHERE id = ?').get(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  if (user.role === 'ADMIN' && role !== 'ADMIN') {
    const adminCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN'").get().count;
    if (adminCount <= 1) {
      return res.status(400).json({ error: 'Cannot demote the last admin' });
    }
  }

  db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(role, user.id);

  logAudit('USER_ROLE_UPDATED', 'USER', user.id, req.user.id, {
    fromRole: user.role,
    toRole: role,
    targetEmail: user.email,
  });

  res.json({ id: user.id, role });
});

// GET /api/admin/submissions
router.get('/submissions', (req, res) => {
  const { status, userId, rubricId } = req.query;
  const { page, limit, offset } = parsePagination(req.query);
  const where = [];
  const args = [];

  if (status) {
    where.push('s.status = ?');
    args.push(status);
  }
  if (userId) {
    where.push('s.user_id = ?');
    args.push(userId);
  }
  if (rubricId) {
    where.push('s.rubric_id = ?');
    args.push(rubricId);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const submissions = db.prepare(`
    SELECT s.*, u.name AS instructor_name, u.email AS instructor_email, r.name AS rubric_name,
      (SELECT SUM(sc.final_score) FROM scores sc WHERE sc.submission_id = s.id) AS total_score,
      (SELECT SUM(c.max_score) FROM criteria c WHERE c.rubric_id = s.rubric_id) AS max_total_score,
      (SELECT COUNT(*) FROM overrides o JOIN scores sc2 ON sc2.id = o.score_id WHERE sc2.submission_id = s.id) AS override_count
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    JOIN rubrics r ON r.id = s.rubric_id
    ${whereSql}
    ORDER BY s.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...args, limit, offset);

  const total = db.prepare(`SELECT COUNT(*) AS count FROM submissions s ${whereSql}`).get(...args).count;
  res.json({ submissions, pagination: { page, limit, total } });
});

// GET /api/admin/submissions/:id
router.get('/submissions/:id', (req, res) => {
  const submission = db.prepare(`
    SELECT s.*, u.name AS instructor_name, u.email AS instructor_email, r.name AS rubric_name
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    JOIN rubrics r ON r.id = s.rubric_id
    WHERE s.id = ?
  `).get(req.params.id);

  if (!submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  const scores = db.prepare(`
    SELECT sc.*, c.name AS criterion_name, c.max_score
    FROM scores sc
    JOIN criteria c ON c.id = sc.criterion_id
    WHERE sc.submission_id = ?
    ORDER BY c.sort_order
  `).all(submission.id);

  const overrides = db.prepare(`
    SELECT o.*, u.name AS overridden_by_name, u.email AS overridden_by_email
    FROM overrides o
    JOIN scores sc ON sc.id = o.score_id
    JOIN users u ON u.id = o.overridden_by
    WHERE sc.submission_id = ?
    ORDER BY o.created_at DESC
  `).all(submission.id);

  res.json({
    submission,
    scores,
    overrides,
    totalScore: scores.reduce((sum, score) => sum + score.final_score, 0),
    maxTotalScore: scores.reduce((sum, score) => sum + score.max_score, 0),
  });
});

// GET /api/admin/grades
router.get('/grades', (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const rows = db.prepare(`
    SELECT sc.id, sc.ai_score, sc.final_score, sc.confidence, sc.created_at,
      c.name AS criterion_name, c.max_score,
      s.id AS submission_id, s.file_name,
      u.name AS instructor_name, u.email AS instructor_email
    FROM scores sc
    JOIN criteria c ON c.id = sc.criterion_id
    JOIN submissions s ON s.id = sc.submission_id
    JOIN users u ON u.id = s.user_id
    ORDER BY sc.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset);

  const total = db.prepare('SELECT COUNT(*) AS count FROM scores').get().count;
  res.json({ grades: rows, pagination: { page, limit, total } });
});

// GET /api/admin/overrides
router.get('/overrides', (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const rows = db.prepare(`
    SELECT o.*, u.name AS overridden_by_name, u.email AS overridden_by_email,
      s.id AS submission_id, s.file_name, c.name AS criterion_name
    FROM overrides o
    JOIN users u ON u.id = o.overridden_by
    JOIN scores sc ON sc.id = o.score_id
    JOIN submissions s ON s.id = sc.submission_id
    JOIN criteria c ON c.id = sc.criterion_id
    ORDER BY o.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset);

  const total = db.prepare('SELECT COUNT(*) AS count FROM overrides').get().count;
  res.json({ overrides: rows, pagination: { page, limit, total } });
});

// GET /api/admin/audit-logs
router.get('/audit-logs', (req, res) => {
  const { action, entityType, userId, from, to } = req.query;
  const { page, limit, offset } = parsePagination(req.query);
  const where = [];
  const args = [];

  if (action) {
    where.push('a.action = ?');
    args.push(action);
  }
  if (entityType) {
    where.push('a.entity_type = ?');
    args.push(entityType);
  }
  if (userId) {
    where.push('a.user_id = ?');
    args.push(userId);
  }
  if (from) {
    where.push('a.created_at >= ?');
    args.push(from);
  }
  if (to) {
    where.push('a.created_at <= ?');
    args.push(to);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const logs = db.prepare(`
    SELECT a.*, u.name AS actor_name, u.email AS actor_email
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.user_id
    ${whereSql}
    ORDER BY a.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...args, limit, offset);

  const total = db.prepare(`SELECT COUNT(*) AS count FROM audit_logs a ${whereSql}`).get(...args).count;
  const parsed = logs.map((row) => ({
    ...row,
    details: row.details ? JSON.parse(row.details) : null,
  }));

  res.json({ logs: parsed, pagination: { page, limit, total } });
});

module.exports = router;
