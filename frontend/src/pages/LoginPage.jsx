import React, { useState } from 'react';
import { GraduationCap, Mail, Lock, User } from 'lucide-react';
import { login, register } from '../api.js';

/* Inline illustration — academic papers / evaluation theme */
function HeroIllustration() {
  return (
    <svg viewBox="0 0 280 160" fill="none" xmlns="http://www.w3.org/2000/svg"
      style={{ width: '100%', maxWidth: 280, marginBottom: 8 }}>
      {/* Background circles */}
      <circle cx="140" cy="80" r="72" fill="#ede9fe" />
      <circle cx="140" cy="80" r="52" fill="#ddd6fe" />
      {/* Document stack */}
      <rect x="102" y="50" width="64" height="82" rx="5" fill="white" stroke="#7c3aed" strokeWidth="2"/>
      <rect x="96" y="44" width="64" height="82" rx="5" fill="white" stroke="#a78bfa" strokeWidth="1.5"/>
      <rect x="90" y="38" width="64" height="82" rx="5" fill="white" stroke="#c4b5fd" strokeWidth="1.5"/>
      {/* Lines on top doc */}
      <line x1="102" y1="57" x2="154" y2="57" stroke="#e5e7eb" strokeWidth="2.5" strokeLinecap="round"/>
      <line x1="102" y1="65" x2="154" y2="65" stroke="#e5e7eb" strokeWidth="2.5" strokeLinecap="round"/>
      <line x1="102" y1="73" x2="142" y2="73" stroke="#e5e7eb" strokeWidth="2.5" strokeLinecap="round"/>
      {/* Checkmark badge */}
      <circle cx="158" cy="104" r="14" fill="#22c55e"/>
      <polyline points="152,104 157,109 165,99" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      {/* Star sparks */}
      <circle cx="84" cy="52" r="4" fill="#fbbf24"/>
      <circle cx="196" cy="62" r="3" fill="#a78bfa"/>
      <circle cx="88" cy="108" r="2.5" fill="#34d399"/>
      <circle cx="200" cy="100" r="2" fill="#f87171"/>
    </svg>
  );
}

export default function LoginPage({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(email, name, password);
      }
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div style={{ textAlign: 'center', marginBottom: 8 }}>
          <HeroIllustration />
        </div>
        <div className="login-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <GraduationCap size={26} color="#7c3aed" strokeWidth={2} />
          AI Paper Evaluator
        </div>
        <div className="login-subtitle">Score academic papers against rubrics using AI</div>

        <div className="tabs">
          <button className={`tab ${mode === 'login' ? 'active' : ''}`} onClick={() => setMode('login')}>Sign In</button>
          <button className={`tab ${mode === 'register' ? 'active' : ''}`} onClick={() => setMode('register')}>Register</button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <div className="input-icon-wrap">
                <User size={15} className="input-icon" />
                <input id="register-name" className="form-input form-input-icon" type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Dr. Jane Smith" required />
              </div>
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Email</label>
            <div className="input-icon-wrap">
              <Mail size={15} className="input-icon" />
              <input id="login-email" className="form-input form-input-icon" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="instructor@university.edu" required />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <div className="input-icon-wrap">
              <Lock size={15} className="input-icon" />
              <input id="login-password" className="form-input form-input-icon" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
            </div>
          </div>
          <button id="login-submit" className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>
            {loading ? <span className="spinner" /> : (mode === 'login' ? 'Sign In' : 'Create Account')}
          </button>
        </form>

        {mode === 'login' && (
          <div style={{ marginTop: 16, fontSize: 13, color: 'var(--gray-400)', textAlign: 'center' }}>
            Demo: instructor@demo.com / demo123 · admin@demo.com / admin123 · viewer@demo.com / viewer123
          </div>
        )}
      </div>
    </div>
  );
}
