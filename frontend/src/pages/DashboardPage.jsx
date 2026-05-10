import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Trash2, Upload, BarChart2 } from 'lucide-react';
import { getSubmissions, deleteSubmission } from '../api.js';

function EmptyIllustration() {
  return (
    <svg viewBox="0 0 260 180" fill="none" xmlns="http://www.w3.org/2000/svg"
      style={{ width: 220, marginBottom: 16 }}>
      <circle cx="130" cy="90" r="80" fill="#f5f3ff"/>
      {/* Desk */}
      <rect x="40" y="140" width="180" height="12" rx="4" fill="#e5e7eb"/>
      {/* Stack of papers */}
      <rect x="78" y="72" width="60" height="72" rx="5" fill="#fff" stroke="#d1d5db" strokeWidth="1.5"/>
      <rect x="84" y="66" width="60" height="72" rx="5" fill="#fff" stroke="#c4b5fd" strokeWidth="1.5"/>
      <rect x="90" y="60" width="60" height="72" rx="5" fill="#fff" stroke="#a78bfa" strokeWidth="2"/>
      {/* Lines on top paper */}
      <line x1="100" y1="76" x2="140" y2="76" stroke="#e5e7eb" strokeWidth="2" strokeLinecap="round"/>
      <line x1="100" y1="84" x2="140" y2="84" stroke="#e5e7eb" strokeWidth="2" strokeLinecap="round"/>
      <line x1="100" y1="92" x2="130" y2="92" stroke="#e5e7eb" strokeWidth="2" strokeLinecap="round"/>
      {/* Magnifying glass */}
      <circle cx="162" cy="78" r="16" fill="white" stroke="#7c3aed" strokeWidth="2.5"/>
      <line x1="174" y1="90" x2="184" y2="100" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round"/>
      <circle cx="162" cy="78" r="9" fill="#ede9fe"/>
      {/* Upload arrow */}
      <circle cx="102" cy="114" r="14" fill="#22c55e" opacity="0.9"/>
      <line x1="102" y1="120" x2="102" y2="108" stroke="white" strokeWidth="2.5" strokeLinecap="round"/>
      <polyline points="96,113 102,107 108,113" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </svg>
  );
}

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
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart2 size={22} color="#7c3aed" /> Submissions
          </h1>
          <p className="page-subtitle">{submissions.length} paper(s) evaluated</p>
        </div>
        <Link to="/upload" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Upload size={14} /> Upload Paper
        </Link>
      </div>
      {submissions.length === 0 ? (
        <div className="empty-state">
          <EmptyIllustration />
          <p style={{ fontWeight: 600, fontSize: 16, color: 'var(--gray-700)', marginBottom: 4 }}>No submissions yet</p>
          <p style={{ fontSize: 13, color: 'var(--gray-400)', marginBottom: 16 }}>Upload a paper to get started with AI evaluation</p>
          <Link to="/upload" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Upload size={14} /> Upload your first paper
          </Link>
        </div>
      ) : (
        <div className="submissions-list">
          {submissions.map(s => (
            <Link to={`/submissions/${s.id}`} key={s.id} className="submission-card" style={{ textDecoration: 'none' }}>
              <div className="submission-info" style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <FileText size={18} color="#a78bfa" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <div className="submission-name">{s.file_name}</div>
                  <div className="submission-meta">
                    {badge(s.status)} · {s.rubric_name} · {new Date(s.created_at).toLocaleDateString()}
                    {s.student_identifier && ` · ${s.student_identifier}`}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                {s.status === 'SCORED' && s.total_score != null && (
                  <div className="submission-score">
                    <div className="score-display">{s.total_score}<span className="score-max">/{s.max_total_score}</span></div>
                  </div>
                )}
                <button className="btn btn-sm btn-danger" onClick={e => handleDelete(e, s.id)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
