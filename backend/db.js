const Database = require('better-sqlite3');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, '..', 'data', 'evaluator.db');

// Ensure data directory exists
const fs = require('fs');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'INSTRUCTOR' CHECK(role IN ('ADMIN', 'INSTRUCTOR', 'VIEWER')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rubrics (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS criteria (
      id TEXT PRIMARY KEY,
      rubric_id TEXT NOT NULL REFERENCES rubrics(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      max_score INTEGER NOT NULL DEFAULT 10,
      weight REAL NOT NULL DEFAULT 1.0,
      prompt_hint TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      rubric_id TEXT NOT NULL REFERENCES rubrics(id),
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      extracted_text TEXT,
      status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK(status IN ('UPLOADED', 'QUEUED', 'PROCESSING', 'SCORED', 'FAILED')),
      student_identifier TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scores (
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

    CREATE TABLE IF NOT EXISTS overrides (
      id TEXT PRIMARY KEY,
      score_id TEXT NOT NULL REFERENCES scores(id),
      previous_score INTEGER NOT NULL,
      new_score INTEGER NOT NULL,
      justification TEXT NOT NULL,
      overridden_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      user_id TEXT REFERENCES users(id),
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed default rubric if none exists
  const rubricCount = db.prepare('SELECT COUNT(*) as count FROM rubrics').get();
  if (rubricCount.count === 0) {
    seedDefaultData();
  }
}

function seedDefaultData() {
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

  // Create a demo instructor account (password: demo123)
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync('demo123', salt);
  db.prepare(`INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)`).run(
    uuidv4(), 'instructor@demo.com', 'Dr. Demo Instructor', hash, 'INSTRUCTOR'
  );
}

module.exports = { db, initializeDatabase };
