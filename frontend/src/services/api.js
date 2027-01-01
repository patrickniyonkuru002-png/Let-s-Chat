const configuredApiUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
const PROTOCOL = window.location.protocol === 'https:' ? 'https' : 'http';
const LOCAL_API_URL = `${PROTOCOL}://${window.location.hostname}:5000`;
const BASE_URL = configuredApiUrl || (import.meta.env.PROD ? 'https://let-s-chat-7vyz.onrender.com' : LOCAL_API_URL);
const API_URL = `${BASE_URL}/api`;

const getToken = () => localStorage.getItem('token');

const readableError = (value) => {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const message = item.msg || item.message || item.detail;
        const location = Array.isArray(item.loc) ? item.loc.filter((part) => typeof part === 'string').join('.') : '';
        if (typeof message === 'string') return location ? `${location}: ${message}` : message;
        return JSON.stringify(item);
      }
      return String(item);
    }).join('; ');
  }
  if (value && typeof value === 'object') {
    if (typeof value.message === 'string') return value.message;
    if (typeof value.detail === 'string') return value.detail;
    try { return JSON.stringify(value); } catch { return 'The server returned an unreadable error.'; }
  }
  return value == null ? '' : String(value);
};

const request = async (endpoint, options = {}) => {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
  } catch {
    throw new Error('Cannot reach server. Check your internet or backend.');
  }

  const data = await response.json().catch(() => ({}));

  if (response.status === 401) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
    throw new Error('Session expired. Please log in again.');
  }

  if (!response.ok) {
    const message = readableError(data.detail) || readableError(data.message) || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
};

