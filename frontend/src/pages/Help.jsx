import React, { useState } from 'react';
import { supportAPI } from '../services/api';
import { IconEdit } from '../components/Icons';

const Help = () => {
  const [problem, setProblem] = useState('');
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setSuccess('');
    setError('');
    if (!problem.trim()) {
      setError('Please describe your problem before sending.');
      return;
    }
    setSending(true);
    try {
      await supportAPI.send(problem.trim());
      setSuccess('Your message was sent. We will reply to your email soon.');
      setProblem('');
    } catch (err) {
      setError(err.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="settings-page">
      <div className="settings-inner">
        <div className="settings-header">
          <h1 className="settings-title">Help</h1>
          <p className="settings-subtitle">Tell us what's wrong and we'll reach out by email</p>
        </div>

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon"><IconEdit width={16} height={16} /></div>
            <div className="settings-card-title">Report a problem</div>
          </div>

          {error && <div className="alert alert-error">{error}</div>}
          {success && <div className="alert alert-success">{success}</div>}

          <form onSubmit={submit}>
            <div className="form-group">
              <label className="form-label">Describe your problem</label>
              <textarea
                className="form-input"
                rows={6}
                placeholder="Tell us what happened — the more detail, the faster we can help…"
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                maxLength={5000}
                style={{ minHeight: 140, resize: 'vertical' }}
              />
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 6, textAlign: 'right' }}>
                {problem.length} / 5000
              </div>
            </div>

            <button type="submit" disabled={sending || !problem.trim()} className="btn btn-primary">
              {sending ? 'Sending…' : 'Send message'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Help;