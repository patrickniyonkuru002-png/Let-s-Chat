import React, { useEffect, useState, useCallback } from 'react';
import { userAPI, authAPI } from '../services/api';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';
import {
  IconUser, IconBell, IconLogOut, IconEdit, IconLock, IconTrash,
} from '../components/Icons';

const broadcastUser = (user) => {
  localStorage.setItem('user', JSON.stringify(user));
  window.dispatchEvent(new Event('user-updated'));
};

const Settings = ({ onLogout }) => {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || '{}'));
  const [fullName, setFullName] = useState(user.full_name || '');
  const [avatar, setAvatar] = useState(user.avatar || DEFAULT_AVATAR);
  const [permissions, setPermissions] = useState({
    allowMessages: user.allow_messages ?? true,
    allowComments: user.allow_comments ?? true,
    allowTags: user.allow_tags ?? true,
    showOnline: user.show_online_status ?? true,
  });
  const [notifications, setNotifications] = useState({
    email: user.email_notifications ?? true,
    push: user.push_notifications ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(true);

  const [showAccountCenter, setShowAccountCenter] = useState(false);
  const [deleteStage, setDeleteStage] = useState('intro');
  const [deleteCode, setDeleteCode] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    userAPI.getProfile()
      .then((data) => {
        setUser(data);
        setFullName(data.full_name || '');
        setAvatar(data.avatar || DEFAULT_AVATAR);
        setPermissions({
          allowMessages: data.allow_messages ?? true,
          allowComments: data.allow_comments ?? true,
          allowTags: data.allow_tags ?? true,
          showOnline: data.show_online_status ?? true,
        });
        setNotifications({
          email: data.email_notifications ?? true,
          push: data.push_notifications ?? true,
        });
        broadcastUser(data);
      })
      .catch((e) => console.error(e))
      .finally(() => setLoading(false));
  }, []);

  const showToast = (msg, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 2200);
  };

  const handleAvatar = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { showToast('Image must be under 3 MB', true); return; }
    const reader = new FileReader();
    reader.onload = (ev) => setAvatar(ev.target.result);
    reader.readAsDataURL(file);
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const updated = await userAPI.updateProfile({ full_name: fullName, avatar });
      setUser(updated);
      broadcastUser(updated);
      showToast('Profile saved');
    } catch (err) {
      showToast(err.message || 'Failed to save', true);
    } finally {
      setSaving(false);
    }
  };

  const persistToggle = useCallback(async (payload) => {
    try {
      const updated = await userAPI.updateProfile(payload);
      setUser(updated);
      broadcastUser(updated);
    } catch (err) {
      showToast(err.message || 'Failed to save', true);
    }
  }, []);

  const onPermChange = (key, backendKey, value) => {
    setPermissions((p) => ({ ...p, [key]: value }));
    persistToggle({ [backendKey]: value });
  };

  const onNotificationChange = (key, backendKey, value) => {
    setNotifications((n) => ({ ...n, [key]: value }));
    persistToggle({ [backendKey]: value });
  };

  const handleDeleteCodeChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setDeleteCode(digits);
  };

  const requestDelete = async () => {
    setDeleteBusy(true); setDeleteError('');
    try { await authAPI.requestDeleteAccount(); setDeleteStage('code'); }
    catch (e) { setDeleteError(e.message); }
    finally { setDeleteBusy(false); }
  };

  const confirmDelete = async () => {
    if (deleteCode.length !== 6) { setDeleteError('Enter the 6-digit code'); return; }
    setDeleteBusy(true); setDeleteError('');
    try {
      await authAPI.confirmDeleteAccount(deleteCode);
      localStorage.removeItem('token'); localStorage.removeItem('user');
      window.location.href = '/login';
    } catch (e) { setDeleteError(e.message); }
    finally { setDeleteBusy(false); }
  };

  const closeAccountCenter = () => {
    setShowAccountCenter(false); setDeleteStage('intro');
    setDeleteCode(''); setDeleteError('');
  };

  if (loading) {
    return (
      <div className="settings-page">
        <div className="settings-inner">
          <div className="settings-header"><h1 className="settings-title">Settings</h1></div>
          <div style={{ color: 'var(--text-secondary)' }}>Loading…</div>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-page">
      <div className="settings-inner">
        <div className="settings-header">
          <h1 className="settings-title">Settings</h1>
          <p className="settings-subtitle">Manage your profile and preferences</p>
        </div>

        {toast && <div className={`alert ${toast.isError ? 'alert-error' : 'alert-success'}`}>{toast.msg}</div>}

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon"><IconUser width={16} height={16} /></div>
            <div className="settings-card-title">Profile</div>
          </div>
          <div className="profile-edit-row">
            <img src={avatar || DEFAULT_AVATAR} alt="Avatar" className="profile-avatar-large" key={avatar} />
            <div>
              <label htmlFor="avatar-upload" className="avatar-upload-btn">
                <IconEdit width={14} height={14} /> Change photo
              </label>
              <input id="avatar-upload" type="file" accept="image/*" hidden onChange={handleAvatar} />
              <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 8 }}>JPG or PNG · up to 3 MB</div>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Display name</label>
            <input type="text" className="form-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
          </div>
          <div className="form-group">
            <label className="form-label">Username</label>
            <input type="text" className="form-input" value={user.username || ''} disabled style={{ opacity: 0.6 }} />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input type="email" className="form-input" value={user.email || ''} disabled style={{ opacity: 0.6 }} />
          </div>
          <button className="btn btn-primary" onClick={saveProfile} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon"><IconLock width={16} height={16} /></div>
            <div className="settings-card-title">Permissions</div>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Allow messages</div></div>
            <label className="switch"><input type="checkbox" checked={permissions.allowMessages} onChange={(e) => onPermChange('allowMessages', 'allow_messages', e.target.checked)} /><span className="switch-track" /></label>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Allow comments</div></div>
            <label className="switch"><input type="checkbox" checked={permissions.allowComments} onChange={(e) => onPermChange('allowComments', 'allow_comments', e.target.checked)} /><span className="switch-track" /></label>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Show online status</div></div>
            <label className="switch"><input type="checkbox" checked={permissions.showOnline} onChange={(e) => onPermChange('showOnline', 'show_online_status', e.target.checked)} /><span className="switch-track" /></label>
          </div>
        </div>

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon"><IconBell width={16} height={16} /></div>
            <div className="settings-card-title">Notifications</div>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Email notifications</div></div>
            <label className="switch"><input type="checkbox" checked={notifications.email} onChange={(e) => onNotificationChange('email', 'email_notifications', e.target.checked)} /><span className="switch-track" /></label>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Push notifications</div></div>
            <label className="switch"><input type="checkbox" checked={notifications.push} onChange={(e) => onNotificationChange('push', 'push_notifications', e.target.checked)} /><span className="switch-track" /></label>
          </div>
        </div>

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon" style={{ background: 'rgba(255, 59, 48, 0.1)', color: 'var(--danger)' }}><IconTrash width={16} height={16} /></div>
            <div className="settings-card-title">Account Center</div>
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <div className="setting-label">Delete account</div>
              <div className="setting-desc">Permanently delete your account and data</div>
            </div>
            <button className="danger-btn" onClick={() => setShowAccountCenter(true)} style={{ width: 'auto', padding: '0 20px' }}>Open</button>
          </div>
        </div>

        <div className="settings-card">
          <div className="settings-card-header">
            <div className="settings-card-icon" style={{ background: 'rgba(255, 59, 48, 0.1)', color: 'var(--danger)' }}><IconLogOut width={16} height={16} /></div>
            <div className="settings-card-title">Sign out</div>
          </div>
          <div className="setting-row">
            <div className="setting-text"><div className="setting-label">Sign out of Let's Chat</div></div>
            <button className="danger-btn" onClick={onLogout} style={{ width: 'auto', padding: '0 20px' }}>Sign out</button>
          </div>
        </div>
      </div>

      {showAccountCenter && (
        <div className="modal-overlay" onClick={closeAccountCenter}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Account Center</div>
            {deleteStage === 'intro' && (
              <>
                <div className="modal-desc">This action is permanent. We will send a code to your email to verify.</div>
                {deleteError && <div className="alert alert-error">{deleteError}</div>}
                <div className="modal-actions">
                  <button className="modal-btn secondary" onClick={closeAccountCenter} disabled={deleteBusy}>Cancel</button>
                  <button className="modal-btn danger" onClick={requestDelete} disabled={deleteBusy}>{deleteBusy ? 'Sending…' : 'Delete account'}</button>
                </div>
              </>
            )}
            {deleteStage === 'code' && (
              <>
                <div className="modal-desc">Code sent to {user.email}. Check your inbox — it expires in 120 seconds.</div>
                {deleteError && <div className="alert alert-error">{deleteError}</div>}
                <input
                  type="text" className="form-input" placeholder="******"
                  inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}"
                  maxLength={6} value={deleteCode} onChange={handleDeleteCodeChange} autoFocus
                  style={{ letterSpacing: '0.3em', fontWeight: 700, textAlign: 'center' }}
                />
                <div className="modal-actions">
                  <button className="modal-btn secondary" onClick={closeAccountCenter} disabled={deleteBusy}>Cancel</button>
                  <button className="modal-btn danger" onClick={confirmDelete} disabled={deleteBusy || deleteCode.length !== 6}>{deleteBusy ? 'Deleting…' : 'Confirm'}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;