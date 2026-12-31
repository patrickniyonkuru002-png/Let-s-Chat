import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userAPI } from '../services/api';
import { IconSearch } from '../components/Icons';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';

const Search = () => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState(
    JSON.parse(localStorage.getItem('user') || '{}')
  );

  useEffect(() => {
    const load = () => setCurrentUser(JSON.parse(localStorage.getItem('user') || '{}'));
    window.addEventListener('user-updated', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('user-updated', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const data = await userAPI.searchUsers(query);
        setResults((data.users || []).filter((u) => u.id !== currentUser.id));
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, currentUser.id]);

  const openChat = (user) => {
    navigate('/messages', { state: { openChatWith: user } });
  };

  return (
    <div className="search-page">
      <div className="search-page-inner">
        <div className="search-page-header">
          <h1 className="search-page-title">Search</h1>
          <p className="search-page-sub">Find people by username or name</p>
        </div>

        <div className="search-page-input-wrapper">
          <IconSearch width={20} height={20} />
          <input
            type="text"
            className="search-page-input"
            placeholder="Search users..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
        </div>

        <div className="search-page-results">
          {loading && <div className="search-page-hint">Searching…</div>}
          
          {!loading && q.trim() && results.length === 0 && (
            <div className="search-page-hint">No users found for "{q}"</div>
          )}

          {!q.trim() && (
            <div className="search-page-empty">
              <div className="search-page-empty-icon">
                <IconSearch width={40} height={40} />
              </div>
              <div className="search-page-empty-title">Search for people</div>
              <div className="search-page-empty-sub">
                Type a name or username to find someone and start chatting
              </div>
            </div>
          )}

          {results.map((u) => (
            <button
              key={u.id}
              className="search-result-card"
              onClick={() => openChat(u)}
            >
              <img
                src={u.avatar || DEFAULT_AVATAR}
                alt={u.username}
                className="search-result-avatar"
              />
              <div className="search-result-body">
                <div className="search-result-name">
                  {u.full_name || u.username}
                </div>
                <div className="search-result-handle">@{u.username}</div>
              </div>
              <div className="search-result-action">Message</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Search;