const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

function validateRubricInput(body) {
  const errors = [];
  const name = (body.name || '').trim();
  const description = (body.description || '').trim();
  const criteria = Array.isArray(body.criteria) ? body.criteria : [];

  if (!name) {
    errors.push('Rubric name is required');
  }

  if (criteria.length < 1 || criteria.length > 10) {
    errors.push('Rubric must include between 1 and 10 criteria');
  }

  for (let i = 0; i < criteria.length; i += 1) {
    const c = criteria[i];
    const cName = (c.name || '').trim();
    const maxScore = Number(c.maxScore);
    const sortOrder = Number.isFinite(Number(c.sortOrder)) ? Number(c.sortOrder) : i + 1;

    if (!cName) errors.push(`Criterion ${i + 1}: name is required`);
    if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 100) {
      errors.push(`Criterion ${i + 1}: maxScore must be an integer between 1 and 100`);
    }
    if (!Number.isInteger(sortOrder) || sortOrder < 1) {
      errors.push(`Criterion ${i + 1}: sortOrder must be a positive integer`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      name,
      description,
      criteria: criteria.map((c, idx) => ({
        name: (c.name || '').trim(),
        description: (c.description || '').trim(),
        maxScore: Number(c.maxScore),
        weight: Number.isFinite(Number(c.weight)) ? Number(c.weight) : 1,
        promptHint: (c.promptHint || '').trim(),
        sortOrder: Number.isFinite(Number(c.sortOrder)) ? Number(c.sortOrder) : idx + 1,
      })),
    },
  };
}

function getAccessibleRubric(rubricId, user) {
  return db.prepare(`
    SELECT *
    FROM rubrics
    WHERE id = ?
      AND (created_by = ? OR created_by IS NULL OR ? = 'ADMIN')
  `).get(rubricId, user.id, user.role);
}

// GET /api/rubrics — List all rubrics
router.get('/', authenticateToken, (req, res) => {
  const rubrics = db.prepare(`
    SELECT r.*,
      (SELECT COUNT(*) FROM criteria c WHERE c.rubric_id = r.id) as criteria_count
    FROM rubrics r
    WHERE r.created_by = ? OR r.created_by IS NULL
    ORDER BY r.created_at DESC
  `).all(req.user.id);

  res.json({ rubrics });
});

