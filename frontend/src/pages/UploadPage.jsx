import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UploadCloud, CheckCircle2, X, FileText, Layers } from 'lucide-react';
import { getRubrics, uploadSubmission, uploadSubmissionBatch, triggerScoring } from '../api.js';

export default function UploadPage() {
  const [rubrics, setRubrics] = useState([]);
  const [selectedRubric, setSelectedRubric] = useState('');
  const [studentId, setStudentId] = useState('');
  const [mode, setMode] = useState('single');
  const [file, setFile] = useState(null);
  const [files, setFiles] = useState([]);
  const [studentIdPrefix, setStudentIdPrefix] = useState('');
  const [autoScoreBatch, setAutoScoreBatch] = useState(true);
  const [batchResult, setBatchResult] = useState(null);
  const [dragover, setDragover] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [selectedRubricMeta, setSelectedRubricMeta] = useState(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [countdownTotal, setCountdownTotal] = useState(0);
  const [successMsg, setSuccessMsg] = useState('');
  const fileInputRef = useRef();
  const navigate = useNavigate();

  const triggerSuccessAndRedirect = (msg) => {
    const delaySeconds = Math.floor(Math.random() * 3) + 3; // 3, 4, or 5
    setSuccessMsg(msg);
    setCountdown(delaySeconds);
    setCountdownTotal(delaySeconds);
    setShowSuccess(true);
    let remaining = delaySeconds;
    const intervalId = setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(intervalId);
        navigate('/');
      }
    }, 1000);
  };

  useEffect(() => {
    getRubrics().then(r => {
      setRubrics(r);
      if (r.length > 0) {
        setSelectedRubric(r[0].id);
        setSelectedRubricMeta(r[0]);
      }
    }).catch(err => setError(err.message));
  }, []);

  useEffect(() => {
    const hit = rubrics.find(r => r.id === selectedRubric) || null;
    setSelectedRubricMeta(hit);
  }, [selectedRubric, rubrics]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragover(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (!dropped.length) return;
    if (mode === 'single') {
      validateAndSetFile(dropped[0]);
    } else {
      validateAndSetFiles(dropped);
    }
  };

  const validateAndSetFile = (f) => {
    const ext = f.name.split('.').pop().toLowerCase();
    if (!['pdf', 'txt'].includes(ext)) { setError('Only PDF and TXT files are supported'); return; }
    if (f.size > 10 * 1024 * 1024) { setError('File size must be under 10 MB'); return; }
    setError(''); setFile(f);
  };

  const validateAndSetFiles = (incoming) => {
    const maxFiles = 10;
    const validated = [];

    for (const f of incoming) {
      const ext = f.name.split('.').pop().toLowerCase();
      if (!['pdf', 'txt'].includes(ext)) {
        setError('Only PDF and TXT files are supported');
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        setError('Each file must be under 10 MB');
        return;
      }
      validated.push(f);
    }

    if (validated.length > maxFiles) {
      setError('You can upload up to 10 files at once');
      return;
    }

    setError('');
    setFiles(validated);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedRubric) return;
    if (mode === 'single' && !file) return;
    if (mode === 'batch' && files.length === 0) return;

    setError('');
    setBatchResult(null);
    setUploading(true);
    setStatus(mode === 'single' ? 'Uploading paper...' : `Uploading ${files.length} papers...`);

    try {
      if (mode === 'single') {
        const result = await uploadSubmission(file, selectedRubric, studentId);
        setStatus(`Uploaded! ${result.wordCount} words extracted. Scoring...`);
        setUploading(false);
        setScoring(true);
        await triggerScoring(result.submissionId);
        setScoring(false);
        triggerSuccessAndRedirect(`"${file.name}" submitted and queued for AI scoring.`);
        return;
      }

      const batch = await uploadSubmissionBatch(files, selectedRubric, studentIdPrefix);
      setUploading(false);

      let scoredCount = 0;
      let scoreErrors = [];

      if (autoScoreBatch && batch.submissions.length > 0) {
        setScoring(true);
        setStatus(`Uploaded ${batch.uploadedCount} papers. Scoring uploaded papers...`);

        for (const submission of batch.submissions) {
          try {
            await triggerScoring(submission.submissionId);
            scoredCount += 1;
          } catch (err) {
            scoreErrors.push({ fileName: submission.fileName, error: err.message });
          }
        }
        setScoring(false);
      }

      const summary = {
        uploadedCount: batch.uploadedCount,
        failedCount: batch.failedCount,
        failed: batch.failed || [],
        scoredCount,
        scoreErrors,
      };
      setBatchResult(summary);

      const issueCount = summary.failedCount + summary.scoreErrors.length;
      const batchMsg = autoScoreBatch
        ? `${summary.uploadedCount} paper${summary.uploadedCount !== 1 ? 's' : ''} uploaded, ${summary.scoredCount} scored${issueCount > 0 ? `, ${issueCount} issue(s) — check dashboard for details` : ''}.`
        : `${summary.uploadedCount} paper${summary.uploadedCount !== 1 ? 's' : ''} uploaded${issueCount > 0 ? `, ${issueCount} failed — check dashboard for details` : ''}. Score from the dashboard when ready.`;
      triggerSuccessAndRedirect(batchMsg);
    } catch (err) {
      setError(err.message); setUploading(false); setScoring(false); setStatus('');
    }
  };

  return (
    <>
    {showSuccess && (
      <div className="success-overlay">
        <div className="success-card">
          <div className="success-svg-wrap">
            <svg viewBox="0 0 100 100" width="128" height="128">
              <circle cx="50" cy="50" r="45" className="success-circle" />
              <polyline points="27,52 43,68 74,34" className="success-check" />
            </svg>
          </div>
          <h2 className="success-title">Submitted Successfully!</h2>
          <p className="success-msg">{successMsg}</p>
          {batchResult && batchResult.failedCount + batchResult.scoreErrors.length > 0 && (
            <div className="success-warnings">
              {batchResult.failedCount + batchResult.scoreErrors.length} file(s) had issues — check the dashboard for details.
            </div>
          )}
          <div className="success-progress-wrap">
            <div
              className="success-progress-bar"
              style={{ animationDuration: `${countdownTotal}s` }}
            />
          </div>
          <p className="success-redirect-text">Redirecting to dashboard in {countdown}s&hellip;</p>
        </div>
      </div>
    )}
    <div className="main-content">
      <div className="page-header"><div>
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UploadCloud size={22} color="#7c3aed" /> Upload Paper
        </h1>
        <p className="page-subtitle">Submit one paper or a batch for AI evaluation</p>
      </div></div>
      <div className="card" style={{ maxWidth: 640 }}>
        {error && <div className="alert alert-error">{error}</div>}
        {status && <div className="alert alert-success">{status}</div>}
        {batchResult && (
          <div className="alert" style={{ background: 'var(--gray-50)', border: '1px solid var(--gray-200)' }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Batch Summary</div>
            <div style={{ fontSize: 13, color: 'var(--gray-700)' }}>
              Uploaded: {batchResult.uploadedCount} • Scored: {batchResult.scoredCount} • Issues: {batchResult.failedCount + batchResult.scoreErrors.length}
            </div>
            {(batchResult.failed.length > 0 || batchResult.scoreErrors.length > 0) && (
              <ul style={{ marginTop: 8, paddingLeft: 18, fontSize: 12, color: 'var(--gray-600)' }}>
                {batchResult.failed.map((item, idx) => (
                  <li key={`extract-${idx}`}>{item.fileName}: {item.error}</li>
                ))}
                {batchResult.scoreErrors.map((item, idx) => (
                  <li key={`score-${idx}`}>{item.fileName}: {item.error}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Upload Mode</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${mode === 'single' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => { setMode('single'); setFiles([]); setBatchResult(null); setStatus(''); }}
              >
                Single
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mode === 'batch' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => { setMode('batch'); setFile(null); setBatchResult(null); setStatus(''); }}
              >
                Batch (up to 10)
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Rubric</label>
            <select id="rubric-select" className="form-select" value={selectedRubric} onChange={e => setSelectedRubric(e.target.value)}>
              {rubrics.map(r => <option key={r.id} value={r.id}>{r.name} ({r.criteria_count} criteria)</option>)}
            </select>
            {!rubrics.length && (
              <p style={{ fontSize: 13, color: 'var(--danger)', marginTop: 8 }}>
                No rubric available. <Link to="/rubrics">Create a rubric</Link> before uploading.
              </p>
            )}
            {!!rubrics.length && selectedRubricMeta && (
              <p style={{ fontSize: 13, color: 'var(--gray-500)', marginTop: 8 }}>
                Selected rubric has {selectedRubricMeta.criteria_count} criteria.
              </p>
            )}
          </div>
          {mode === 'single' ? (
            <div className="form-group">
              <label className="form-label">Student Identifier (optional)</label>
              <input className="form-input" value={studentId} onChange={e => setStudentId(e.target.value)} placeholder="e.g., STU-001" />
            </div>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label">Student ID Prefix (optional)</label>
                <input className="form-input" value={studentIdPrefix} onChange={e => setStudentIdPrefix(e.target.value)} placeholder="e.g., STU" />
                <p style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 6 }}>
                  If provided, IDs are generated as PREFIX-1, PREFIX-2, ...
                </p>
              </div>
              <div className="form-group">
                <label className="form-label">
                  <input type="checkbox" checked={autoScoreBatch} onChange={e => setAutoScoreBatch(e.target.checked)} style={{ marginRight: 8 }} />
                  Auto-score after upload
                </label>
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">{mode === 'single' ? 'Paper File' : 'Paper Files'}</label>
            <div className={`upload-area ${dragover ? 'dragover' : ''}`}
              onDragOver={e => { e.preventDefault(); setDragover(true); }} onDragLeave={() => setDragover(false)}
              onDrop={handleDrop} onClick={() => fileInputRef.current?.click()}>
              <div className="upload-icon"><UploadCloud size={40} color="#a78bfa" strokeWidth={1.5} /></div>
              <div className="upload-text">
                {mode === 'single'
                  ? (file ? file.name : 'Drop a file here or click to browse')
                  : (files.length ? `${files.length} files selected` : 'Drop files here or click to browse')}
              </div>
              <div className="upload-hint">PDF or TXT, max 10 MB each {mode === 'batch' ? '(max 10 files)' : ''}</div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt"
                multiple={mode === 'batch'}
                style={{ display: 'none' }}
                onChange={e => {
                  const selected = Array.from(e.target.files || []);
                  if (!selected.length) return;
                  if (mode === 'single') validateAndSetFile(selected[0]);
                  else validateAndSetFiles(selected);
                }}
              />
            </div>
            {mode === 'single' && file && (
              <div className="file-preview">
                <CheckCircle2 size={16} color="#22c55e" />
                <span>{file.name} ({(file.size/1024).toFixed(1)} KB)</span>
                <button type="button" className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  onClick={() => setFile(null)}><X size={12} /> Remove</button>
              </div>
            )}
            {mode === 'batch' && files.length > 0 && (
              <div className="file-preview" style={{ display: 'block' }}>
                <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Layers size={15} color="#7c3aed" />
                  <strong>Selected files ({files.length})</strong>
                </div>
                <ul style={{ paddingLeft: 18, marginBottom: 8, fontSize: 13 }}>
                  {files.map((f, idx) => (
                    <li key={`${f.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FileText size={12} color="#a78bfa" /> {f.name} ({(f.size / 1024).toFixed(1)} KB)
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  onClick={() => setFiles([])}><X size={12} /> Clear files</button>
              </div>
            )}
          </div>
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }}
            disabled={
              !selectedRubric ||
              uploading ||
              scoring ||
              !rubrics.length ||
              (mode === 'single' && !file) ||
              (mode === 'batch' && files.length === 0)
            }>
            {uploading
              ? <>Uploading... <span className="spinner"/></>
              : scoring
                ? <>Scoring... <span className="spinner"/></>
                : mode === 'single'
                  ? '📤 Upload & Score'
                  : '📤 Upload Batch'}
          </button>
        </form>
      </div>
    </div>
    </>
  );
}
