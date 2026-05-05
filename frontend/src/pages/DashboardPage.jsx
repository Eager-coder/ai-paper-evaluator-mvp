import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getSubmissions, deleteSubmission } from '../api.js';

export default function DashboardPage() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    getSubmissions().then(s => { setSubmissions(s); setLoading(false); }).catch(() => setLoading(false));
  };

  useEffect(load, []);

  const handleDelete = async (e, id) => {
    e.preventDefault(); e.stopPropagation();
    if (!confirm('Delete this submission?')) return;
    await deleteSubmission(id); load();
  };

  const badge = (status) => {
    const cls = { SCORED: 'badge-scored', UPLOADED: 'badge-uploaded', PROCESSING: 'badge-processing', FAILED: 'badge-failed' };
    return <span className={`badge ${cls[status] || 'badge-uploaded'}`}>{status}</span>;
  };

  if (loading) return <div className="main-content"><div className="empty-state"><span className="spinner" /></div></div>;

  return (
    <div className="main-content">
      <div className="page-header">
        <div><h1 className="page-title">Submissions</h1><p className="page-subtitle">{submissions.length} paper(s) evaluated</p></div>
        <Link to="/upload" className="btn btn-primary">+ Upload Paper</Link>
      </div>
      {submissions.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📄</div>
          <p>No submissions yet</p>
          <Link to="/upload" className="btn btn-primary" style={{ marginTop: 16 }}>Upload your first paper</Link>
        </div>
      ) : (
        <div className="submissions-list">
          {submissions.map(s => (
            <Link to={`/submissions/${s.id}`} key={s.id} className="submission-card" style={{ textDecoration: 'none' }}>
              <div className="submission-info">
                <div className="submission-name">{s.file_name}</div>
                <div className="submission-meta">
                  {badge(s.status)} · {s.rubric_name} · {new Date(s.created_at).toLocaleDateString()}
                  {s.student_identifier && ` · ${s.student_identifier}`}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                {s.status === 'SCORED' && s.total_score != null && (
                  <div className="submission-score">
                    <div className="score-display">{s.total_score}<span className="score-max">/{s.max_total_score}</span></div>
                  </div>
                )}
                <button className="btn btn-sm btn-danger" onClick={e => handleDelete(e, s.id)}>🗑</button>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
