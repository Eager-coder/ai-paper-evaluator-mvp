import React, { useEffect, useMemo, useState } from 'react';
import {
  createRubric,
  deleteRubric,
  duplicateRubric,
  getRubric,
  getRubrics,
  updateRubric,
} from '../api.js';

function emptyCriterion(sortOrder) {
  return {
    name: '',
    description: '',
    maxScore: 10,
    weight: 1,
    promptHint: '',
    sortOrder,
  };
}

function RubricEditor({ initial, onCancel, onSave, saving }) {
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [criteria, setCriteria] = useState(
    initial?.criteria?.length
      ? initial.criteria.map((c, idx) => ({
          name: c.name || '',
          description: c.description || '',
          maxScore: c.max_score || c.maxScore || 10,
          weight: c.weight || 1,
          promptHint: c.prompt_hint || c.promptHint || '',
          sortOrder: c.sort_order || c.sortOrder || idx + 1,
        }))
      : [emptyCriterion(1)]
  );
  const [error, setError] = useState('');

  const totalMax = useMemo(() => criteria.reduce((sum, c) => sum + Number(c.maxScore || 0), 0), [criteria]);

  const updateCriterion = (index, patch) => {
    setCriteria((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const addCriterion = () => {
    if (criteria.length >= 10) return;
    setCriteria((prev) => [...prev, emptyCriterion(prev.length + 1)]);
  };

  const removeCriterion = (index) => {
    if (criteria.length <= 1) return;
    setCriteria((prev) => prev.filter((_, i) => i !== index).map((c, i) => ({ ...c, sortOrder: i + 1 })));
  };

  const shiftCriterion = (index, direction) => {
    const next = [...criteria];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setCriteria(next.map((c, i) => ({ ...c, sortOrder: i + 1 })));
  };

  const submit = () => {
    if (!name.trim()) {
      setError('Rubric name is required');
      return;
    }
    if (criteria.length < 1) {
      setError('At least one criterion is required');
      return;
    }

    for (let i = 0; i < criteria.length; i += 1) {
      const c = criteria[i];
      if (!c.name.trim()) {
        setError(`Criterion ${i + 1} needs a name`);
        return;
      }
      const maxScore = Number(c.maxScore);
      if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 100) {
        setError(`Criterion ${i + 1} max score must be an integer between 1 and 100`);
        return;
      }
    }

    setError('');
    onSave({
      name: name.trim(),
      description: description.trim(),
      criteria: criteria.map((c, i) => ({
        ...c,
        name: c.name.trim(),
        description: c.description.trim(),
        promptHint: c.promptHint.trim(),
        maxScore: Number(c.maxScore),
        weight: Number(c.weight || 1),
        sortOrder: i + 1,
      })),
    });
  };

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{initial?.id ? 'Edit Rubric' : 'Create Rubric'}</div>
        {error && <div className="alert alert-error">{error}</div>}

        <div className="form-group">
          <label className="form-label">Rubric Name</label>
          <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., CS Essay Rubric" />
        </div>

        <div className="form-group">
          <label className="form-label">Description</label>
          <textarea className="form-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional rubric context" />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 14, color: 'var(--gray-600)' }}>
            Criteria: {criteria.length}/10 • Total Max Score: {totalMax}
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={addCriterion} disabled={criteria.length >= 10}>
            + Add Criterion
          </button>
        </div>

        <div style={{ maxHeight: 320, overflow: 'auto', paddingRight: 4 }}>
          {criteria.map((c, idx) => (
            <div key={`${idx}-${c.sortOrder}`} className="card" style={{ marginBottom: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 14 }}>Criterion {idx + 1}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => shiftCriterion(idx, -1)}>↑</button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => shiftCriterion(idx, 1)}>↓</button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => removeCriterion(idx)} disabled={criteria.length <= 1}>Remove</button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Name</label>
                <input className="form-input" value={c.name} onChange={(e) => updateCriterion(idx, { name: e.target.value })} />
              </div>

              <div className="form-group">
                <label className="form-label">Description</label>
                <input className="form-input" value={c.description} onChange={(e) => updateCriterion(idx, { description: e.target.value })} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Max Score</label>
                  <input className="form-input" type="number" min="1" max="100" value={c.maxScore} onChange={(e) => updateCriterion(idx, { maxScore: e.target.value })} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Weight</label>
                  <input className="form-input" type="number" min="0.1" step="0.1" value={c.weight} onChange={(e) => updateCriterion(idx, { weight: e.target.value })} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Prompt Hint</label>
                  <input className="form-input" value={c.promptHint} onChange={(e) => updateCriterion(idx, { promptHint: e.target.value })} />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Save Rubric'}</button>
        </div>
      </div>
    </div>
  );
}

export default function RubricsPage() {
  const [rubrics, setRubrics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editorState, setEditorState] = useState({ open: false, data: null });

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getRubrics();
      setRubrics(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => setEditorState({ open: true, data: null });

  const openEdit = async (id) => {
    try {
      const data = await getRubric(id);
      setEditorState({ open: true, data: { ...data.rubric, criteria: data.criteria } });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSave = async (payload) => {
    try {
      setSaving(true);
      if (editorState.data?.id) {
        await updateRubric(editorState.data.id, payload);
      } else {
        await createRubric(payload);
      }
      setEditorState({ open: false, data: null });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this rubric? This cannot be undone.')) return;
    try {
      await deleteRubric(id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDuplicate = async (id) => {
    try {
      await duplicateRubric(id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="main-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Rubric Manager</h1>
          <p className="page-subtitle">Create, edit, duplicate, and manage grading rubrics</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>+ New Rubric</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty-state"><span className="spinner" /></div>
      ) : rubrics.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🧪</div>
          <p>No rubrics available yet</p>
          <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={openCreate}>Create first rubric</button>
        </div>
      ) : (
        <div className="submissions-list">
          {rubrics.map((r) => {
            const isTemplate = !r.created_by;
            return (
              <div key={r.id} className="submission-card" style={{ cursor: 'default' }}>
                <div className="submission-info">
                  <div className="submission-name">{r.name}</div>
                  <div className="submission-meta">
                    {r.criteria_count} criteria • {isTemplate ? 'Default template' : 'Custom rubric'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button className="btn btn-sm btn-secondary" onClick={() => openEdit(r.id)} disabled={isTemplate}>Edit</button>
                  <button className="btn btn-sm btn-secondary" onClick={() => handleDuplicate(r.id)}>Duplicate</button>
                  <button className="btn btn-sm btn-danger" onClick={() => handleDelete(r.id)} disabled={isTemplate}>Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editorState.open && (
        <RubricEditor
          initial={editorState.data}
          onCancel={() => setEditorState({ open: false, data: null })}
          onSave={handleSave}
          saving={saving}
        />
      )}
    </div>
  );
}
