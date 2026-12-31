import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { messageAPI, notificationAPI } from '../services/api';
import { IconChat, IconSettings, IconSearch, IconBell, IconInfo } from './Icons';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';
import Logo from './Logo';
import usePushNotifications from '../hooks/usePushNotifications';

const isActiveRecently = (ts) => {
  if (!ts) return false;
  return (Date.now() - new Date(ts).getTime()) < 600000;
};

const Sidebar = () => {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [notifCount, setNotifCount] = useState(0);
  const [user, setUser] = useState(null);
  const [isMobile, setIsMobile] = useState(false);

  // Push notifications — properly called inside the component
  const push = usePushNotifications();

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const load = () => {
      const stored = localStorage.getItem('user');
      if (stored) { try { setUser(JSON.parse(stored)); } catch {} }
    };
    load();
    window.addEventListener('user-updated', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('user-updated', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  const computeUnread = async () => {
    try {
      const data = await messageAPI.getConversations();
      setUnread((data.conversations || []).reduce((s, c) => s + (c.unread || 0), 0));
    } catch {}
  };

  const computeNotifs = async () => {
    try {
      const data = await notificationAPI.getNotifications();
      setNotifCount((data.notifications || []).length);
    } catch {}
  };

  useEffect(() => {
    computeUnread(); computeNotifs();
    const t = setInterval(() => { computeUnread(); computeNotifs(); }, 15000);
    const onChanged = () => computeUnread();
    window.addEventListener('unread-changed', onChanged);
    window.addEventListener('messages-read', onChanged);
    return () => {
      clearInterval(t);
      window.removeEventListener('unread-changed', onChanged);
      window.removeEventListener('messages-read', onChanged);
    };
  }, []);

  const navItems = [
    { path: '/messages', label: 'Chats', Icon: IconChat, badge: unread },
    { path: '/search', label: 'Search', Icon: IconSearch },
    { path: '/notifications', label: 'Notifications', Icon: IconBell, badge: notifCount },
    { path: '/help', label: 'Help', Icon: IconInfo },
    { path: '/settings', label: 'Settings', Icon: IconSettings },
  ];

  if (isMobile) {
    return (
      <nav className="mobile-tabbar">
        {navItems.map(({ path, label, Icon, badge }) => (
          <NavLink key={path} to={path} className={({ isActive }) => `mobile-tab ${isActive ? 'active' : ''}`}>
            <span className="mobile-tab-icon-wrap">
              <Icon width={22} height={22} />
              {badge > 0 && <span className="mobile-tab-badge">{badge}</span>}
            </span>
            <span className="mobile-tab-label">{label}</span>
          </NavLink>
        ))}
      </nav>
    );
  }

  const active = user && isActiveRecently(user.last_active_at || user.last_seen);

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <Logo size={36} radius={10} />
        <h1>Let's Chat</h1>
      </div>
      <nav className="sidebar-nav">
        {navItems.map(({ path, label, Icon, badge }) => (
          <NavLink key={path} to={path} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} title={label}>
            <span className="nav-icon"><Icon /></span>
            <span className="nav-label">{label}</span>
            {badge > 0 && <span className="nav-badge">{badge}</span>}
          </NavLink>
        ))}

        {/* Enable notifications button — only shows if push is supported and not yet subscribed */}
        {push.supported && !push.subscribed && (
          <button
            type="button"
            className="nav-item"
            onClick={push.requestAndSubscribe}
            title={push.error || 'Enable notifications'}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', width: '100%' }}
          >
            <span className="nav-icon" style={{ color: '#0095f6' }}>
              <IconBell width={20} height={20} />
            </span>
            <span className="nav-label" style={{ color: '#0095f6' }}>
              Enable notifications
            </span>
          </button>
        )}
      </nav>
      {user && (
        <div className="sidebar-user" onClick={() => navigate('/settings')} title="Open settings">
          <div className="sidebar-avatar-wrap">
            <img src={user.avatar || DEFAULT_AVATAR} alt={user.full_name || user.username} className="sidebar-user-avatar" key={user.avatar} />
            {active && <span className="sidebar-active-dot" title="Active" />}
          </div>
          <div className="sidebar-user-info">
            <div className="sidebar-user-name">{user.full_name || user.username}</div>
            <div className="sidebar-user-handle">@{user.username}</div>
          </div>
        </div>
      )}
    </aside>
  );
};

export default Sidebar;