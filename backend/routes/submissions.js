const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { db, logAudit } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { extractText } = require('../services/textExtractor');
const {
  enqueueScoringJob,
  getLatestSubmissionJob,
  getJobById,
  retryFailedSubmission,
} = require('../services/jobQueue');

const router = express.Router();

// Configure multer for file uploads
const uploadsDir = path.join(__dirname, '..', '..', 'data', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.txt'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Accepted: PDF, TXT'));
    }
  },
});

function isValidStudentIdentifier(value) {
  if (!value) return true;
  return /^[A-Za-z0-9_-]{1,20}$/.test(value);
}

function getSubmissionForRequest(submissionId, user) {
  return db.prepare(`
    SELECT *
    FROM submissions
    WHERE id = ?
      AND (user_id = ? OR ? = 'ADMIN')
  `).get(submissionId, user.id, user.role);
}

// POST /api/submissions/batch — Upload multiple papers
router.post('/batch', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), upload.array('files', 10), async (req, res) => {
  try {
    const { rubricId, studentIdentifierPrefix } = req.body;
    const files = req.files || [];

    if (!files.length) {
      return res.status(400).json({ error: 'At least one file is required' });
    }

    if (!rubricId) {
      return res.status(400).json({ error: 'Rubric ID is required' });
    }

    const rubric = db.prepare('SELECT id FROM rubrics WHERE id = ?').get(rubricId);
    if (!rubric) {
      return res.status(400).json({ error: 'Rubric not found' });
    }

    const created = [];
    const failed = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      let extractedText;
      try {
        extractedText = await extractText(file.path, file.mimetype);
      } catch (err) {
        failed.push({ fileName: file.originalname, error: `Text extraction failed: ${err.message}` });
        continue;
      }

      const submissionId = uuidv4();
      const studentIdentifier = studentIdentifierPrefix
        ? `${studentIdentifierPrefix}-${i + 1}`
        : null;

      db.prepare(`
        INSERT INTO submissions (id, user_id, rubric_id, file_name, file_path, extracted_text, status, student_identifier)
        VALUES (?, ?, ?, ?, ?, ?, 'UPLOADED', ?)
      `).run(submissionId, req.user.id, rubricId, file.originalname, file.path, extractedText, studentIdentifier);

      logAudit('SUBMISSION_CREATE', 'SUBMISSION', submissionId, req.user.id, {
        fileName: file.originalname,
        rubricId,
        mode: 'batch',
      });

      created.push({
        submissionId,
        fileName: file.originalname,
        status: 'UPLOADED',
        wordCount: extractedText.split(/\s+/).length,
      });
    }

    return res.status(201).json({
      uploadedCount: created.length,
      failedCount: failed.length,
      submissions: created,
      failed,
    });
  } catch (err) {
    console.error('Batch upload error:', err);
    return res.status(500).json({ error: 'Batch upload failed' });
  }
});

// POST /api/submissions — Upload a paper
router.post('/', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), upload.single('file'), async (req, res) => {
  try {
    const { rubricId, studentIdentifier } = req.body;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ error: 'File is required' });
    }

    if (!rubricId) {
      return res.status(400).json({ error: 'Rubric ID is required' });
    }

    if (!isValidStudentIdentifier(studentIdentifier)) {
      return res.status(400).json({ error: 'Student identifier must be 1-20 chars (letters, numbers, _ or -)' });
    }

    // Verify rubric exists
    const rubric = db.prepare('SELECT id FROM rubrics WHERE id = ?').get(rubricId);
    if (!rubric) {
      return res.status(400).json({ error: 'Rubric not found' });
    }

    // Extract text from file
    let extractedText;
    try {
      extractedText = await extractText(file.path, file.mimetype);
    } catch (err) {
      return res.status(400).json({ error: `Text extraction failed: ${err.message}` });
    }

    const submissionId = uuidv4();

    db.prepare(`
      INSERT INTO submissions (id, user_id, rubric_id, file_name, file_path, extracted_text, status, student_identifier)
      VALUES (?, ?, ?, ?, ?, ?, 'UPLOADED', ?)
    `).run(submissionId, req.user.id, rubricId, file.originalname, file.path, extractedText, studentIdentifier || null);

    logAudit('SUBMISSION_CREATE', 'SUBMISSION', submissionId, req.user.id, {
      fileName: file.originalname,
      rubricId,
      mode: 'single',
    });

    res.status(201).json({
      submissionId,
      fileName: file.originalname,
      status: 'UPLOADED',
      wordCount: extractedText.split(/\s+/).length,
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Upload failed' });
  }
});

// POST /api/submissions/:id/score — Trigger scoring (async enqueue)
router.post('/:id/score', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const submission = getSubmissionForRequest(req.params.id, req.user);
    if (!submission) {
      return res.status(404).json({ error: 'Submission not found' });
    }

    const queued = enqueueScoringJob(submission.id, req.user.id);
    if (!queued.queued) {
      return res.status(409).json({
        error: 'Submission already has an active scoring job',
        job: queued.job,
      });
    }

    return res.status(202).json({
      submissionId: submission.id,
      status: 'QUEUED',
      job: queued.job,
    });
  } catch (err) {
    console.error('Queue scoring error:', err);
    return res.status(500).json({ error: 'Failed to enqueue scoring job' });
  }
});

