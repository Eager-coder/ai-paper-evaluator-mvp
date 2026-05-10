import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Pencil, MapPin, Lightbulb, RotateCcw, ChevronDown } from 'lucide-react';
import { getSubmission, overrideScore, exportReport, getLatestScoringJob, retryScoring, getCurrentUser } from '../api.js';

function OverrideModal({ score, onClose, onSave }) {
  const [newScore, setNewScore] = useState(score.final_score);
  const [justification, setJustification] = useState('');
  const [error, setError] = useState('');

  const handleSave = () => {
    if (!justification.trim()) { setError('Justification is required'); return; }
    if (newScore < 0 || newScore > score.max_score) { setError(`Score must be 0-${score.max_score}`); return; }
    onSave(score.id, parseInt(newScore), justification);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-title">Override: {score.criterion_name}</div>
        <p style={{ fontSize: 13, color: 'var(--gray-500)', marginBottom: 16 }}>
          Current AI score: {score.ai_score}/{score.max_score}
          {score.isOverridden && ` → Current final: ${score.final_score}`}
        </p>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-group">
          <label className="form-label">New Score (0-{score.max_score})</label>
          <input className="form-input" type="number" min="0" max={score.max_score}
            value={newScore} onChange={e => setNewScore(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Justification (required)</label>
          <textarea className="form-textarea" value={justification}
            onChange={e => setJustification(e.target.value)}
            placeholder="Explain why you are overriding this score..." />
        </div>
        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave}>Save Override</button>
        </div>
      </div>
    </div>
  );
}

export default function SubmissionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [job, setJob] = useState(null);
  const user = getCurrentUser();
  const canOverride = user?.role === 'INSTRUCTOR';

  const loadJob = () => {
    getLatestScoringJob(id).then((result) => setJob(result.job)).catch(() => setJob(null));
  };

  const load = () => {
    getSubmission(id)
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(load, [id]);
  useEffect(loadJob, [id]);

  useEffect(() => {
    if (!data?.submission) return undefined;
    if (!['QUEUED', 'PROCESSING', 'FAILED'].includes(data.submission.status)) return undefined;

    const timer = setInterval(() => {
      load();
      loadJob();
    }, 2000);

    return () => clearInterval(timer);
  }, [data?.submission?.status]);

  const handleOverride = async (scoreId, newScore, justification) => {
    await overrideScore(id, scoreId, newScore, justification);
    setOverrideTarget(null);
    load();
    loadJob();
  };

  const handleRetry = async () => {
    await retryScoring(id);
    load();
    loadJob();
  };

  const handleExport = async (format) => {
    if (format === 'csv') { await exportReport(id, 'csv'); return; }
    const report = await exportReport(id, 'json');
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `report-${id}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="main-content"><div className="empty-state"><span className="spinner" /></div></div>;
  if (!data) return <div className="main-content"><div className="alert alert-error">Submission not found</div></div>;

  const { submission, scores, totalScore, maxTotalScore } = data;
  const pct = maxTotalScore > 0 ? Math.round((totalScore / maxTotalScore) * 100) : 0;

  const barColor = (score, max) => {
    const r = max > 0 ? score / max : 0;
    if (r >= 0.7) return 'var(--success)';
    if (r >= 0.4) return 'var(--warning)';
    return 'var(--danger)';
  };

  return (
    <div className="main-content">
      <span className="back-link" onClick={() => navigate('/')}>
        <ArrowLeft size={14} /> Back to Dashboard
      </span>

      <div className="detail-header">
        <div>
          <h1 className="page-title">{submission.file_name}</h1>
          <div className="submission-meta-grid">
            <div className="meta-item">
              <span className="meta-label">Rubric</span>
              <span className="meta-value">{submission.rubric_name}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Submitted</span>
              <span className="meta-value">{new Date(submission.created_at).toLocaleString()}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Student ID</span>
              <span className="meta-value">{submission.student_identifier || '—'}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Scoring Status</span>
              <span className="meta-value">
                <span className={`badge ${
                  submission.status === 'FAILED' ? 'badge-failed'
                  : submission.status === 'SCORED' ? 'badge-scored'
                  : 'badge-processing'
                }`}>{submission.status}</span>
              </span>
            </div>
            {job && (
              <div className="meta-item">
                <span className="meta-label">Job</span>
                <span className="meta-value">{job.status} · Attempt {job.attempts} / {job.max_attempts}</span>
              </div>
            )}
          </div>
          {submission.last_error && (
            <p style={{ color: 'var(--danger)', fontSize: 13, marginTop: 10 }}>
              <strong>Error:</strong> {submission.last_error}
            </p>
          )}
        </div>
        <div className="detail-actions">
          {submission.status === 'FAILED' && (
            <button className="btn btn-danger" onClick={handleRetry}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <RotateCcw size={13} /> Retry Scoring
            </button>
          )}
          <button className="btn btn-secondary" onClick={() => handleExport('csv')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Download size={13} /> CSV
          </button>
          <button className="btn btn-secondary" onClick={() => handleExport('json')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Download size={13} /> JSON
          </button>
        </div>
      </div>

      <div className="total-score-card">
        <div className="total-score-value">{totalScore} <span style={{ fontSize: 20, opacity: 0.7 }}>/ {maxTotalScore}</span></div>
        <div className="total-score-label">{pct}% — Overall Score</div>
      </div>

      <div className="score-breakdown">
        {scores.map(s => (
          <div key={s.id} className="criterion-row">
            <div className="criterion-score-col">
              <div className="score-col-label">Final Score</div>
              <div className="criterion-score-value">{s.final_score}</div>
              <div className="criterion-score-max">out of {s.max_score}</div>
              <div className="score-bar">
                <div className="score-bar-fill" style={{ width: `${(s.final_score/s.max_score)*100}%`, background: barColor(s.final_score, s.max_score) }} />
              </div>
              <div className="ai-score-label">AI Score</div>
              <div className="ai-score-value">{s.ai_score} / {s.max_score}</div>
              <div className="confidence">Confidence: {Math.round((s.confidence||0)*100)}%</div>
            </div>
            <div className="criterion-details">
              <div className="criterion-name">{s.criterion_name}</div>
              {s.evidence && (
                <div className="criterion-evidence">
                  <MapPin size={12} style={{ flexShrink: 0, marginTop: 1 }} />
                  <strong>Evidence: </strong>{s.evidence}
                </div>
              )}
              {s.feedback && (
                <div className="criterion-feedback" style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <Lightbulb size={13} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span><strong>Feedback: </strong>{s.feedback}</span>
                </div>
              )}
            </div>
            <div className="criterion-actions">
              {s.isOverridden && <span className="override-badge">Overridden by Instructor</span>}
              {canOverride && (
                <button className="btn btn-sm btn-secondary" onClick={() => setOverrideTarget(s)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Pencil size={12} /> Override
                </button>
              )}
              {s.overrideHistory?.length > 0 && (
                <details style={{ marginTop: 8, fontSize: 12, color: 'var(--gray-600)', maxWidth: 320 }}>
                  <summary style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <ChevronDown size={12} /> Override History ({s.overrideHistory.length})
                  </summary>
                  <ul style={{ marginTop: 6, paddingLeft: 16 }}>
                    {s.overrideHistory.map((entry) => (
                      <li key={entry.id}>
                        <div>{entry.previous_score} {'->'} {entry.new_score} by {entry.overridden_by_name} ({new Date(entry.created_at).toLocaleString()})</div>
                        {entry.justification && (
                          <div className="override-justification">
                            <strong>Justification:</strong> {entry.justification}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>
        ))}
      </div>

      {overrideTarget && <OverrideModal score={overrideTarget} onClose={() => setOverrideTarget(null)} onSave={handleOverride} />}
    </div>
  );
}
