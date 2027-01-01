import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userAPI } from '../services/api';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';

const getStoredUser = () => {
  try { return JSON.parse(localStorage.getItem('user') || '{}'); }
  catch { return {}; }
};

const readableValue = (value) => {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (!value || typeof value !== 'object') return '';
  for (const key of ['full_name', 'name', 'username', 'label', 'value']) {
    const text = readableValue(value[key]);
    if (text) return text;
  }
  return '';
};

const People = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const currentUser = getStoredUser();

  useEffect(() => {
    let active = true;
    userAPI.listDirectory()
      .then((data) => {
        if (active) setUsers(Array.isArray(data.users) ? data.users : []);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 422) {
          setError('The backend needs the latest update for the People directory. Deploy the backend update, then reload this page.');
        } else {
          setError(err.message || 'Could not load people.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const openChat = (person) => {
    if (person.id === currentUser.id) return;
    navigate('/messages', { state: { openChatWith: person } });
  };

  return (
    <div className="people-page">
      <div className="people-page-inner">
        <header className="people-page-header">
          <h1 className="people-page-title">People</h1>
          <p className="people-page-subtitle">
            {loading ? 'Loading registered users…' : error ? 'Could not load the user list' : `${users.length} registered ${users.length === 1 ? 'person' : 'people'}`}
          </p>
        </header>

        {loading ? (
          <div className="people-state">Loading people…</div>
        ) : error ? (
          <div className="people-state people-state-error">{error}</div>
        ) : users.length === 0 ? (
          <div className="people-state">No registered users yet.</div>
        ) : (
          <div className="people-list">
            {users.map((person, index) => {
              const id = person?.id;
              const username = readableValue(person?.username);
              const fullName = readableValue(person?.full_name);
              const isSelf = String(id) === String(currentUser.id);
              const displayName = fullName || username || `User ${index + 1}`;
              const avatar = typeof person?.avatar === 'string' ? person.avatar : DEFAULT_AVATAR;
              return (
                <button
                  type="button"
                  key={id ?? `person-${index}`}
                  className={`people-row ${isSelf ? 'is-self' : ''}`}
                  onClick={() => openChat(person)}
                  disabled={isSelf}
                  aria-label={`${index + 1}. ${displayName}${isSelf ? ', you' : ', message'}`}
                >
                  <span className="people-row-number">{index + 1}</span>
                  <img src={avatar} alt="" className="people-row-avatar" />
                  <span className="people-row-info">
                    <span className="people-row-name">{displayName}</span>
                    {username && <span className="people-row-handle">@{username}</span>}
                  </span>
                  <span className="people-row-action">{isSelf ? 'You' : 'Message'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default People;
