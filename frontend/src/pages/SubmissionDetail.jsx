import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getSubmission, overrideScore, exportReport } from '../api.js';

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

  const load = () => { getSubmission(id).then(d => { setData(d); setLoading(false); }).catch(() => setLoading(false)); };
  useEffect(load, [id]);

  const handleOverride = async (scoreId, newScore, justification) => {
    await overrideScore(id, scoreId, newScore, justification);
    setOverrideTarget(null);
    load();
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
      <span className="back-link" onClick={() => navigate('/')}>← Back to Dashboard</span>

      <div className="detail-header">
        <div>
          <h1 className="page-title">{submission.file_name}</h1>
          <p className="page-subtitle">
            {submission.rubric_name} · {new Date(submission.created_at).toLocaleString()}
            {submission.student_identifier && ` · ${submission.student_identifier}`}
          </p>
        </div>
        <div className="detail-actions">
          <button className="btn btn-secondary" onClick={() => handleExport('csv')}>📥 CSV</button>
          <button className="btn btn-secondary" onClick={() => handleExport('json')}>📥 JSON</button>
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
              <div className="criterion-score-value">{s.final_score}</div>
              <div className="criterion-score-max">/ {s.max_score}</div>
              <div className="score-bar">
                <div className="score-bar-fill" style={{ width: `${(s.final_score/s.max_score)*100}%`, background: barColor(s.final_score, s.max_score) }} />
              </div>
              <div className="confidence">Conf: {Math.round((s.confidence||0)*100)}%</div>
            </div>
            <div className="criterion-details">
              <div className="criterion-name">{s.criterion_name}</div>
              {s.evidence && <div className="criterion-evidence">📌 {s.evidence}</div>}
              {s.feedback && <div className="criterion-feedback">💡 {s.feedback}</div>}
            </div>
            <div className="criterion-actions">
              {s.isOverridden && <span className="override-badge">Overridden (AI: {s.ai_score})</span>}
              <button className="btn btn-sm btn-secondary" onClick={() => setOverrideTarget(s)}>✏️ Override</button>
            </div>
          </div>
        ))}
      </div>

      {overrideTarget && <OverrideModal score={overrideTarget} onClose={() => setOverrideTarget(null)} onSave={handleOverride} />}
    </div>
  );
}
