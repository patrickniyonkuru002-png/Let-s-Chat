import React, { useEffect, useRef, useState } from 'react';
import { messageAPI, userAPI } from '../services/api';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';
import { IconX, IconEdit, IconUsers } from './Icons';

const GroupSettingsModal = ({ conversationId, onClose, onUpdated, onDeleted }) => {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const myUser = JSON.parse(localStorage.getItem('user') || '{}');

  const loadGroup = async () => {
    setLoading(true);
    try {
      const data = await messageAPI.getGroupInfo(conversationId);
      setInfo(data);
      setName(data.name || '');
      setAvatar(data.avatar || null);
    } catch (e) { setError(e.message || 'Failed to load'); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadGroup(); }, [conversationId]);

  /* Search users for adding */
  useEffect(() => {
    const q = search.trim();
    if (!q) { setResults([]); return; }
    const t = setTimeout(async () => {
      try {
        const data = await userAPI.searchUsers(q);
        const currentIds = new Set((info?.members || []).map((m) => m.id));
        setResults((data.users || []).filter((u) => !currentIds.has(u.id)));
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [search, info]);

  const isAdmin = (info?.members || []).find((m) => m.id === myUser.id)?.is_admin;
  const isCreator = info?.created_by === myUser.id;

  const rename = async () => {
    if (!name.trim() || name === info.name) return;
    setBusy(true); setError('');
    try {
      await messageAPI.renameGroup(conversationId, name.trim());
      await loadGroup();
      onUpdated?.();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const handlePhotoPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { setError('Photo must be under 3 MB'); return; }
    setAvatarUploading(true); setError('');
    try {
      const uploaded = await messageAPI.uploadFile(file);
      await messageAPI.setGroupAvatar(conversationId, uploaded.url);
      setAvatar(uploaded.url);
      await loadGroup();
      onUpdated?.();
    } catch (err) { setError(err.message || 'Upload failed'); }
    finally { setAvatarUploading(false); }
  };

  const addMember = async (user) => {
    setBusy(true); setError('');
    try {
      await messageAPI.addGroupMember(conversationId, user.id);
      await loadGroup();
      setSearch('');
      setResults([]);
      onUpdated?.();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const removeMember = async (userId) => {
    if (!confirm('Remove this member from the group?')) return;
    setBusy(true); setError('');
    try {
      await messageAPI.removeGroupMember(conversationId, userId);
      await loadGroup();
      onUpdated?.();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const deleteGroup = async () => {
    if (!confirm('Delete this group for everyone? This can\'t be undone.')) return;
    setBusy(true); setError('');
    try {
      await messageAPI.deleteGroup(conversationId);
      onDeleted?.();
      onClose();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card group-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <span>Group settings</span>
          <button className="icon-btn" onClick={onClose}><IconX width={18} height={18} /></button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {loading ? <div style={{ padding: 20 }}>Loading…</div> : (
          <>
            {/* Group photo */}
            <div className="group-photo-row">
              <div className="group-photo-wrap">
                {avatar
                  ? <img src={avatar} alt="" className="group-photo-img" />
                  : <div className="group-photo-fallback"><IconUsers width={28} height={28} /></div>}
                {isAdmin && (
                  <>
                    <button className="group-photo-edit" onClick={() => fileRef.current?.click()} disabled={avatarUploading} title="Change photo">
                      <IconEdit width={14} height={14} />
                    </button>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePhotoPick} />
                  </>
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {isAdmin ? (
                  <>
                    <div className="form-label" style={{ marginBottom: 4 }}>Group name</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input type="text" className="form-input" value={name} onChange={(e) => setName(e.target.value)} style={{ height: 40 }} />
                      <button className="modal-btn primary" onClick={rename} disabled={busy || name === info.name || !name.trim()} style={{ height: 40, padding: '0 14px' }}>Save</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="form-label" style={{ marginBottom: 4 }}>{info.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Only admins can edit</div>
                  </>
                )}
              </div>
            </div>

            {/* Members list */}
            <div className="group-section-title">Members ({info.members.length})</div>
            <div className="group-members-list">
              {info.members.map((m) => (
                <div key={m.id} className="group-member-row">
                  <img src={m.avatar || DEFAULT_AVATAR} alt="" className="group-member-avatar" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="group-member-name">{m.full_name || m.username}</div>
                    <div className="group-member-handle">@{m.username}{m.is_admin ? ' · Admin' : ''}</div>
                  </div>
                  {isAdmin && m.id !== myUser.id && (
                    <button className="group-member-remove" onClick={() => removeMember(m.id)} disabled={busy} title="Remove">Remove</button>
                  )}
                </div>
              ))}
            </div>

            {/* Add member */}
            {isAdmin && (
              <>
                <div className="group-section-title">Add member</div>
                <input type="text" className="form-input" placeholder="Search users..." value={search} onChange={(e) => setSearch(e.target.value)} />
                {results.length > 0 && (
                  <div className="user-results">
                    {results.map((u) => (
                      <div key={u.id} className="user-result-row" onClick={() => addMember(u)}>
                        <img src={u.avatar || DEFAULT_AVATAR} alt="" className="user-result-avatar" />
                        <div className="user-result-name">{u.full_name || u.username}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Delete group */}
            {isCreator && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
                <button className="danger-btn" style={{ width: '100%' }} onClick={deleteGroup} disabled={busy}>
                  Delete group
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default GroupSettingsModal;