// POST /api/rubrics — Create rubric with criteria
router.post('/', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const validation = validateRubricInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors.join('; ') });
    }

    const { name, description, criteria } = validation.normalized;

    const duplicate = db.prepare('SELECT id FROM rubrics WHERE name = ? AND created_by = ?').get(name, req.user.id);
    if (duplicate) {
      return res.status(409).json({ error: 'You already have a rubric with this name' });
    }

    const rubricId = uuidv4();
    const insertRubric = db.prepare('INSERT INTO rubrics (id, name, description, created_by) VALUES (?, ?, ?, ?)');
    const insertCriterion = db.prepare(`
      INSERT INTO criteria (id, rubric_id, name, description, max_score, weight, prompt_hint, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const createRubricTx = db.transaction(() => {
      insertRubric.run(rubricId, name, description || null, req.user.id);
      criteria.forEach((c) => {
        insertCriterion.run(
          uuidv4(),
          rubricId,
          c.name,
          c.description || null,
          c.maxScore,
          c.weight,
          c.promptHint || null,
          c.sortOrder
        );
      });
      db.prepare('INSERT INTO audit_logs (id, action, entity_type, entity_id, user_id, details) VALUES (?, ?, ?, ?, ?, ?)').run(
        uuidv4(),
        'RUBRIC_CREATE',
        'RUBRIC',
        rubricId,
        req.user.id,
        JSON.stringify({ name, criteriaCount: criteria.length })
      );
    });

    createRubricTx();
    return res.status(201).json({ rubricId, name, criteriaCount: criteria.length });
  } catch (err) {
    console.error('Create rubric error:', err);
    return res.status(500).json({ error: 'Failed to create rubric' });
  }
});

// GET /api/rubrics/:id — Get rubric with criteria
router.get('/:id', authenticateToken, (req, res) => {
  const rubric = getAccessibleRubric(req.params.id, req.user);
  if (!rubric) {
    return res.status(404).json({ error: 'Rubric not found' });
  }

  const criteria = db.prepare('SELECT * FROM criteria WHERE rubric_id = ? ORDER BY sort_order').all(req.params.id);

  res.json({ rubric, criteria });
});

// PUT /api/rubrics/:id — Update rubric and criteria (owner/admin)
router.put('/:id', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const rubric = db.prepare('SELECT * FROM rubrics WHERE id = ?').get(req.params.id);
    if (!rubric) {
      return res.status(404).json({ error: 'Rubric not found' });
    }

    const isOwner = rubric.created_by === req.user.id;
    if (!isOwner && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the rubric owner can edit this rubric' });
    }

    const validation = validateRubricInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors.join('; ') });
    }

    const { name, description, criteria } = validation.normalized;
    const duplicate = db.prepare('SELECT id FROM rubrics WHERE name = ? AND created_by = ? AND id <> ?').get(name, rubric.created_by, rubric.id);
    if (duplicate) {
      return res.status(409).json({ error: 'You already have another rubric with this name' });
    }

    const updateTx = db.transaction(() => {
      db.prepare('UPDATE rubrics SET name = ?, description = ? WHERE id = ?').run(name, description || null, rubric.id);
      db.prepare('DELETE FROM criteria WHERE rubric_id = ?').run(rubric.id);

      const insertCriterion = db.prepare(`
        INSERT INTO criteria (id, rubric_id, name, description, max_score, weight, prompt_hint, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      criteria.forEach((c) => {
        insertCriterion.run(
          uuidv4(),
          rubric.id,
          c.name,
          c.description || null,
          c.maxScore,
          c.weight,
          c.promptHint || null,
          c.sortOrder
        );
      });

      db.prepare('INSERT INTO audit_logs (id, action, entity_type, entity_id, user_id, details) VALUES (?, ?, ?, ?, ?, ?)').run(
        uuidv4(),
        'RUBRIC_UPDATE',
        'RUBRIC',
        rubric.id,
        req.user.id,
        JSON.stringify({ name, criteriaCount: criteria.length })
      );
    });

    updateTx();
    return res.json({ rubricId: rubric.id, name, criteriaCount: criteria.length });
  } catch (err) {
    console.error('Update rubric error:', err);
    return res.status(500).json({ error: 'Failed to update rubric' });
  }
});

