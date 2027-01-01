import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './App.css';

import Login from './pages/Login';
import Signup from './pages/Signup';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Messages from './pages/Messages';
import Search from './pages/Search';
import People from './pages/People';
import Settings from './pages/Settings';
import Notifications from './pages/notifications';
import Help from './pages/Help';
import ProtectedRoute from './components/ProtectedRoute';
import Sidebar from './components/Sidebar';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem('token'));
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 2100);
    return () => window.clearTimeout(timer);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsAuthenticated(false);
  };

  return (
    <Router>
      <Routes>
        <Route path="/login" element={isAuthenticated ? <Navigate to="/messages" replace /> : <Login setIsAuthenticated={setIsAuthenticated} />} />
        <Route path="/signup" element={isAuthenticated ? <Navigate to="/messages" replace /> : <Signup setIsAuthenticated={setIsAuthenticated} />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route element={<ProtectedRoute isAuthenticated={isAuthenticated} />}>
          <Route path="/messages" element={<AppLayout><Messages /></AppLayout>} />
          <Route path="/notifications" element={<AppLayout><Notifications /></AppLayout>} />
          <Route path="/search" element={<AppLayout><Search /></AppLayout>} />
          <Route path="/people" element={<AppLayout><People /></AppLayout>} />
          <Route path="/help" element={<AppLayout><Help /></AppLayout>} />
          <Route path="/settings" element={<AppLayout><Settings onLogout={handleLogout} /></AppLayout>} />
        </Route>

        <Route path="/" element={<Navigate to="/messages" replace />} />
        <Route path="*" element={<Navigate to="/messages" replace />} />
      </Routes>
      <div className={`boot-splash ${booting ? 'visible' : 'leaving'}`} aria-hidden={!booting}>
        <div className="boot-splash-content">
          <div className="boot-wordmark">Let's Chat</div>
        </div>
      </div>
    </Router>
  );
}

function AppLayout({ children }) {
  const location = useLocation();
  return (
    <div className="app-container">
      <Sidebar />
      <main className="main-content">
        <div key={location.pathname} className="page-transition">{children}</div>
      </main>
    </div>
  );
}

export default App;
