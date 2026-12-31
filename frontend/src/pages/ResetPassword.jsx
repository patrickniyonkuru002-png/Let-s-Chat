import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { authAPI } from '../services/api';
import { IconEye, IconEyeOff } from '../components/Icons';

const ResetPassword = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const prefilledEmail = location.state?.email || '';

  const [formData, setFormData] = useState({
    email: prefilledEmail,
    code: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCodeChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setFormData((prev) => ({ ...prev, code: digits }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      setLoading(false);
      return;
    }
    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters');
      setLoading(false);
      return;
    }
    if (formData.code.length !== 6) {
      setError('Enter the 6-digit code from your email');
      setLoading(false);
      return;
    }

    try {
      await authAPI.resetPassword(
        formData.email.trim().toLowerCase(),
        formData.code,
        formData.password
      );
      setSuccess('Password reset — redirecting to sign in…');
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.message || 'Failed to reset password');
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
            <h2 className="glass-title">Set new password</h2>
            <p className="glass-subtitle">Paste the code and pick a strong password</p>
          </div>

          {error && <div className="alert alert-error">{error}</div>}
          {success && <div className="alert alert-success">{success}</div>}

          <form onSubmit={handleSubmit}>
            <div className="exact-form-group">
              <label className="glass-label">Email</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  className="glass-input"
                />
              </div>
            </div>

            <div className="exact-form-group">
              <label className="glass-label">Reset code</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  type="text"
                  name="code"
                  placeholder="******"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={formData.code}
                  onChange={handleCodeChange}
                  required
                  className="glass-input"
                  style={{ letterSpacing: '0.3em', fontWeight: 700 }}
                />
              </div>
              <p style={{ fontSize: 12, color: '#888', marginTop: 6 }}>
                Code expires 120 seconds after it's sent.
              </p>
            </div>

            <div className="exact-form-group">
              <label className="glass-label">New password</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  className="glass-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="exact-eye-btn"
                >
                  {showPassword ? <IconEyeOff width={18} height={18} /> : <IconEye width={18} height={18} />}
                </button>
              </div>
            </div>

            <div className="exact-form-group">
              <label className="glass-label">Confirm new password</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  className="glass-input"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || formData.code.length !== 6}
              className="glass-submit-btn"
              style={{ marginTop: 8 }}
            >
              {loading ? 'Resetting…' : 'Reset password'}
            </button>
          </form>

          <p className="glass-bottom-text">
            <Link to="/login" className="glass-bottom-link">Back to sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;