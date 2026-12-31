import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationAPI } from '../services/api';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';
import { IconBell } from '../components/Icons';

const Notifications = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await notificationAPI.getNotifications();
        setItems(data.notifications || []);
      } catch (e) { console.error(e); }
      finally { setLoading(false); }
    })();
  }, []);

  const openActor = (n) => {
    if (n.actor_id) navigate('/messages', { state: { openChatWith: { id: n.actor_id, username: n.actor_username, full_name: n.actor_name, avatar: n.actor_avatar } } });
  };

  const timeAgo = (iso) => {
    if (!iso) return '';
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    if (d < 60) return 'just now';
    if (d < 3600) return `${Math.floor(d / 60)}m ago`;
    if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
    return `${Math.floor(d / 86400)}d ago`;
  };

  return (
    <div className="settings-page">
      <div className="settings-inner">
        <div className="settings-header">
          <h1 className="settings-title">Notifications</h1>
          <p className="settings-subtitle">Likes, messages, and activity</p>
        </div>

        {loading ? (
          <div style={{ color: 'var(--text-secondary)' }}>Loading…</div>
        ) : items.length === 0 ? (
          <div className="settings-card" style={{ textAlign: 'center', padding: 48 }}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--gradient-brand-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <IconBell width={28} height={28} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>All caught up</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>You have no new notifications</div>
          </div>
        ) : (
          <div className="settings-card" style={{ padding: 12 }}>
            {items.map((n) => (
              <button key={n.id} className="notif-row" onClick={() => openActor(n)}>
                <img src={n.actor_avatar || DEFAULT_AVATAR} alt="" className="notif-avatar" />
                <div className="notif-body">
                  <div className="notif-text">{n.text}</div>
                  <div className="notif-time">{timeAgo(n.created_at)}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Notifications;