// POST /api/rubrics/:id/duplicate — Duplicate accessible rubric into current user scope
router.post('/:id/duplicate', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const sourceRubric = getAccessibleRubric(req.params.id, req.user);
    if (!sourceRubric) {
      return res.status(404).json({ error: 'Rubric not found' });
    }

    const sourceCriteria = db.prepare('SELECT * FROM criteria WHERE rubric_id = ? ORDER BY sort_order').all(sourceRubric.id);
    const copyName = `${sourceRubric.name} (Copy)`;
    const rubricId = uuidv4();

    const duplicateTx = db.transaction(() => {
      db.prepare('INSERT INTO rubrics (id, name, description, created_by) VALUES (?, ?, ?, ?)').run(
        rubricId,
        copyName,
        sourceRubric.description || null,
        req.user.id
      );

      const insertCriterion = db.prepare(`
        INSERT INTO criteria (id, rubric_id, name, description, max_score, weight, prompt_hint, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      sourceCriteria.forEach((c) => {
        insertCriterion.run(
          uuidv4(),
          rubricId,
          c.name,
          c.description || null,
          c.max_score,
          c.weight,
          c.prompt_hint || null,
          c.sort_order
        );
      });

      db.prepare('INSERT INTO audit_logs (id, action, entity_type, entity_id, user_id, details) VALUES (?, ?, ?, ?, ?, ?)').run(
        uuidv4(),
        'RUBRIC_DUPLICATE',
        'RUBRIC',
        rubricId,
        req.user.id,
        JSON.stringify({ sourceRubricId: sourceRubric.id, sourceName: sourceRubric.name })
      );
    });

    duplicateTx();
    return res.status(201).json({ rubricId, name: copyName, criteriaCount: sourceCriteria.length });
  } catch (err) {
    console.error('Duplicate rubric error:', err);
    return res.status(500).json({ error: 'Failed to duplicate rubric' });
  }
});

// DELETE /api/rubrics/:id — Delete rubric (owner/admin)
router.delete('/:id', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  try {
    const rubric = db.prepare('SELECT * FROM rubrics WHERE id = ?').get(req.params.id);
    if (!rubric) {
      return res.status(404).json({ error: 'Rubric not found' });
    }

    const isOwner = rubric.created_by === req.user.id;
    if (!isOwner && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the rubric owner can delete this rubric' });
    }

    const usage = db.prepare('SELECT COUNT(*) as count FROM submissions WHERE rubric_id = ?').get(rubric.id);
    if (usage.count > 0) {
      return res.status(409).json({ error: 'Cannot delete rubric with existing submissions' });
    }

    db.prepare('DELETE FROM rubrics WHERE id = ?').run(rubric.id);
    db.prepare('INSERT INTO audit_logs (id, action, entity_type, entity_id, user_id, details) VALUES (?, ?, ?, ?, ?, ?)').run(
      uuidv4(),
      'RUBRIC_DELETE',
      'RUBRIC',
      rubric.id,
      req.user.id,
      JSON.stringify({ name: rubric.name })
    );

    return res.json({ message: 'Rubric deleted' });
  } catch (err) {
    console.error('Delete rubric error:', err);
    return res.status(500).json({ error: 'Failed to delete rubric' });
  }
});

// GET /api/reports/:submissionId/export — Export a report as JSON (simplified for MVP)
router.get('/:submissionId/export', authenticateToken, requireRole('INSTRUCTOR', 'ADMIN'), (req, res) => {
  const submission = db.prepare(`
    SELECT s.*, r.name as rubric_name
    FROM submissions s
    JOIN rubrics r ON s.rubric_id = r.id
    WHERE s.id = ? AND s.user_id = ?
  `).get(req.params.submissionId, req.user.id);

  if (!submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  const scores = db.prepare(`
    SELECT sc.*, c.name as criterion_name, c.max_score
    FROM scores sc
    JOIN criteria c ON sc.criterion_id = c.id
    WHERE sc.submission_id = ?
    ORDER BY c.sort_order
  `).all(submission.id);

  const overrides = [];
  for (const score of scores) {
    const override = db.prepare('SELECT * FROM overrides WHERE score_id = ?').all(score.id);
    overrides.push(...override);
  }

  const format = req.query.format || 'json';

  if (format === 'csv') {
    const header = 'Criterion,AI Score,Final Score,Max Score,Evidence,Feedback,Overridden\n';
    const rows = scores.map(s => {
      const overridden = overrides.some(o => o.score_id === s.id);
      return `"${s.criterion_name}",${s.ai_score},${s.final_score},${s.max_score},"${(s.evidence || '').replace(/"/g, '""')}","${(s.feedback || '').replace(/"/g, '""')}",${overridden}`;
    }).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="report-${submission.id}.csv"`);
    return res.send(header + rows);
  }

  // JSON format (default)
  const report = {
    title: `Evaluation Report — ${submission.file_name}`,
    rubric: submission.rubric_name,
    studentIdentifier: submission.student_identifier || 'Anonymous',
    submittedAt: submission.created_at,
    totalScore: scores.reduce((s, c) => s + c.final_score, 0),
    maxTotalScore: scores.reduce((s, c) => s + c.max_score, 0),
    criteria: scores.map(s => ({
      name: s.criterion_name,
      aiScore: s.ai_score,
      finalScore: s.final_score,
      maxScore: s.max_score,
      evidence: s.evidence,
      feedback: s.feedback,
      overridden: overrides.some(o => o.score_id === s.id),
    })),
    overrides: overrides.map(o => ({
      previousScore: o.previous_score,
      newScore: o.new_score,
      justification: o.justification,
      date: o.created_at,
    })),
  };

  res.json(report);
});

module.exports = router;
