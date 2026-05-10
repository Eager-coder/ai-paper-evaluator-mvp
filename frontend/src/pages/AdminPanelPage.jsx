import React, { useEffect, useState } from 'react';
import { Users, FileText, BarChart2, GitCommitHorizontal, Activity, ShieldCheck } from 'lucide-react';
import {
  adminGetAuditLogs,
  adminGetGrades,
  adminGetOverrides,
  adminGetSubmissions,
  adminGetUsers,
  adminUpdateUserRole,
} from '../api.js';

const TAB_META = [
  { id: 'users',       label: 'Users',       Icon: Users },
  { id: 'submissions', label: 'Submissions',  Icon: FileText },
  { id: 'grades',      label: 'Grades',       Icon: BarChart2 },
  { id: 'overrides',   label: 'Overrides',    Icon: GitCommitHorizontal },
  { id: 'audit',       label: 'Audit',        Icon: Activity },
];
const TABS = TAB_META.map(t => t.id);

function statusBadge(status) {
  const cls = {
    SCORED: 'badge-scored',
    UPLOADED: 'badge-uploaded',
    QUEUED: 'badge-uploaded',
    PROCESSING: 'badge-processing',
    FAILED: 'badge-failed',
  };
  return <span className={`badge ${cls[status] || 'badge-uploaded'}`}>{status}</span>;
}

export default function AdminPanelPage() {
  const [tab, setTab] = useState('users');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [users, setUsers] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [grades, setGrades] = useState([]);
  const [overrides, setOverrides] = useState([]);
  const [logs, setLogs] = useState([]);

  const loadTab = async (nextTab) => {
    setLoading(true);
    setError('');
    try {
      if (nextTab === 'users') {
        const data = await adminGetUsers({ limit: 50 });
        setUsers(data.users || []);
      } else if (nextTab === 'submissions') {
        const data = await adminGetSubmissions({ limit: 50 });
        setSubmissions(data.submissions || []);
      } else if (nextTab === 'grades') {
        const data = await adminGetGrades({ limit: 50 });
        setGrades(data.grades || []);
      } else if (nextTab === 'overrides') {
        const data = await adminGetOverrides({ limit: 50 });
        setOverrides(data.overrides || []);
      } else if (nextTab === 'audit') {
        const data = await adminGetAuditLogs({ limit: 100 });
        setLogs(data.logs || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTab(tab);
  }, [tab]);

  const onRoleChange = async (userId, role) => {
    try {
      await adminUpdateUserRole(userId, role);
      await loadTab('users');
    } catch (err) {
      setError(err.message || 'Role update failed');
    }
  };

  return (
    <div className="main-content">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={22} color="#7c3aed" /> Admin Panel
          </h1>
          <p className="page-subtitle">Read-only governance over users, submissions, grades, overrides, and system audit events.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {TAB_META.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`btn btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab(id)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && <div className="empty-state"><span className="spinner" /></div>}

      {!loading && tab === 'users' && (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Users and Roles</h3>
          <div className="submissions-list">
            {users.map((user) => (
              <div className="submission-card" key={user.id} style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{user.name}</div>
                  <div className="submission-meta">
                    {user.email} · {user.submissions_count} submissions · last activity {user.last_activity || 'n/a'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="badge badge-processing">{user.role}</span>
                  <select className="form-select" style={{ width: 150 }} value={user.role} onChange={(e) => onRoleChange(user.id, e.target.value)}>
                    <option value="ADMIN">ADMIN</option>
                    <option value="INSTRUCTOR">INSTRUCTOR</option>
                    <option value="VIEWER">VIEWER</option>
                  </select>
                </div>
              </div>
            ))}
            {!users.length && <div className="empty-state">No users found</div>}
          </div>
        </div>
      )}

      {!loading && tab === 'submissions' && (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>All Submissions</h3>
          <div className="submissions-list">
            {submissions.map((item) => (
              <div className="submission-card" key={item.id} style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{item.file_name}</div>
                  <div className="submission-meta">
                    {statusBadge(item.status)} · {item.rubric_name} · {item.instructor_email} · overrides: {item.override_count}
                  </div>
                </div>
                <div className="score-display">
                  {item.total_score ?? '-'}
                  <span className="score-max">/{item.max_total_score ?? '-'}</span>
                </div>
              </div>
            ))}
            {!submissions.length && <div className="empty-state">No submissions found</div>}
          </div>
        </div>
      )}

      {!loading && tab === 'grades' && (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Grades (Read-only)</h3>
          <div className="submissions-list">
            {grades.map((grade) => (
              <div className="submission-card" key={grade.id} style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{grade.criterion_name}</div>
                  <div className="submission-meta">
                    {grade.file_name} · {grade.instructor_email} · conf {Math.round((grade.confidence || 0) * 100)}%
                  </div>
                </div>
                <div className="score-display">
                  {grade.final_score}
                  <span className="score-max">/{grade.max_score} (AI {grade.ai_score})</span>
                </div>
              </div>
            ))}
            {!grades.length && <div className="empty-state">No grades found</div>}
          </div>
        </div>
      )}

      {!loading && tab === 'overrides' && (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Override History</h3>
          <div className="submissions-list">
            {overrides.map((item) => (
              <div className="submission-card" key={item.id} style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{item.file_name} · {item.criterion_name}</div>
                  <div className="submission-meta">
                    {item.overridden_by_email} · {new Date(item.created_at).toLocaleString()}
                  </div>
                  <div className="criterion-feedback" style={{ marginTop: 8 }}>{item.justification}</div>
                </div>
                <div className="score-display">
                  {item.new_score}
                  <span className="score-max"> (from {item.previous_score})</span>
                </div>
              </div>
            ))}
            {!overrides.length && <div className="empty-state">No overrides found</div>}
          </div>
        </div>
      )}

      {!loading && tab === 'audit' && (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Audit Events</h3>
          <div className="submissions-list">
            {logs.map((log) => (
              <div className="submission-card" key={log.id} style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{log.action}</div>
                  <div className="submission-meta">
                    {log.actor_email || 'system'} · {log.entity_type || 'n/a'}:{log.entity_id || 'n/a'} · {new Date(log.created_at).toLocaleString()}
                  </div>
                  {log.details && (
                    <pre style={{ marginTop: 8, fontSize: 12, color: 'var(--gray-700)', whiteSpace: 'pre-wrap' }}>
                      {JSON.stringify(log.details, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            ))}
            {!logs.length && <div className="empty-state">No audit logs found</div>}
          </div>
        </div>
      )}
    </div>
  );
}
