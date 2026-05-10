import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, Link } from 'react-router-dom';
import { isAuthenticated, getCurrentUser, logout, refreshCurrentUser } from './api.js';
import {
  GraduationCap, LayoutDashboard, BookOpen, Upload, ShieldCheck, LogOut, User,
} from 'lucide-react';
import LoginPage from './pages/LoginPage.jsx';
import UploadPage from './pages/UploadPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import SubmissionDetail from './pages/SubmissionDetail.jsx';
import RubricsPage from './pages/RubricsPage.jsx';
import AdminPanelPage from './pages/AdminPanelPage.jsx';

function ProtectedRoute({ children, role }) {
  const user = getCurrentUser();
  if (!isAuthenticated()) return <Navigate to="/login" />;
  if (role && user?.role !== role) return <Navigate to="/" />;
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
      <Link to="/" className="navbar-brand">
        <GraduationCap size={22} strokeWidth={2} />
        AI Paper Evaluator
      </Link>
      {user && (
        <div className="navbar-user">
          <User size={14} strokeWidth={2} style={{ color: 'var(--gray-300)' }} />
          <span>{user.name}</span>
          <span style={{ color: 'var(--gray-300)' }}>|</span>
          <Link to="/" className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <LayoutDashboard size={13} /> Dashboard
          </Link>
          <Link to="/rubrics" className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <BookOpen size={13} /> Rubrics
          </Link>
          <Link to="/upload" className="btn btn-sm btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Upload size={13} /> Upload
          </Link>
          {user?.role === 'ADMIN' && (
            <Link to="/admin" className="btn btn-sm btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={13} /> Admin
            </Link>
          )}
          <button className="btn btn-sm btn-secondary" onClick={handleLogout} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <LogOut size={13} /> Logout
          </button>
        </div>
      )}
    </nav>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(isAuthenticated());

  useEffect(() => {
    if (!authed) return;
    refreshCurrentUser().catch(() => {
      logout();
      setAuthed(false);
    });
  }, [authed]);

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
          <Route path="/admin" element={
            <ProtectedRoute role="ADMIN"><AdminPanelPage /></ProtectedRoute>
          } />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
