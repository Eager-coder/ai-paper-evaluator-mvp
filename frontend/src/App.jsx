import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, Link } from 'react-router-dom';
import { isAuthenticated, getCurrentUser, logout } from './api.js';
import LoginPage from './pages/LoginPage.jsx';
import UploadPage from './pages/UploadPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import SubmissionDetail from './pages/SubmissionDetail.jsx';
import RubricsPage from './pages/RubricsPage.jsx';

function ProtectedRoute({ children }) {
  if (!isAuthenticated()) return <Navigate to="/login" />;
  return children;
}

function Navbar({ onLogout }) {
  const user = getCurrentUser();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    onLogout();
    navigate('/login');
  };

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">📋 AI Paper Evaluator</Link>
      {user && (
        <div className="navbar-user">
          <span>{user.name}</span>
          <span style={{ color: 'var(--gray-300)' }}>|</span>
          <Link to="/" className="btn btn-sm btn-secondary">Dashboard</Link>
          <Link to="/rubrics" className="btn btn-sm btn-secondary">Rubrics</Link>
          <Link to="/upload" className="btn btn-sm btn-primary">+ Upload</Link>
          <button className="btn btn-sm btn-secondary" onClick={handleLogout}>Logout</button>
        </div>
      )}
    </nav>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(isAuthenticated());

  return (
    <BrowserRouter>
      <div className="app">
        {authed && <Navbar onLogout={() => setAuthed(false)} />}
        <Routes>
          <Route path="/login" element={
            authed ? <Navigate to="/" /> : <LoginPage onLogin={() => setAuthed(true)} />
          } />
          <Route path="/" element={
            <ProtectedRoute><DashboardPage /></ProtectedRoute>
          } />
          <Route path="/upload" element={
            <ProtectedRoute><UploadPage /></ProtectedRoute>
          } />
          <Route path="/rubrics" element={
            <ProtectedRoute><RubricsPage /></ProtectedRoute>
          } />
          <Route path="/submissions/:id" element={
            <ProtectedRoute><SubmissionDetail /></ProtectedRoute>
          } />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
