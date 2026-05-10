const Database = require('better-sqlite3');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'evaluator.db');
const UPLOADS_DIR = path.join(__dirname, '..', 'data', 'uploads');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function resetDevelopmentState() {
  db.exec(`
    DROP TABLE IF EXISTS scoring_jobs;
    DROP TABLE IF EXISTS audit_logs;
    DROP TABLE IF EXISTS overrides;
    DROP TABLE IF EXISTS scores;
    DROP TABLE IF EXISTS submissions;
    DROP TABLE IF EXISTS criteria;
    DROP TABLE IF EXISTS rubrics;
    DROP TABLE IF EXISTS users;
  `);

  if (fs.existsSync(UPLOADS_DIR)) {
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      fs.rmSync(path.join(UPLOADS_DIR, file), { force: true });
    }
  } else {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function initializeDatabase() {
  resetDevelopmentState();

  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'INSTRUCTOR' CHECK(role IN ('ADMIN', 'INSTRUCTOR', 'VIEWER')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE rubrics (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE criteria (
      id TEXT PRIMARY KEY,
      rubric_id TEXT NOT NULL REFERENCES rubrics(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      max_score INTEGER NOT NULL DEFAULT 10,
      weight REAL NOT NULL DEFAULT 1.0,
      prompt_hint TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      rubric_id TEXT NOT NULL REFERENCES rubrics(id),
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      extracted_text TEXT,
      status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK(status IN ('UPLOADED', 'QUEUED', 'PROCESSING', 'SCORED', 'FAILED')),
      last_error TEXT,
      student_identifier TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE scores (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      criterion_id TEXT NOT NULL REFERENCES criteria(id),
      ai_score INTEGER NOT NULL,
      final_score INTEGER NOT NULL,
      evidence TEXT,
      feedback TEXT,
      confidence REAL DEFAULT 0.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE overrides (
      id TEXT PRIMARY KEY,
      score_id TEXT NOT NULL REFERENCES scores(id) ON DELETE CASCADE,
      previous_score INTEGER NOT NULL,
      new_score INTEGER NOT NULL,
      justification TEXT NOT NULL,
      overridden_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      user_id TEXT REFERENCES users(id),
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE scoring_jobs (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      requested_by TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('PENDING', 'RUNNING', 'FAILED', 'COMPLETED')),
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_error TEXT,
      run_at TEXT NOT NULL DEFAULT (datetime('now')),
      locked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX idx_users_role ON users(role);
    CREATE INDEX idx_submissions_user_created ON submissions(user_id, created_at DESC);
    CREATE INDEX idx_submissions_status_created ON submissions(status, created_at DESC);
    CREATE INDEX idx_scores_submission ON scores(submission_id);
    CREATE INDEX idx_overrides_score_created ON overrides(score_id, created_at DESC);
    CREATE INDEX idx_audit_action_created ON audit_logs(action, created_at DESC);
    CREATE INDEX idx_audit_user_created ON audit_logs(user_id, created_at DESC);
    CREATE INDEX idx_jobs_status_run_at ON scoring_jobs(status, run_at);
    CREATE INDEX idx_jobs_submission_created ON scoring_jobs(submission_id, created_at DESC);
  `);

  seedDefaultData();
}

function seedDefaultData() {
  const adminId = uuidv4();
  const instructorId = uuidv4();
  const viewerId = uuidv4();
  const salt = bcrypt.genSaltSync(10);

  db.prepare(`INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)`).run(
    adminId,
    'admin@demo.com',
    'System Admin',
    bcrypt.hashSync('admin123', salt),
    'ADMIN'
  );

  db.prepare(`INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)`).run(
    instructorId,
    'instructor@demo.com',
    'Dr. Demo Instructor',
    bcrypt.hashSync('demo123', salt),
    'INSTRUCTOR'
  );

  db.prepare(`INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)`).run(
    viewerId,
    'viewer@demo.com',
    'Read Only Reviewer',
    bcrypt.hashSync('viewer123', salt),
    'VIEWER'
  );

  const rubricId = uuidv4();

  db.prepare(`INSERT INTO rubrics (id, name, description) VALUES (?, ?, ?)`).run(
    rubricId,
    'Academic Essay Rubric',
    'Standard rubric for evaluating academic essays on thesis clarity, argumentation, evidence use, structure, and language.'
  );

  const criteria = [
    { name: 'Thesis Clarity', description: 'The paper presents a clear, focused, and arguable thesis statement.', maxScore: 10, hint: 'Look for a clear thesis statement, usually in the introduction.', order: 1 },
    { name: 'Argumentation & Analysis', description: 'Arguments are logical, well-developed, and supported by reasoning.', maxScore: 10, hint: 'Evaluate the logical flow of arguments and depth of analysis.', order: 2 },
    { name: 'Use of Evidence', description: 'Claims are supported by relevant evidence, examples, or citations.', maxScore: 10, hint: 'Check for citations, data, examples, and how well they support claims.', order: 3 },
    { name: 'Structure & Organization', description: 'The paper follows a clear structure with logical paragraph transitions.', maxScore: 10, hint: 'Evaluate introduction, body paragraph structure, transitions, and conclusion.', order: 4 },
    { name: 'Language & Grammar', description: 'Writing is clear, concise, and free of significant grammatical errors.', maxScore: 10, hint: 'Check for grammar, spelling, sentence variety, and academic tone.', order: 5 },
  ];

  const insertCriterion = db.prepare(
    `INSERT INTO criteria (id, rubric_id, name, description, max_score, prompt_hint, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const c of criteria) {
    insertCriterion.run(uuidv4(), rubricId, c.name, c.description, c.maxScore, c.hint, c.order);
  }

  logAudit('SYSTEM_BOOTSTRAP', 'SYSTEM', 'bootstrap', adminId, {
    adminEmail: 'admin@demo.com',
    instructorEmail: 'instructor@demo.com',
    viewerEmail: 'viewer@demo.com',
    rubricId,
  });
}

function logAudit(action, entityType, entityId, userId, details = null) {
  db.prepare(
    'INSERT INTO audit_logs (id, action, entity_type, entity_id, user_id, details) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    uuidv4(),
    action,
    entityType || null,
    entityId || null,
    userId || null,
    details ? JSON.stringify(details) : null
  );
}

module.exports = { db, initializeDatabase, logAudit };
