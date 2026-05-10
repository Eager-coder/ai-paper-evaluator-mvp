const { v4: uuidv4 } = require('uuid');
const { db, logAudit } = require('../db');
const { scoreSubmission } = require('./scoringEngine');

let workerTimer = null;
const POLL_INTERVAL_MS = 1200;

function enqueueScoringJob(submissionId, requestedBy, options = {}) {
  const existing = db.prepare(`
    SELECT id, status
    FROM scoring_jobs
    WHERE submission_id = ?
      AND status IN ('PENDING', 'RUNNING')
    ORDER BY created_at DESC
    LIMIT 1
  `).get(submissionId);

  if (existing && !options.force) {
    return { queued: false, job: existing, reason: 'active_job_exists' };
  }

  const jobId = uuidv4();

  db.prepare(`
    INSERT INTO scoring_jobs (id, submission_id, requested_by, status, attempts, max_attempts, run_at)
    VALUES (?, ?, ?, 'PENDING', 0, ?, datetime('now'))
  `).run(jobId, submissionId, requestedBy, options.maxAttempts || 3);

  db.prepare(`
    UPDATE submissions
    SET status = 'QUEUED', last_error = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(submissionId);

  logAudit('SCORING_JOB_ENQUEUED', 'SCORING_JOB', jobId, requestedBy, { submissionId });

  return {
    queued: true,
    job: db.prepare('SELECT * FROM scoring_jobs WHERE id = ?').get(jobId),
  };
}

function getJobById(jobId) {
  return db.prepare('SELECT * FROM scoring_jobs WHERE id = ?').get(jobId);
}

function getLatestSubmissionJob(submissionId) {
  return db.prepare(
    'SELECT * FROM scoring_jobs WHERE submission_id = ? ORDER BY created_at DESC LIMIT 1'
  ).get(submissionId);
}

function retryFailedSubmission(submissionId, requestedBy) {
  const latest = getLatestSubmissionJob(submissionId);
  if (!latest) return enqueueScoringJob(submissionId, requestedBy);
  if (latest.status === 'RUNNING' || latest.status === 'PENDING') {
    return { queued: false, job: latest, reason: 'active_job_exists' };
  }
  return enqueueScoringJob(submissionId, requestedBy, { force: true, maxAttempts: latest.max_attempts || 3 });
}

function claimNextJob() {
  const next = db.prepare(`
    SELECT *
    FROM scoring_jobs
    WHERE status = 'PENDING'
      AND run_at <= datetime('now')
    ORDER BY created_at ASC
    LIMIT 1
  `).get();

  if (!next) return null;

  const updated = db.prepare(`
    UPDATE scoring_jobs
    SET status = 'RUNNING',
        attempts = attempts + 1,
        locked_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ?
      AND status = 'PENDING'
  `).run(next.id);

  if (updated.changes === 0) return null;
  return db.prepare('SELECT * FROM scoring_jobs WHERE id = ?').get(next.id);
}

function completeJob(jobId, userId) {
  db.prepare(`
    UPDATE scoring_jobs
    SET status = 'COMPLETED',
        last_error = NULL,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(jobId);

  logAudit('SCORING_JOB_COMPLETED', 'SCORING_JOB', jobId, userId);
}

function failOrRequeueJob(job, errMessage, userId) {
  const nowState = db.prepare('SELECT * FROM scoring_jobs WHERE id = ?').get(job.id);
  const hasAttemptsLeft = nowState && nowState.attempts < nowState.max_attempts;

  if (hasAttemptsLeft) {
    const backoffMinutes = Math.min(8, Math.pow(2, nowState.attempts - 1));
    db.prepare(`
      UPDATE scoring_jobs
      SET status = 'PENDING',
          last_error = ?,
          run_at = datetime('now', ?),
          locked_at = NULL,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(errMessage, `+${backoffMinutes} minutes`, job.id);

    logAudit('SCORING_JOB_REQUEUED', 'SCORING_JOB', job.id, userId, {
      error: errMessage,
      attempts: nowState.attempts,
      maxAttempts: nowState.max_attempts,
    });
    return;
  }

  db.prepare(`
    UPDATE scoring_jobs
    SET status = 'FAILED',
        last_error = ?,
        locked_at = NULL,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(errMessage, job.id);

  logAudit('SCORING_JOB_FAILED', 'SCORING_JOB', job.id, userId, {
    error: errMessage,
    attempts: nowState ? nowState.attempts : job.attempts,
  });
}

function processJob(job) {
  const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(job.submission_id);
  if (!submission) {
    failOrRequeueJob(job, 'Submission not found', job.requested_by);
    return;
  }

  db.prepare(`
    UPDATE submissions
    SET status = 'PROCESSING', last_error = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(submission.id);

  logAudit('SCORING_JOB_STARTED', 'SCORING_JOB', job.id, job.requested_by, {
    submissionId: submission.id,
  });

  try {
    const criteria = db.prepare(
      'SELECT * FROM criteria WHERE rubric_id = ? ORDER BY sort_order'
    ).all(submission.rubric_id);

    if (!criteria.length) {
      throw new Error('Rubric has no criteria');
    }

    const scores = scoreSubmission(submission.extracted_text || '', criteria);

    const writeScoresTx = db.transaction(() => {
      db.prepare('DELETE FROM overrides WHERE score_id IN (SELECT id FROM scores WHERE submission_id = ?)').run(submission.id);
      db.prepare('DELETE FROM scores WHERE submission_id = ?').run(submission.id);

      const insert = db.prepare(`
        INSERT INTO scores (id, submission_id, criterion_id, ai_score, final_score, evidence, feedback, confidence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const score of scores) {
        insert.run(
          uuidv4(),
          submission.id,
          score.criterionId,
          score.aiScore,
          score.aiScore,
          score.evidence,
          score.feedback,
          score.confidence
        );
      }

      db.prepare(`
        UPDATE submissions
        SET status = 'SCORED', last_error = NULL, updated_at = datetime('now')
        WHERE id = ?
      `).run(submission.id);
    });

    writeScoresTx();

    logAudit('SUBMISSION_SCORED', 'SUBMISSION', submission.id, job.requested_by, {
      totalScore: scores.reduce((sum, item) => sum + item.aiScore, 0),
      criteriaCount: scores.length,
      via: 'queue',
    });

    completeJob(job.id, job.requested_by);
  } catch (err) {
    const message = err.message || 'Unknown scoring error';

    db.prepare(`
      UPDATE submissions
      SET status = 'FAILED', last_error = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(message, submission.id);

    failOrRequeueJob(job, message, job.requested_by);
  }
}

function runWorkerTick() {
  const job = claimNextJob();
  if (!job) return;
  processJob(job);
}

function startQueueWorker() {
  if (workerTimer) return;
  workerTimer = setInterval(runWorkerTick, POLL_INTERVAL_MS);
}

function stopQueueWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  enqueueScoringJob,
  getJobById,
  getLatestSubmissionJob,
  retryFailedSubmission,
  startQueueWorker,
  stopQueueWorker,
};