// GET /api/submissions/:id/score-job — latest scoring job for submission
router.get('/:id/score-job', authenticateToken, (req, res) => {
  const submission = getSubmissionForRequest(req.params.id, req.user);
  if (!submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  const job = getLatestSubmissionJob(submission.id);
  if (!job) {
    return res.status(404).json({ error: 'No scoring job found' });
  }

  return res.json({ submissionId: submission.id, job });
});

// POST /api/submissions/:id/score/retry — retry failed scoring
router.post('/:id/score/retry', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  const submission = getSubmissionForRequest(req.params.id, req.user);
  if (!submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  const queued = retryFailedSubmission(submission.id, req.user.id);
  if (!queued.queued) {
    return res.status(409).json({ error: 'Submission already has an active scoring job', job: queued.job });
  }

  return res.status(202).json({ submissionId: submission.id, status: 'QUEUED', job: queued.job });
});

// GET /api/submissions/jobs/:jobId — fetch scoring job by id
router.get('/jobs/:jobId', authenticateToken, (req, res) => {
  const job = getJobById(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  const submission = getSubmissionForRequest(job.submission_id, req.user);
  if (!submission) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  return res.json({ job });
});

// GET /api/submissions — List all submissions
router.get('/', authenticateToken, (req, res) => {
  const baseQuery = `
    SELECT s.*, r.name as rubric_name,
      u.name as instructor_name,
      u.email as instructor_email,
      (SELECT SUM(sc.final_score) FROM scores sc WHERE sc.submission_id = s.id) as total_score,
      (SELECT SUM(c.max_score) FROM criteria c WHERE c.rubric_id = s.rubric_id) as max_total_score
    FROM submissions s
    JOIN rubrics r ON s.rubric_id = r.id
    JOIN users u ON u.id = s.user_id
    WHERE (s.user_id = ? OR ? = 'ADMIN')
    ORDER BY s.created_at DESC
  `;
  const submissions = db.prepare(baseQuery).all(req.user.id, req.user.role);

  res.json({ submissions });
});

// GET /api/submissions/:id — Get submission detail with scores
router.get('/:id', authenticateToken, (req, res) => {
  const submission = db.prepare(`
    SELECT s.*, r.name as rubric_name
    FROM submissions s
    JOIN rubrics r ON s.rubric_id = r.id
    WHERE s.id = ?
      AND (s.user_id = ? OR ? = 'ADMIN')
  `).get(req.params.id, req.user.id, req.user.role);

  if (!submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  const scores = db.prepare(`
    SELECT sc.*, c.name as criterion_name, c.description as criterion_description, c.max_score
    FROM scores sc
    JOIN criteria c ON sc.criterion_id = c.id
    WHERE sc.submission_id = ?
    ORDER BY c.sort_order
  `).all(submission.id);

  // Get override history for each score
  const scoresWithOverrides = scores.map(score => {
    const overrideHistory = db.prepare(`
      SELECT o.*, u.name as overridden_by_name, u.email as overridden_by_email
      FROM overrides o
      JOIN users u ON u.id = o.overridden_by
      WHERE o.score_id = ?
      ORDER BY o.created_at DESC
    `).all(score.id);

    const override = overrideHistory[0] || null;

    return {
      ...score,
      isOverridden: !!override,
      override: override || null,
      overrideHistory,
    };
  });

  res.json({
    submission,
    scores: scoresWithOverrides,
    totalScore: scores.reduce((s, c) => s + c.final_score, 0),
    maxTotalScore: scores.reduce((s, c) => s + c.max_score, 0),
  });
});

// PATCH /api/submissions/:subId/scores/:scoreId/override — Override a score
router.patch('/:subId/scores/:scoreId/override', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const { newScore, justification } = req.body;

    if (newScore === undefined || !justification) {
      return res.status(400).json({ error: 'newScore and justification are required' });
    }

    const score = db.prepare(`
      SELECT sc.*, c.max_score FROM scores sc
      JOIN criteria c ON sc.criterion_id = c.id
      JOIN submissions s ON s.id = sc.submission_id
      WHERE sc.id = ? AND sc.submission_id = ?
        AND (s.user_id = ? OR ? = 'ADMIN')
    `).get(req.params.scoreId, req.params.subId, req.user.id, req.user.role);

    if (!score) {
      return res.status(404).json({ error: 'Score not found' });
    }

    if (newScore < 0 || newScore > score.max_score) {
      return res.status(400).json({ error: `Score must be between 0 and ${score.max_score}` });
    }

    const previousScore = score.final_score;

    const doOverride = db.transaction(() => {
      // Insert override record
      db.prepare('INSERT INTO overrides (id, score_id, previous_score, new_score, justification, overridden_by) VALUES (?, ?, ?, ?, ?, ?)').run(
        uuidv4(), score.id, previousScore, newScore, justification, req.user.id
      );

      // Update final score
      db.prepare('UPDATE scores SET final_score = ? WHERE id = ?').run(newScore, score.id);

      logAudit('SCORE_OVERRIDE', 'SCORE', score.id, req.user.id, { previousScore, newScore, justification });
    });

    doOverride();

    res.json({
      scoreId: score.id,
      aiScore: score.ai_score,
      previousScore,
      finalScore: newScore,
      isOverridden: true,
      justification,
    });
  } catch (err) {
    console.error('Override error:', err);
    res.status(500).json({ error: 'Override failed' });
  }
});

// DELETE /api/submissions/:id — Delete a submission
router.delete('/:id', authenticateToken, (req, res) => {
  try {
    const submission = getSubmissionForRequest(req.params.id, req.user);
    if (!submission) {
      return res.status(404).json({ error: 'Submission not found' });
    }

    // Delete file
    if (fs.existsSync(submission.file_path)) {
      fs.unlinkSync(submission.file_path);
    }

    db.prepare('DELETE FROM submissions WHERE id = ?').run(submission.id);

    logAudit('SUBMISSION_DELETE', 'SUBMISSION', submission.id, req.user.id, { fileName: submission.file_name });

    res.json({ message: 'Submission deleted' });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ error: 'Delete failed' });
  }
});

module.exports = router;
