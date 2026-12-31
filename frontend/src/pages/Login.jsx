import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../services/api';
import { IconEye, IconEyeOff } from '../components/Icons';

const Login = ({ setIsAuthenticated }) => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await authAPI.login(formData);
      localStorage.setItem('token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setIsAuthenticated(true);
      navigate('/messages');
    } catch (err) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="split-login-container">
      <div className="split-left"></div>

      <div className="split-right">
        <div className="glass-login-box">
          <div className="glass-header">
            <h2 className="glass-title">Welcome back</h2>
            <p className="glass-subtitle">Sign in to continue your conversations</p>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="exact-form-group">
              <label className="glass-label">Email</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <input type="email" placeholder="you@example.com" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} required className="glass-input" />
              </div>
            </div>

            <div className="exact-form-group">
              <label className="glass-label">Password</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input type={showPassword ? 'text' : 'password'} placeholder="Enter your password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} required className="glass-input" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="exact-eye-btn">
                  {showPassword ? <IconEyeOff width={18} height={18} /> : <IconEye width={18} height={18} />}
                </button>
              </div>
            </div>

            <div className="exact-forgot-row">
              <Link to="/forgot-password" className="glass-forgot-link">Forgot password?</Link>
            </div>

            <button type="submit" disabled={loading} className="glass-submit-btn">
              {loading ? 'Signing in…' : (
                <>
                  Sign In
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 8 }}>
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </>
              )}
            </button>
          </form>

          <p className="glass-bottom-text">
            Don't have an account? <Link to="/signup" className="glass-bottom-link">Create one</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;