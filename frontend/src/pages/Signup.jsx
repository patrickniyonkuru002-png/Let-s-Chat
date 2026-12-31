import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../services/api';
import { IconEdit, IconEye, IconEyeOff } from '../components/Icons';

const Signup = ({ setIsAuthenticated }) => {
  const navigate = useNavigate();
  const fileRef = useRef(null);

  // Step 1 state
  const [formData, setFormData] = useState({ username: '', email: '', password: '', confirmPassword: '' });
  const [avatar, setAvatar] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Step 2 state
  const [step, setStep] = useState('form'); // 'form' | 'verify'
  const [pendingEmail, setPendingEmail] = useState('');
  const [code, setCode] = useState('');
  const [resending, setResending] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handlePhoto = (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { setError('Photo must be under 3 MB'); return; }
    const reader = new FileReader();
    reader.onload = (ev) => setAvatar(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfo('');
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
    try {
      const res = await authAPI.signup({
        username: formData.username,
        email: formData.email,
        password: formData.password,
        full_name: formData.username,
        avatar: avatar || undefined,
      });
      // Backend returns { message, email } — no JWT until confirm
      setPendingEmail(res.email || formData.email);
      setStep('verify');
      setInfo('We sent a 6-digit code to your email.');
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const data = await authAPI.confirmSignup(pendingEmail, code);
      localStorage.setItem('token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setIsAuthenticated(true);
      navigate('/messages');
    } catch (err) {
      setError(err.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError('');
    setInfo('');
    try {
      await authAPI.resendSignupCode(pendingEmail);
      setCode('');
      setInfo('A fresh code has been sent.');
    } catch (err) {
      setError(err.message || 'Could not resend code');
    } finally {
      setResending(false);
    }
  };

  const handleCodeChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
  };

  // ────────────────────────────────────────────────────────────────────────
  // Step 2: Verification screen
  // ────────────────────────────────────────────────────────────────────────
  if (step === 'verify') {
    return (
      <div className="split-login-container">
        <div className="split-left"></div>
        <div className="split-right">
          <div className="glass-login-box">
            <div className="glass-header">
              <h2 className="glass-title">Verify your email</h2>
              <p className="glass-subtitle">
                Enter the 6-digit code we sent to <b>{pendingEmail}</b>
              </p>
            </div>

            {error && <div className="alert alert-error">{error}</div>}
            {info && <div className="alert alert-success">{info}</div>}

            <form onSubmit={handleConfirm}>
              <div className="exact-form-group" style={{ marginBottom: 14 }}>
                <label className="glass-label">Verification code</label>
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
                    value={code}
                    onChange={handleCodeChange}
                    required
                    className="glass-input"
                    style={{ height: 40, letterSpacing: '0.3em', fontWeight: 700 }}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="glass-submit-btn"
                style={{ height: 42 }}
              >
                {loading ? 'Verifying…' : 'Verify & create account'}
              </button>
            </form>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="glass-bottom-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
              >
                {resending ? 'Sending…' : 'Resend code'}
              </button>
              <button
                type="button"
                onClick={() => { setStep('form'); setCode(''); setError(''); setInfo(''); }}
                className="glass-bottom-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
              >
                Change email
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // Step 1: Signup form
  // ────────────────────────────────────────────────────────────────────────
  return (
    <div className="split-login-container">
      <div className="split-left"></div>

      <div className="split-right">
        <div className="glass-login-box">
          <div className="glass-header">
            <h2 className="glass-title">Create account</h2>
            <p className="glass-subtitle">A few details and you're in</p>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            {/* Avatar Picker */}
            <div className="signup-avatar-row" style={{ paddingBottom: 12, marginBottom: 12 }}>
              <div className="signup-avatar-wrapper" style={{ width: 50, height: 50 }}>
                {avatar ? <img src={avatar} alt="Preview" className="signup-avatar-img" style={{ width: 50, height: 50 }} /> : <div className="signup-avatar-placeholder" style={{ width: 50, height: 50, fontSize: 18 }}><span>{(formData.username || 'U').charAt(0).toUpperCase()}</span></div>}
                <button type="button" className="signup-avatar-edit" style={{ width: 20, height: 20 }} onClick={() => fileRef.current?.click()}><IconEdit width={12} height={12} /></button>
              </div>
              <div>
                <div className="signup-avatar-label">{avatar ? 'Change photo' : 'Add profile photo'}</div>
                <div className="signup-avatar-hint">PNG or JPG, up to 3 MB</div>
              </div>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePhoto} />
            </div>

            <div className="exact-form-group" style={{ marginBottom: 10 }}>
              <label className="glass-label">Username</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                <input type="text" placeholder="Choose a username" value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} required className="glass-input" style={{ height: 40 }} />
              </div>
            </div>

            <div className="exact-form-group" style={{ marginBottom: 10 }}>
              <label className="glass-label">Email</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
                <input type="email" placeholder="you@example.com" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} required className="glass-input" style={{ height: 40 }} />
              </div>
            </div>

            <div className="exact-form-group" style={{ marginBottom: 10 }}>
              <label className="glass-label">Password</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <input type={showPassword ? 'text' : 'password'} placeholder="At least 6 characters" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} required className="glass-input" style={{ height: 40 }} />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="exact-eye-btn">
                  {showPassword ? <IconEyeOff width={16} height={16} /> : <IconEye width={16} height={16} />}
                </button>
              </div>
            </div>

            <div className="exact-form-group" style={{ marginBottom: 14 }}>
              <label className="glass-label">Confirm password</label>
              <div className="exact-input-wrapper">
                <svg className="exact-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <input type="password" placeholder="Repeat your password" value={formData.confirmPassword} onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })} required className="glass-input" style={{ height: 40 }} />
              </div>
            </div>

            <button type="submit" disabled={loading} className="glass-submit-btn" style={{ height: 42 }}>
              {loading ? 'Sending code…' : (
                <>
                  Create account
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 8 }}><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
                </>
              )}
            </button>
          </form>

          <p className="glass-bottom-text" style={{ marginTop: 16 }}>
            Already have an account? <Link to="/login" className="glass-bottom-link">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Signup;