export const authAPI = {
  signup: (userData) => request('/auth/signup', { method: 'POST', body: JSON.stringify(userData) }),
  confirmSignup: (email, code) => request('/auth/confirm-signup', { method: 'POST', body: JSON.stringify({ email, code }) }),
  resendSignupCode: (email) => request('/auth/resend-signup-code', { method: 'POST', body: JSON.stringify({ email }) }),
  login: (credentials) => request('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (email, code, newPassword) => request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, newPassword }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  requestDeleteAccount: () => request('/auth/account/request-delete', { method: 'POST' }),
  confirmDeleteAccount: (code) => request('/auth/account/confirm-delete', { method: 'POST', body: JSON.stringify({ code }) }),
};

export const userAPI = {
  getProfile: () => request('/users/profile', { method: 'GET' }),
  getUser: (id) => request(`/users/${id}`, { method: 'GET' }),
  updateProfile: (data) => request('/users/profile', { method: 'PUT', body: JSON.stringify(data) }),
  searchUsers: (q) => request(`/users/search?q=${encodeURIComponent(q)}`, { method: 'GET' }),
  listDirectory: () => request('/users/directory', { method: 'GET' }),
  follow: (id) => request(`/users/follow/${id}`, { method: 'POST' }),
  unfollow: (id) => request(`/users/follow/${id}`, { method: 'DELETE' }),
  getFollowers: () => request('/users/followers', { method: 'GET' }),
  getFollowing: () => request('/users/following', { method: 'GET' }),
};

const uploadFileInternal = async (file) => {
  const token = getToken();
  const fd = new FormData();
  fd.append('file', file);
  let res;
  try {
    res = await fetch(`${API_URL}/messages/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
  } catch { throw new Error('Network error — check internet or that backend is running'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Upload failed (${res.status})`);
  return data;
};

export const messageAPI = {
  getConversations: () => request('/messages/conversations', { method: 'GET' }),
  getMessages: (otherUserId) => request(`/messages/${otherUserId}`, { method: 'GET' }),
  sendMessage: (otherUserId, payload) => request(`/messages/${otherUserId}`, {
    method: 'POST',
    body: JSON.stringify(typeof payload === 'string' ? { message: payload } : payload),
  }),

  getGroupMessages: (conversationId) => request(`/messages/conversation/${conversationId}`, { method: 'GET' }),
  sendGroupMessage: (conversationId, payload) => request(`/messages/conversation/${conversationId}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  createGroup: (name, member_ids) => request('/messages/groups', {
    method: 'POST',
    body: JSON.stringify({ name, member_ids }),
  }),
  getGroupInfo: (conversationId) => request(`/messages/groups/${conversationId}`, { method: 'GET' }),
  addGroupMember: (conversationId, userId) => request(`/messages/groups/${conversationId}/members`, {
    method: 'POST',
    body: JSON.stringify({ user_id: userId }),
  }),
  removeGroupMember: (conversationId, userId) => request(`/messages/groups/${conversationId}/members/${userId}`, { method: 'DELETE' }),
  renameGroup: (conversationId, name) => request(`/messages/groups/${conversationId}/name`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  }),
  setGroupAvatar: (conversationId, avatar) => request(`/messages/groups/${conversationId}/avatar`, {
    method: 'PUT',
    body: JSON.stringify({ avatar }),
  }),
  deleteGroup: (conversationId) => request(`/messages/groups/${conversationId}`, { method: 'DELETE' }),

  uploadMedia: (file) => uploadFileInternal(file),
  uploadFile: (file) => uploadFileInternal(file),

  reactToMessage: (messageId, emoji) => request(`/messages/message/${messageId}/react`, {
    method: 'POST',
    body: JSON.stringify({ emoji }),
  }),

  editMessage: (messageId, content) => request(`/messages/message/${messageId}/edit`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  }),
  deleteForMe: (messageId) => request(`/messages/message/${messageId}/me`, { method: 'DELETE' }),
  deleteForEveryone: (messageId) => request(`/messages/message/${messageId}/everyone`, { method: 'DELETE' }),
  unsendMessage: (messageId) => request(`/messages/${messageId}`, { method: 'DELETE' }),
  pinMessage: (messageId, pinned) => request(`/messages/message/${messageId}/pin`, {
    method: 'PUT',
    body: JSON.stringify({ pinned }),
  }),

  getConversationSettings: (otherUserId) => request(`/messages/settings/${otherUserId}`, { method: 'GET' }),
  updateConversationSettings: (otherUserId, payload) => request(`/messages/settings/${otherUserId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  }),

  logCall: (payload) => request('/messages/call-log', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  markConversationRead: (otherUserId) => request(`/messages/${otherUserId}/mark-read`, { method: 'PUT' }),
  markGroupRead: (conversationId) => request(`/messages/conversation/${conversationId}/mark-read`, { method: 'PUT' }),
  deleteConversation: (otherUserId) => request(`/messages/${otherUserId}/conversation`, { method: 'DELETE' }),

  // Push notifications
  getPushPublicKey: () => request('/messages/push/public-key', { method: 'GET' }),
  subscribePush: (subscription) => request('/messages/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription),
  }),
  unsubscribePush: (endpoint) => request('/messages/push/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  }),
};

export const notificationAPI = {
  getNotifications: () => request('/notifications', { method: 'GET' }).catch(() => ({ notifications: [] })),
  markAsRead: (id) => request(`/notifications/${id}/read`, { method: 'PUT' }).catch(() => ({})),
  markAllAsRead: () => request('/notifications/read-all', { method: 'PUT' }).catch(() => ({})),
};

export const notesAPI = {
  list: () => request('/notes', { method: 'GET' }),
  mine: () => request('/notes/me', { method: 'GET' }),
  create: (payload) => request('/notes', {
    method: 'POST',
    body: JSON.stringify(typeof payload === 'string' ? { content: payload } : payload),
  }),
  remove: () => request('/notes', { method: 'DELETE' }),
  like: (noteId) => request(`/notes/${noteId}/like`, { method: 'POST' }),
};

export const supportAPI = {
  send: (problem) => request('/support/message', {
    method: 'POST',
    body: JSON.stringify({ problem }),
  }),
};

export const mediaUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `${BASE_URL}${path}`;
};

export default { authAPI, userAPI, messageAPI, notificationAPI, notesAPI, supportAPI, mediaUrl };
