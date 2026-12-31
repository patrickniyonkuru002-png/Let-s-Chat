import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { messageAPI, notesAPI, userAPI } from '../services/api';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';
import useSocket from '../hooks/useSocket';
import {
  IconSearch, IconSend, IconChat, IconNewMessage, IconSendOutline,
  IconPhone, IconVideo, IconMic, IconMore, IconReply, IconX,
  IconPin, IconTrash, IconEdit, IconSticker, IconImage, IconMusic,
  IconUsers, IconPlus, IconSmile,
} from '../components/Icons';
import MessageMenu from '../components/MessageMenu';
import VoiceRecorder from '../components/VoiceRecorder';
import VoiceBubble from '../components/VoiceBubble';
import CallOverlay from '../components/CallOverlay';
import TypingDots from '../components/TypingDots';
import EmojiPicker from '../components/EmojiPicker';
import StickerPicker from '../components/StickerPicker';
import ImageMessage from '../components/ImageMessage';
import MusicPicker from '../components/MusicPicker';
import NoteViewerPlayer from '../components/NoteViewerPlayer';
import GroupSettingsModal from '../components/GroupSettingsModal';

/* ─── Swipeable bubble ─── */
const SwipeableBubble = ({ mine, onReply, menuOpen, children }) => {
  const [offset, setOffset] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const startXRef = useRef(null);
  const startYRef = useRef(null);
  const threshold = 60;

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const onTouchStart = (e) => {
    if (!isMobile) return;
    const t = e.touches[0];
    startXRef.current = t.clientX;
    startYRef.current = t.clientY;
  };

  const onTouchMove = (e) => {
    if (!isMobile || startXRef.current === null) return;
    const t = e.touches[0];
    const dx = t.clientX - startXRef.current;
    const dy = t.clientY - startYRef.current;
    if (Math.abs(dy) > Math.abs(dx)) return;
    if (mine && dx < 0) setOffset(Math.max(-80, dx));
    if (!mine && dx > 0) setOffset(Math.min(80, dx));
  };

  const onTouchEnd = () => {
    if (!isMobile) return;
    if ((mine && offset <= -threshold) || (!mine && offset >= threshold)) {
      onReply();
    }
    setOffset(0);
    startXRef.current = null;
    startYRef.current = null;
  };

  return (
    <div
      className={`swipe-wrap ${mine ? 'swipe-mine' : 'swipe-received'} ${menuOpen ? 'swipe-menu-open' : ''}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        transform: `translateX(${offset}px)`,
        transition: offset === 0 ? 'transform 0.2s ease' : 'none',
      }}
    >
      {children}
    </div>
  );
};

/* ─── Helpers ─── */
const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const formatLastSeen = (lastSeenIso, now = Date.now()) => {
  if (!lastSeenIso) return 'Offline';
  // Backend timestamps without an explicit zone are stored as UTC.
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(lastSeenIso);
  const then = new Date(hasTimezone ? lastSeenIso : `${lastSeenIso}Z`).getTime();
  if (!Number.isFinite(then)) return 'Offline';
  const diffSec = Math.max(0, Math.floor((now - then) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `Active ${diffSec}s ago`;
  if (diffSec < 3600) return `Active ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Active ${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `Active ${days}d ago`;
  if (days < 30) return `Active ${Math.floor(days / 7)}w ago`;
  if (days < 365) return `Active ${Math.floor(days / 30)}mo ago`;
  return `Active ${Math.floor(days / 365)}y ago`;
};

const isRecentlyActive = (person, now = Date.now()) => {
  if (!person?.online || !person?.last_seen) return false;
  const value = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(person.last_seen)
    ? person.last_seen
    : `${person.last_seen}Z`;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) && now - timestamp < 2 * 60 * 1000;
};

const dayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dayLabel = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString([], sameYear ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });
};
const bubbleTime = (iso) => iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';

const maybeConfetti = (text) => {
  if (!/\b(happy birthday|happy bday|hb)\b/i.test(text)) return;
  const colors = ['#0095f6', '#7c3aed', '#ec4899', '#34c759', '#ff9500', '#ffcc00'];
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';
    el.style.left = Math.random() * 100 + 'vw';
    el.style.background = colors[Math.floor(Math.random() * colors.length)];
    el.style.animationDuration = (1.8 + Math.random() * 1.2) + 's';
    el.style.animationDelay = (Math.random() * 0.25) + 's';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }
};

let _audioCtx = null;
const ensureAudio = () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!_audioCtx) _audioCtx = new AC();
    if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
    return _audioCtx;
  } catch { return null; }
};
const playPingSound = () => {
  try {
    const ctx = ensureAudio(); if (!ctx) return;
    [880, 660].forEach((freq, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.08 + 0.22);
      o.start(ctx.currentTime + i * 0.08);
      o.stop(ctx.currentTime + i * 0.08 + 0.25);
    });
  } catch {}
};

const isNoteLive = (n) => {
  if (!n?.created_at) return true;
  return (Date.now() - new Date(n.created_at).getTime()) < 24 * 3600 * 1000;
};

const NoteBubble = ({ note }) => {
  const hasMusic = !!note.music_title;
  return (
    <div className="note-bubble-content">
      {hasMusic ? (
        <>
          <div className="note-music-title"><span className="note-bars">▎▎</span> {note.music_title}</div>
          {note.music_artist && <div className="note-music-artist">{note.music_artist}</div>}
          {note.content && <div className="note-text">{note.content}</div>}
        </>
      ) : (
        note.content && <div className="note-text">{note.content}</div>
      )}
    </div>
  );
};

const Messages = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [forwardMessage, setForwardMessage] = useState(null);
  const [forwarding, setForwarding] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [activeCall, setActiveCall] = useState(null);
  const [toasts, setToasts] = useState([]);

  const [myNote, setMyNote] = useState(null);
  const [notes, setNotes] = useState([]);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteDraft, setNoteDraft] = useState({ content: '', music: null });
  const [noteBusy, setNoteBusy] = useState(false);
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [viewingNote, setViewingNote] = useState(null);
  const [playingNoteId, setPlayingNoteId] = useState(null);

  const [showNewMessage, setShowNewMessage] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [currentUser, setCurrentUser] = useState(JSON.parse(localStorage.getItem('user') || '{}'));

  const [typingUsers, setTypingUsers] = useState([]);
  const [recordingUsers, setRecordingUsers] = useState([]);
  const [nowTick, setNowTick] = useState(Date.now());
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [atBottom, setAtBottom] = useState(true);

  const messagesContainerRef = useRef(null);
  const textareaRef = useRef(null);
  const selectedRef = useRef(selected);
  const callRef = useRef(activeCall);
  const localTypingTimerRef = useRef(null);
  const remoteTypingTimersRef = useRef(new Map());
  const sentTypingRef = useRef(false);
  const fileInputRef = useRef(null);
  const lastScrolledMessageIdRef = useRef(null);   // ← prevents "dancing"

  useEffect(() => { selectedRef.current = selected; }, [selected]);
  useEffect(() => { callRef.current = activeCall; }, [activeCall]);
  useEffect(() => { const t = setInterval(() => setNowTick(Date.now()), 10000); return () => clearInterval(t); }, []);
  useEffect(() => {
    document.body.classList.toggle('call-active', Boolean(activeCall));
    return () => document.body.classList.remove('call-active');
  }, [activeCall]);
  useEffect(() => {
    document.body.classList.toggle('chat-open', Boolean(selected));
    return () => document.body.classList.remove('chat-open');
  }, [selected]);

  useEffect(() => {
    const unlock = () => ensureAudio();
    window.addEventListener('click', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('click', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  useEffect(() => {
    const load = () => setCurrentUser(JSON.parse(localStorage.getItem('user') || '{}'));
    window.addEventListener('user-updated', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('user-updated', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  const resizeTextarea = () => {
    const ta = textareaRef.current; if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 22 * 4 + 20) + 'px';
  };
  useEffect(() => { resizeTextarea(); }, [newMessage]);

  const totalUnread = useMemo(() => conversations.reduce((s, c) => s + (c.unread || 0), 0), [conversations]);
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) Let's Chat` : "Let's Chat";
    return () => { document.title = "Let's Chat"; };
  }, [totalUnread]);

  const addToast = (msg, opts = {}) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((t) => [...t, { id, msg, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || 4000);
  };

  const loadConversations = useCallback(async (initial = false) => {
    if (initial) setConversationsLoading(true);
    try {
      const data = await messageAPI.getConversations();
      setConversations(data.conversations || []);
      window.dispatchEvent(new Event('unread-changed'));
    } catch (e) { console.error(e); }
    finally { if (initial) setConversationsLoading(false); }
  }, []);

  const loadNotes = async () => {
    try {
      const [allRes, mineRes] = await Promise.all([notesAPI.list(), notesAPI.mine()]);
      const liveMine = mineRes.note && isNoteLive(mineRes.note) ? mineRes.note : null;
      setMyNote(liveMine);
      const liveOthers = (allRes.notes || []).filter(
        (n) => n.user_id !== currentUser.id && isNoteLive(n)
      );
      setNotes(liveOthers);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    loadConversations(true); loadNotes();
    const t = setInterval(loadNotes, 30000);
    return () => clearInterval(t);
  }, [loadConversations]);

  const isGroup = selected?.is_group === true;
  const selectedId = selected?.id;
  const selectedConversationId = selected?.conversation_id;
  const selectedIsGroup = selected?.is_group === true;
  const remoteIsTyping = !!selected && typingUsers.some((id) => selected.is_group || id === String(selected.id));
  const remoteIsRecording = !!selected && recordingUsers.some((id) => selected.is_group || id === String(selected.id));

  const onSocketEvent = useCallback((data) => {
    if (!data) return;
    if (data.type === 'presence') {
      setConversations(prev => prev.map(c => String(c.id) === String(data.user_id)
        ? { ...c, online: data.online, last_seen: data.last_seen || c.last_seen }
        : c));
      setSelected(prev => (prev && String(prev.id) === String(data.user_id))
        ? { ...prev, online: data.online, last_seen: data.last_seen || prev.last_seen }
        : prev);
      return;
    }
    if (data.type === 'webrtc:offer' || data.type === 'webrtc:answer' || data.type === 'webrtc:ice') {
      window.dispatchEvent(new CustomEvent('webrtc-signal', { detail: data })); return;
    }
    if (data.type === 'typing') {
      const sel = selectedRef.current;
      const matches = sel && (sel.is_group
        ? String(data.conversation_id) === String(sel.conversation_id)
        : String(data.user_id) === String(sel.id));
      if (matches) {
        const userId = String(data.user_id);
        if (userId === String(currentUser.id)) return;
        const isVoiceRecording = data.typing_mode === 'voice';
        const stateKey = `${isVoiceRecording ? 'voice:' : 'text:'}${userId}`;
        const timers = remoteTypingTimersRef.current;
        clearTimeout(timers.get(stateKey));
        const updateUsers = isVoiceRecording ? setRecordingUsers : setTypingUsers;
        if (data.is_typing) {
          updateUsers((prev) => prev.includes(userId) ? prev : [...prev, userId]);
          timers.set(stateKey, setTimeout(() => {
            updateUsers((prev) => prev.filter((id) => id !== userId));
            timers.delete(stateKey);
          }, 4000));
        } else {
          updateUsers((prev) => prev.filter((id) => id !== userId));
          timers.delete(stateKey);
        }
      }
      return;
    }
    if (data.type === 'message' && data.message) {
      const sel = selectedRef.current;
      const incoming = data.message;
      const isFromOther = incoming.sender_id !== currentUser.id;
      const isCurrentConversation = !!sel && (sel.is_group
        ? String(incoming.conversation_id) === String(sel.conversation_id)
        : String(incoming.sender_id) === String(sel.id));
      if (isCurrentConversation) {
        setMessages((prev) => prev.some((m) => String(m.id) === String(incoming.id)) ? prev : [...prev, incoming]);
        setTypingUsers((prev) => prev.filter((id) => id !== String(incoming.sender_id)));
        setRecordingUsers((prev) => prev.filter((id) => id !== String(incoming.sender_id)));
        if (sel.is_group) {
          messageAPI.markGroupRead(sel.conversation_id).catch(() => {});
        } else {
          messageAPI.markConversationRead(sel.id).catch(() => {});
        }
      }
      if (isFromOther) {
        const conv = conversations.find(c => c.id === incoming.sender_id);
        if (!conv?.muted) {
          playPingSound();
          if (document.hidden || !sel || sel.id !== incoming.sender_id) {
            const fromName = conv?.user || 'Someone';
            addToast(`New message from ${fromName}`, { avatar: conv?.avatar, onClick: () => { if (conv) setSelected(conv); } });
          }
        }
      }
      loadConversations(); return;
    }
    if (data.type === 'message:read') {
      const sel = selectedRef.current;
      if (sel && data.reader_id === sel.id) {
        const ids = new Set(data.message_ids || []);
        setMessages((prev) => prev.map((m) => ids.has(m.id) ? { ...m, is_read: true } : m));
        if (editing && ids.has(editing.id)) {
          setEditing(null);
          setNewMessage('');
          addToast('That message was seen and can no longer be edited');
        }
      }
      return;
    }
    if (data.type === 'call:invite') {
      if (callRef.current) return;
      setActiveCall({
        id: data.call_id, type: data.call_type || 'audio', direction: 'incoming', status: 'ringing',
        user: { id: data.from_user_id, username: data.from_username, full_name: data.from_full_name, avatar: data.from_avatar },
      });
      return;
    }
    if (data.type === 'call:accept') {
      setActiveCall((prev) => prev && prev.direction === 'outgoing' ? { ...prev, status: 'connected' } : prev);
      return;
    }
    if (data.type === 'call:end') {
      setActiveCall(null);
      if (data.message) {
        const sel = selectedRef.current;
        if (sel && (data.message.sender_id === sel.id || data.message.conversation_id === sel.conversation_id)) {
          setMessages((prev) => [...prev, data.message]);
        }
      }
      loadConversations(); return;
    }
  }, [loadConversations, conversations, currentUser.id, editing]);

  const { send: wsSend } = useSocket(onSocketEvent);

  const notifyTyping = (isTyping) => {
    if (!selected || (!isGroup && !selected.id)) return;
    const destination = isGroup
      ? { conversation_id: selected.conversation_id }
      : { recipient_id: selected.id };
    if (isTyping && !sentTypingRef.current) {
      wsSend({ type: 'typing', ...destination, is_typing: true });
      sentTypingRef.current = true;
    }
    if (!isTyping && sentTypingRef.current) {
      wsSend({ type: 'typing', ...destination, is_typing: false });
      sentTypingRef.current = false;
    }
  };

  const notifyVoiceRecording = (isRecording) => {
    if (!selected || (!isGroup && !selected.id)) return;
    const destination = isGroup
      ? { conversation_id: selected.conversation_id }
      : { recipient_id: selected.id };
    wsSend({ type: 'typing', ...destination, is_typing: isRecording, typing_mode: 'voice' });
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setNewMessage(val);
    if (val.trim()) { notifyTyping(true); clearTimeout(localTypingTimerRef.current); localTypingTimerRef.current = setTimeout(() => notifyTyping(false), 1500); }
    else notifyTyping(false);
  };

  useEffect(() => {
    clearTimeout(localTypingTimerRef.current);
    sentTypingRef.current = false;
    if (!selectedId && !selectedConversationId) return;
    let cancelled = false;
    setMessagesLoading(true);
    setTypingUsers([]);
    setRecordingUsers([]);
    remoteTypingTimersRef.current.forEach((timer) => clearTimeout(timer));
    remoteTypingTimersRef.current.clear();
    setEditing(null); setReplyTo(null);
    setAtBottom(true);
    setMessages([]);
    lastScrolledMessageIdRef.current = null;
    (async () => {
      try {
        if (selectedIsGroup && selectedConversationId) {
          const data = await messageAPI.getGroupMessages(selectedConversationId);
          if (cancelled) return;
          setMessages(data.messages || []);
          try { await messageAPI.markGroupRead(selectedConversationId); } catch {}
        } else {
          const data = await messageAPI.getMessages(selectedId);
          if (cancelled) return;
          setMessages(data.messages || []);
          try { await messageAPI.markConversationRead(selectedId); } catch {}
        }
        if (cancelled) return;
        setConversations((prev) => prev.map((c) => c.conversation_id === selectedConversationId ? { ...c, unread: 0 } : c));
        window.dispatchEvent(new Event('messages-read'));
      } catch (e) { console.error(e); }
      finally { if (!cancelled) setMessagesLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [selectedId, selectedConversationId, selectedIsGroup]);

  /* ── Scroll fix: only scroll to bottom when YOUR OWN new message arrives OR you're already at bottom ── */
  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(distanceFromBottom < 80);
  };

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last) return;

    // Only scroll on YOUR messages or if you're at bottom
    const isMyNewMessage = last.sender_id === currentUser.id;
    if ((isMyNewMessage || atBottom) && lastScrolledMessageIdRef.current !== last.id) {
      lastScrolledMessageIdRef.current = last.id;
      requestAnimationFrame(() => {
        const container = messagesContainerRef.current;
        if (!container) return;
        container.scrollTo({
          top: container.scrollHeight,
          behavior: isMyNewMessage ? 'smooth' : 'auto',
        });
      });
    }
  }, [messages, atBottom, currentUser.id]);

  const sendText = async () => {
    if (!selected) return;
    if (editing) {
      const content = newMessage.trim(); if (!content) return;
      setSending(true);
      try {
        const saved = await messageAPI.editMessage(editing.id, content);
        setMessages((prev) => prev.map((m) => m.id === editing.id ? saved : m));
        setNewMessage(''); setEditing(null);
      } catch (e) { addToast(e.message || 'Edit failed', { error: true }); }
      finally { setSending(false); }
      return;
    }
    if (!newMessage.trim()) return;
    const text = newMessage.trim();
    setSending(true); setNewMessage(''); notifyTyping(false);
    const optimistic = {
      id: `tmp-${Date.now()}`, sender_id: currentUser.id, content: text, message_type: 'text',
      reply_to: replyTo, created_at: new Date().toISOString(), is_read: false, reactions: [],
    };
    setMessages((prev) => [...prev, optimistic]); setReplyTo(null);
    maybeConfetti(text);
    try {
      const saved = isGroup
        ? await messageAPI.sendGroupMessage(selected.conversation_id, { message: text, message_type: 'text', reply_to_id: optimistic.reply_to?.id })
        : await messageAPI.sendMessage(selected.id, { message: text, message_type: 'text', reply_to_id: optimistic.reply_to?.id });
      setMessages((prev) => prev.map((m) => m.id === optimistic.id ? { ...saved, is_read: false } : m));
      loadConversations();
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setNewMessage(text);
    } finally {
      setSending(false);
    }
  };

  const sendVoice = async ({ dataUrl, duration }) => {
    if (!selected) return;
    setShowRecorder(false); setSending(true);
    const optimistic = {
      id: `tmp-${Date.now()}`, sender_id: currentUser.id, content: dataUrl,
      message_type: 'voice', voice_duration: duration, reply_to: replyTo,
      created_at: new Date().toISOString(), is_read: false, reactions: [],
    };
    setMessages((prev) => [...prev, optimistic]); setReplyTo(null);
    try {
      const payload = { message: dataUrl, message_type: 'voice', voice_duration: duration, reply_to_id: optimistic.reply_to?.id };
      const saved = isGroup ? await messageAPI.sendGroupMessage(selected.conversation_id, payload) : await messageAPI.sendMessage(selected.id, payload);
      setMessages((prev) => prev.map((m) => m.id === optimistic.id ? { ...saved, is_read: false } : m));
      loadConversations();
    } catch (e) { setMessages((prev) => prev.filter((m) => m.id !== optimistic.id)); }
    finally { setSending(false); }
  };

  const sendSticker = async (sticker) => {
    if (!selected) return;
    setShowStickers(false);
    const optimistic = {
      id: `tmp-${Date.now()}`, sender_id: currentUser.id, content: sticker,
      message_type: 'sticker', created_at: new Date().toISOString(), is_read: false, reactions: [],
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const payload = { message: sticker, message_type: 'sticker' };
      const saved = isGroup ? await messageAPI.sendGroupMessage(selected.conversation_id, payload) : await messageAPI.sendMessage(selected.id, payload);
      setMessages((prev) => prev.map((m) => m.id === optimistic.id ? { ...saved, is_read: false } : m));
      loadConversations();
    } catch (e) { setMessages((prev) => prev.filter((m) => m.id !== optimistic.id)); }
  };

  const uploadAndSend = async (file) => {
    if (!selected || !file) return;
    setUploading(true);
    const optimistic = {
      id: `tmp-${Date.now()}`,
      sender_id: currentUser.id, content: '',
      message_type: file.type.startsWith('video') ? 'video' : 'image',
      media_url: '', media_mime: file.type,
      created_at: new Date().toISOString(),
      is_read: false, reactions: [],
      _uploading: true, _filename: file.name,
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const uploaded = await messageAPI.uploadFile(file);
      const payload = {
        message: '',
        message_type: uploaded.mime?.startsWith('video') ? 'video' : 'image',
        media_url: uploaded.url,
        media_mime: uploaded.mime,
      };
      const saved = isGroup
        ? await messageAPI.sendGroupMessage(selected.conversation_id, payload)
        : await messageAPI.sendMessage(selected.id, payload);
      setMessages((prev) => prev.map((m) =>
        m.id === optimistic.id ? { ...saved, is_read: false } : m
      ));
      loadConversations();
    } catch (e) {
      setMessages((prev) => prev.map((m) =>
        m.id === optimistic.id ? { ...m, _uploading: false, _failed: true, content: e.message || 'Upload failed' } : m
      ));
      addToast(e.message || 'Upload failed', { error: true });
    } finally {
      setUploading(false);
    }
  };

  const handleFilePick = (e) => { const f = e.target.files?.[0]; if (f) uploadAndSend(f); e.target.value = ''; };
  const handleDrop = (e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer?.files?.[0]; if (f) uploadAndSend(f); };

  const startCall = (type, targetUser = null) => {
    const userToCall = targetUser || selected;
    if (!userToCall || activeCall || isGroup) return;
    const callId = `call-${Date.now()}`;
    setActiveCall({ id: callId, type, direction: 'outgoing', status: 'ringing', user: { id: userToCall.id, username: userToCall.username, full_name: userToCall.user || userToCall.full_name, avatar: userToCall.avatar } });
    wsSend({ type: 'call:invite', recipient_id: userToCall.id, call_type: type, call_id: callId });
  };

  const acceptCall = () => { if (activeCall) { wsSend({ type: 'call:accept', recipient_id: activeCall.user.id, call_id: activeCall.id }); setActiveCall((prev) => ({ ...prev, status: 'connected' })); } };
  const declineCall = () => { if (activeCall) { wsSend({ type: 'call:decline', recipient_id: activeCall.user.id, call_id: activeCall.id }); setActiveCall(null); loadConversations(); } };

  /* ─── endCall — NO logCall REST call (backend WS handles it) ─── */
  const endCall = async (status, seconds) => {
    const call = activeCall;
    setActiveCall(null);
    if (!call) return;
    wsSend({
      type: 'call:end',
      recipient_id: call.user.id,
      call_id: call.id,
      status,
      duration: seconds || 0,
      call_type: call.type,
    });
    // NOTE: No messageAPI.logCall here — backend main.py handles missed-call logging
    //       via _log_missed_call which is deduplicated by call_id.
    loadConversations();
  };

  const openNoteEditor = () => {
    const m = myNote;
    setNoteDraft({
      content: m?.content || '',
      music: m?.music_title ? {
        title: m.music_title, artist: m.music_artist, previewUrl: m.music_preview_url,
        artwork: m.music_artwork, url: m.music_url,
        start: m.music_start || 0, end: m.music_end || 30, youtubeId: m.music_youtube_id || null,
      } : null,
    });
    setShowNoteModal(true);
    if (m?.id && (m.music_preview_url || m.music_youtube_id)) setPlayingNoteId(m.id);
  };

  const openNoteViewer = (note) => {
    setViewingNote(note);
    if (note?.id && (note.music_preview_url || note.music_youtube_id)) setPlayingNoteId(note.id);
    else setPlayingNoteId(null);
  };

  const saveNote = async () => {
    const c = noteDraft.content.trim();
    const m = noteDraft.music;
    if (!c && !m) { addToast('Add text or a song', { error: true }); return; }
    setNoteBusy(true);
    try {
      await notesAPI.create({
        content: c, music_title: m?.title, music_artist: m?.artist, music_url: m?.url,
        music_preview_url: m?.previewUrl, music_artwork: m?.artwork,
        music_start: m?.start, music_end: m?.end, music_youtube_id: m?.youtubeId,
      });
      await loadNotes();
      setPlayingNoteId(null);
      setShowNoteModal(false);
    } catch (e) { addToast(e.message || 'Failed', { error: true }); }
    finally { setNoteBusy(false); }
  };

  const deleteNote = async () => {
    setNoteBusy(true);
    try { await notesAPI.remove(); await loadNotes(); setPlayingNoteId(null); setShowNoteModal(false); }
    catch (e) { addToast(e.message, { error: true }); }
    finally { setNoteBusy(false); }
  };

  const likeNote = async (note) => {
    try {
      const res = await notesAPI.like(note.id);
      setNotes((prev) => prev.map((n) => n.id === note.id
        ? { ...n, liked_by_me: res.liked, likes_count: (n.likes_count || 0) + (res.liked ? 1 : -1) }
        : n));
      if (viewingNote && viewingNote.id === note.id) {
        setViewingNote({ ...viewingNote, liked_by_me: res.liked, likes_count: (viewingNote.likes_count || 0) + (res.liked ? 1 : -1) });
      }
    } catch (e) { addToast(e.message || 'Failed', { error: true }); }
  };

  const sendNoteMessage = (note) => {
    setViewingNote(null); setPlayingNoteId(null);
    startConversation({ id: note.user_id, username: note.username, full_name: note.full_name, avatar: note.avatar });
  };

  const openNewMessage = () => { setUserSearch(''); setUserResults([]); setShowNewMessage(true); };
  const openNewGroup = () => { setGroupName(''); setGroupMembers([]); setUserSearch(''); setUserResults([]); setShowNewGroup(true); };

  useEffect(() => {
    if (!showNewMessage && !showNewGroup) return;
    const q = userSearch.trim(); if (!q) { setUserResults([]); return; }
    const t = setTimeout(async () => {
      try {
        const data = await userAPI.searchUsers(q);
        setUserResults((data.users || []).filter((u) => u.id !== currentUser.id));
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [userSearch, showNewMessage, showNewGroup, currentUser.id]);

  const startConversation = (user) => {
    setShowNewMessage(false);
    const existing = conversations.find((c) => String(c.id) === String(user.id));
    if (existing) setSelected(existing);
    else {
      setSelected({
        id: user.id, user: user.full_name || user.username, username: user.username,
        avatar: user.avatar, online: false, lastMessage: '', time: '', unread: 0,
        is_group: false, conversation_id: null,
      });
      setMessages([]);
    }
  };

  const toggleGroupMember = (u) => {
    setGroupMembers((prev) => prev.find((m) => m.id === u.id) ? prev.filter((m) => m.id !== u.id) : [...prev, u]);
  };

  const createGroup = async () => {
    if (!groupName.trim()) { addToast('Name the group', { error: true }); return; }
    if (groupMembers.length < 1) { addToast('Add at least one member', { error: true }); return; }
    try {
      const res = await messageAPI.createGroup(groupName.trim(), groupMembers.map((m) => m.id));
      setShowNewGroup(false);
      await loadConversations();
      setSelected({ id: null, conversation_id: res.conversation_id, is_group: true, user: res.group_name, avatar: null, lastMessage: '', time: '', unread: 0, online: false });
    } catch (e) { addToast(e.message || 'Failed', { error: true }); }
  };

  const filtered = conversations.filter((c) =>
    c.user?.toLowerCase().includes(search.toLowerCase()) ||
    (c.username || '').toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    if (location.state?.openSearch) {
      openNewMessage();
      navigate(location.pathname, { replace: true, state: null });
    }
    if (location.state?.openChatWith && !conversationsLoading) {
      const user = location.state.openChatWith;
      const existing = conversations.find((c) => String(c.id) === String(user.id));
      if (existing) setSelected(existing);
      else {
        setSelected({
          id: user.id, user: user.full_name || user.username, username: user.username,
          avatar: user.avatar, online: false, lastMessage: '', time: '', unread: 0,
          is_group: false, conversation_id: null,
        });
      }
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, conversations, conversationsLoading, navigate]);

  const startEdit = (m) => {
    if (m.is_read) { addToast('Seen messages can’t be edited', { error: true }); return; }
    if (m.message_type !== 'text') { addToast('Only text messages can be edited', { error: true }); return; }
    setEditing({ id: m.id, content: m.content });
    setNewMessage(m.content);
    setReplyTo(null);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };
  const cancelEdit = () => { setEditing(null); setNewMessage(''); };

  const deleteForMe = async (m) => {
    try { await messageAPI.deleteForMe(m.id); setMessages((prev) => prev.filter((x) => x.id !== m.id)); }
    catch (e) { addToast(e.message || 'Failed', { error: true }); }
  };
  const deleteForEveryone = async (m) => {
    try { await messageAPI.deleteForEveryone(m.id); setMessages((prev) => prev.map((x) => x.id === m.id ? { ...x, is_deleted: true, content: '' } : x)); }
    catch (e) { addToast(e.message || 'Failed', { error: true }); }
  };

  const reactTo = async (m, emoji) => {
    try {
      const res = await messageAPI.reactToMessage(m.id, emoji);
      setMessages((prev) => prev.map((x) => x.id === m.id ? { ...x, reactions: res.reactions } : x));
    } catch (e) { addToast(e.message || 'Reaction failed', { error: true }); }
  };

  const forwardTo = async (target) => {
    if (!forwardMessage || forwarding) return;
    setForwarding(true);
    const message = forwardMessage;
    const payload = {
      message: message.content || '',
      message_type: message.message_type || 'text',
      voice_duration: message.voice_duration,
      media_url: message.media_url,
      media_thumb: message.media_thumb,
      media_mime: message.media_mime,
    };
    try {
      const saved = target.is_group
        ? await messageAPI.sendGroupMessage(target.conversation_id, payload)
        : await messageAPI.sendMessage(target.id, payload);
      const current = selectedRef.current;
      if (current && (target.is_group
        ? current.is_group && String(current.conversation_id) === String(target.conversation_id)
        : !current.is_group && String(current.id) === String(target.id))) {
        setMessages((prev) => prev.some((item) => String(item.id) === String(saved.id)) ? prev : [...prev, saved]);
      }
      setForwardMessage(null);
      addToast(`Message forwarded to ${target.user}`);
      loadConversations();
    } catch (e) {
      addToast(e.message || 'Could not forward message', { error: true });
    } finally {
      setForwarding(false);
    }
  };

  const handleMessageMenuAction = (m, action) => {
    setOpenMenuId(null);
    if (action.startsWith('react:')) { reactTo(m, action.slice(6)); return; }
    if (action === 'unsend') deleteForEveryone(m);
    else if (action === 'forward') setForwardMessage(m);
    else if (action === 'edit') startEdit(m);
    else if (action === 'delete_me') deleteForMe(m);
    else if (action === 'delete_all') deleteForEveryone(m);
    else if (action === 'copy') { navigator.clipboard?.writeText(m.content || ''); addToast('Copied'); }
    else if (action === 'pin') messageAPI.pinMessage(m.id, !m.is_pinned).then((res) => {
      const pinned = typeof res.is_pinned === 'boolean' ? res.is_pinned : !m.is_pinned;
      setMessages((prev) => prev.map((x) => x.id === m.id ? { ...x, is_pinned: pinned } : x));
      addToast(pinned ? 'Message pinned' : 'Message unpinned');
    }).catch((e) => addToast(e.message || 'Could not update pin', { error: true }));
  };

  const handleEmojiSelect = (emoji) => { setNewMessage((prev) => prev + emoji); textareaRef.current?.focus(); };

  const renderedMessages = useMemo(() => {
    const out = [];
    let prevKey = null, prevSender = null;
    messages.forEach((m, idx) => {
      const k = dayKey(m.created_at);
      if (k !== prevKey) { out.push({ kind: 'divider', label: dayLabel(m.created_at), key: `d-${k}` }); prevKey = k; }
      const isFirst = m.sender_id !== prevSender;
      const nextM = messages[idx + 1];
      const isLast = !nextM || nextM.sender_id !== m.sender_id;
      out.push({ kind: 'message', msg: m, first: isFirst, last: isLast, key: `m-${m.id}` });
      prevSender = m.sender_id;
    });
    return out;
  }, [messages]);

  const SkeletonList = () => (
    <div className="conversations-list">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="skeleton-row">
          <div className="skeleton-avatar" />
          <div className="skeleton-body">
            <div className="skeleton-line" style={{ width: `${40 + (i % 3) * 15}%` }} />
            <div className="skeleton-line skeleton-line-sm" style={{ width: `${55 + (i % 2) * 20}%` }} />
          </div>
        </div>
      ))}
    </div>
  );

  const playNote = (noteId) => {
    setPlayingNoteId((prev) => (prev === noteId ? null : noteId));
  };

  const NoteAvatar = ({ note }) => {
    const ringImg = note?.avatar || DEFAULT_AVATAR;
    return (
      <div className="note-avatar-ring">
        <div className="note-avatar-inner">
          <img src={ringImg} alt={note?.username || 'avatar'} className="note-avatar" />
        </div>
      </div>
    );
  };

  const closeNoteViewer = () => { setViewingNote(null); setPlayingNoteId(null); };
  const closeNoteEditor = () => { setShowNoteModal(false); setPlayingNoteId(null); };

  return (
    <div
      className={`messages-page ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }}
      onDrop={handleDrop}
    >
      <div className={`conversations-panel ${selected ? 'hide-on-mobile' : ''}`}>
        <div className="conversations-header">
          <div className="conversations-header-row">
            <div className="conversations-title">Messages</div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="icon-btn" onClick={openNewGroup} title="New group"><IconUsers width={20} height={20} /></button>
              <button className="icon-btn" onClick={openNewMessage} title="New message"><IconNewMessage width={20} height={20} /></button>
            </div>
          </div>
        </div>
        <div className="search-wrapper">
          <IconSearch width={15} height={15} />
          <input type="text" className="search-input" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <div className="notes-row">
          <div className="note-item">
            <div className="note-bubble-wrapper">
              {myNote && (myNote.content || myNote.music_title) && (
                <div className="note-bubble" onClick={(e) => { e.stopPropagation(); openNoteEditor(); }}>
                  <NoteBubble note={myNote} />
                </div>
              )}
              <div className={`note-avatar-ring ${myNote ? 'read' : 'add'}`} onClick={openNoteEditor}>
                <div className="note-avatar-inner">
                  {myNote ? (
                    <img src={myNote.music_artwork || currentUser.avatar || DEFAULT_AVATAR} alt="you" className="note-avatar" key={myNote.music_artwork || currentUser.avatar} />
                  ) : (
                    <div className="note-avatar add-note-avatar"><span className="note-add-plus">+</span></div>
                  )}
                </div>
              </div>
            </div>
            <div className="note-label">{myNote ? 'Your note' : 'Add note'}</div>
          </div>

          {notes.map((n) => (
            <div key={n.id} className="note-item">
              <div className="note-bubble-wrapper">
                {(n.content || n.music_title) && (
                  <div className="note-bubble" onClick={(e) => { e.stopPropagation(); openNoteViewer(n); }}>
                    <NoteBubble note={n} />
                  </div>
                )}
                <div onClick={() => openNoteViewer(n)}>
                  <NoteAvatar note={n} />
                </div>
              </div>
              <div className="note-label">{n.username}</div>
            </div>
          ))}
        </div>

        {conversationsLoading ? <SkeletonList /> : (
          <div className="conversations-list">
            {filtered.map((c) => (
              <div key={c.conversation_id} className={`conversation-item ${selected?.conversation_id === c.conversation_id ? 'active' : ''}`} onClick={() => setSelected(c)}>
                <div className="avatar-wrapper">
                  {c.is_group ? (
                    c.avatar ? <img src={c.avatar} alt="" className="avatar" />
                      : <div className="group-avatar-fallback"><IconUsers width={22} height={22} /></div>
                  ) : (
                    <img src={c.avatar || DEFAULT_AVATAR} alt={c.user} className="avatar" />
                  )}
                  {!c.is_group && isRecentlyActive(c, nowTick) && <span className="online-indicator" />}
                </div>
                <div className="conversation-body">
                  <div className="conversation-top">
                    <span className="conversation-name">
                      {c.pinned && <IconPin width={12} height={12} style={{ marginRight: 4, display: 'inline' }} />}
                      {c.user}
                      {c.is_group && <span className="group-tag"> · {c.participants_count}</span>}
                    </span>
                    <span className="conversation-time">{formatTime(c.time)}</span>
                  </div>
                  <div className="conversation-top">
                    <span className={`conversation-preview ${c.unread > 0 ? 'unread' : ''}`}>
                      {c.muted && '🔕 '}{c.lastMessage || 'Say hi 👋'}
                    </span>
                    {c.unread > 0 && <span className="unread-badge">{c.unread}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <div className={`chat-panel ${selected ? 'mobile-open' : ''}`}>
          <div className="chat-header">
            <button className="icon-btn mobile-back-btn" onClick={() => setSelected(null)} title="Back" aria-label="Back">‹</button>
            <div className="avatar-wrapper">
              {selected.is_group ? (
                selected.avatar ? <img src={selected.avatar} alt="" className="avatar avatar-sm" />
                  : <div className="group-avatar-fallback group-avatar-sm"><IconUsers width={16} height={16} /></div>
              ) : (
                <img src={selected.avatar || DEFAULT_AVATAR} alt={selected.user} className="avatar avatar-sm" />
              )}
              {!selected.is_group && isRecentlyActive(selected, nowTick) && <span className="online-indicator" />}
            </div>
            <div className="chat-header-info">
              <div className="chat-header-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{selected.user}</span>
                {selected.is_group && (
                  <>
                    <span className="group-tag">· {selected.participants_count || ''}</span>
                    <button className="icon-btn group-menu-btn" onClick={() => setShowGroupSettings(true)} title="Group settings" style={{ width: 26, height: 26 }}>
                      <IconMore width={16} height={16} />
                    </button>
                  </>
                )}
              </div>
              {remoteIsRecording ? (
                <div className="chat-header-status typing"><span>recording voice</span><span className="voice-recording-indicator"><IconMic width={13} height={13} /></span></div>
              ) : remoteIsTyping ? (
                <div className="chat-header-status typing"><span>typing</span><TypingDots /></div>
              ) : selected.is_group ? (
                <div className="chat-header-status">Group chat</div>
              ) : (
                <div className={`chat-header-status ${isRecentlyActive(selected, nowTick) ? 'online' : ''}`}>
                  {isRecentlyActive(selected, nowTick) ? 'Active now' : formatLastSeen(selected.last_seen, nowTick)}
                </div>
              )}
            </div>
            <div className="chat-header-actions">
              {!selected.is_group && (
                <>
                  <button className="icon-btn call-action-btn call-audio-btn" onClick={() => startCall('audio')} title="Audio call"><IconPhone width={18} height={18} /></button>
                  <button className="icon-btn call-action-btn call-video-btn" onClick={() => startCall('video')} title="Video call"><IconVideo width={18} height={18} /></button>
                </>
              )}
            </div>
          </div>

          <div
            className="chat-messages"
            ref={messagesContainerRef}
            onScroll={handleScroll}
          >
            {messagesLoading ? (
              <div className="messages-skeleton">
                {Array.from({ length: 5 }).map((_, i) => <div key={i} className={`skeleton-bubble ${i % 2 ? 'right' : 'left'}`} />)}
              </div>
            ) : renderedMessages.length === 0 ? (
              <div className="chat-messages-empty">
                <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--bg-surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', marginBottom: 12 }}>
                  <IconChat width={32} height={32} />
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 600 }}>Say hello</h3>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Start chatting with {selected.user}</p>
              </div>
            ) : (
              renderedMessages.map((item) => {
                if (item.kind === 'divider') return <div key={item.key} className="day-divider"><span>{item.label}</span></div>;
                const m = item.msg;
                const mine = m.sender_id === currentUser.id;
                const cls = ['message-row', mine ? 'mine' : 'received', item.first ? 'first' : '', item.last ? 'last' : ''].filter(Boolean).join(' ');

                if (m.is_deleted) return (<div key={item.key} className={cls}><div className="message-bubble deleted"><em>Message deleted</em></div></div>);
                if (m.message_type === 'call') return (<div key={item.key} className="call-log-row"><button className="call-log-pill" onClick={() => startCall('audio')}>{m.content} · <strong>Tap to call again</strong></button></div>);

                const stickerOnly = m.message_type === 'sticker';
                return (
                  <div key={item.key} className={cls}>
                    <SwipeableBubble mine={mine} onReply={() => setReplyTo(m)} menuOpen={openMenuId === m.id}>
                      <div className="message-bubble-wrap">
                        <div className="msg-hover-actions">
                          {!m._uploading && !m._failed && (
                            <>
                              <button className="msg-hover-btn desktop-only" onClick={() => setReplyTo(m)}><IconReply width={14} height={14} /></button>
                              <button className="msg-hover-btn" onClick={() => setOpenMenuId(openMenuId === m.id ? null : m.id)}><IconMore width={14} height={14} /></button>
                            </>
                          )}
                        </div>
                        <div className={`message-bubble ${stickerOnly ? 'sticker-bubble' : ''}`}>
                          {selected.is_group && !mine && m.sender && (<div className="group-sender-name">{m.sender.full_name || m.sender.username}</div>)}
                          {m.reply_to && (<div className="reply-preview"><strong>@{m.reply_to.username}</strong><span className="reply-preview-text">{m.reply_to.message_type === 'voice' ? '🎤 Voice message' : m.reply_to.content}</span></div>)}

                          {m._uploading && (
                            <div className="uploading-bubble">
                              <div className="uploading-bar"><span /></div>
                              <div className="uploading-label">Uploading {m._filename || 'media'}…</div>
                            </div>
                          )}

                          {m._failed && (
                            <div className="upload-failed-bubble">
                              <div className="upload-failed-label">⚠️ {m.content || 'Upload failed'}</div>
                            </div>
                          )}

                          {!m._uploading && !m._failed && m.message_type === 'voice' && (
                            <VoiceBubble src={m.content} duration={m.voice_duration || 0} mine={mine} />
                          )}
                          {!m._uploading && !m._failed && (m.message_type === 'image' || m.message_type === 'video') && m.media_url && (
                            <ImageMessage url={m.media_url} mime={m.media_mime} mine={mine} />
                          )}
                          {!m._uploading && !m._failed && m.message_type === 'sticker' && <div className="sticker-message">{m.content}</div>}
                          {!m._uploading && !m._failed && m.message_type === 'text' && <div>{m.content}</div>}

                          {!stickerOnly && !m._uploading && !m._failed && (
                            <div className="bubble-meta">
                              <span className="bubble-time">{bubbleTime(m.created_at)}</span>
                              {m.edited_at && <span className="bubble-edited">· edited</span>}
                              {mine && !String(m.id).startsWith('tmp-') && (<span className={`bubble-receipt ${m.is_read ? 'read' : ''}`}>{m.is_read ? '✓✓' : '✓'}</span>)}
                            </div>
                          )}
                          {m.reactions && m.reactions.length > 0 && !m._uploading && !m._failed && (
                            <div className="reactions-bar">
                              {m.reactions.map((r) => (
                                <button key={r.emoji} className={`reaction-pill ${r.user_ids.includes(currentUser.id) ? 'mine' : ''}`} onClick={() => reactTo(m, r.emoji)}>
                                  {r.emoji} <span>{r.count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {openMenuId === m.id && (
                          <MessageMenu mine={mine} isPinned={m.is_pinned} isRead={m.is_read} isDeleted={m.is_deleted} onAction={(a) => handleMessageMenuAction(m, a)} onClose={() => setOpenMenuId(null)} />
                        )}
                      </div>
                    </SwipeableBubble>
                  </div>
                );
              })
            )}
          </div>

          {replyTo && (
            <div className="reply-bar">
              <div className="reply-bar-content">
                <strong>Replying to {replyTo.sender_id === currentUser.id ? 'yourself' : '@' + (selected.username || selected.user)}</strong>
                <span>{replyTo.message_type === 'voice' ? '🎤 Voice message' : replyTo.content}</span>
              </div>
              <button className="icon-btn" onClick={() => setReplyTo(null)}><IconX width={16} height={16} /></button>
            </div>
          )}

          {editing && (
            <div className="edit-bar">
              <IconEdit width={16} height={16} />
              <div className="edit-bar-content"><strong>Editing message</strong><span>{editing.content}</span></div>
              <button className="icon-btn" onClick={cancelEdit}><IconX width={16} height={16} /></button>
            </div>
          )}

          {showRecorder ? (
            <VoiceRecorder onCancel={() => setShowRecorder(false)} onSend={sendVoice} onRecordingChange={notifyVoiceRecording} />
          ) : (
            <div className="chat-input-area">
              {(remoteIsTyping || remoteIsRecording) && (
                <div className="composer-activity" aria-live="polite">
                  {remoteIsRecording ? (
                    <><span className="voice-recording-indicator"><IconMic width={14} height={14} /></span><span>Recording a voice message</span></>
                  ) : (
                    <><TypingDots /><span>Typing</span></>
                  )}
                </div>
              )}
              <div className="chat-input-wrapper">
                <button className="emoji-btn-inline" onClick={() => { setShowEmoji((s) => !s); setShowStickers(false); }} title="Emoji"><IconSmile width={18} height={18} /></button>
                <button className="emoji-btn-inline" onClick={() => { setShowStickers((s) => !s); setShowEmoji(false); }} title="Stickers"><IconSticker width={18} height={18} /></button>
                <button className="emoji-btn-inline" onClick={() => fileInputRef.current?.click()} title="Send photo or video" disabled={uploading}><IconImage width={18} height={18} /></button>
                <input ref={fileInputRef} type="file" accept="image/*,video/*" hidden onChange={handleFilePick} />
                <textarea
                  ref={textareaRef} className="chat-input"
                  placeholder={editing ? 'Edit message…' : uploading ? 'Uploading…' : 'Message...'}
                  value={newMessage} onChange={handleInputChange}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); } if (e.key === 'Escape' && editing) cancelEdit(); }}
                  rows={1}
                />
                {!newMessage.trim() && !editing
                  ? <button className="mic-btn" onClick={() => setShowRecorder(true)}><IconMic width={18} height={18} /></button>
                  : <button className="send-btn" onClick={sendText}><IconSend width={16} height={16} /></button>}
              </div>
              {showEmoji && <EmojiPicker onSelect={handleEmojiSelect} onClose={() => setShowEmoji(false)} />}
              {showStickers && <StickerPicker onSelect={sendSticker} onClose={() => setShowStickers(false)} />}
            </div>
          )}
        </div>
      ) : (
        <div className="chat-panel">
          <div className="no-chat-selected">
            <div className="no-chat-icon"><IconSendOutline width={44} height={44} /></div>
            <h3>Your messages</h3>
            <p>Send a message to start a chat.</p>
            {conversations.length === 0 && (
              <button className="btn btn-send-message mobile-only" onClick={openNewMessage}>Send message</button>
            )}
          </div>
        </div>
      )}

      {showNoteModal && (
        <div className="modal-overlay" onClick={closeNoteEditor}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{myNote ? 'Update your note' : 'Add a note'}</div>
            <input type="text" className="form-input" maxLength={120} placeholder="What's on your mind?" value={noteDraft.content}
              onChange={(e) => setNoteDraft((d) => ({ ...d, content: e.target.value }))} autoFocus style={{ marginBottom: 14 }} />
            {noteDraft.music ? (
              <div className="note-music-card">
                {noteDraft.music.artwork && <img src={noteDraft.music.artwork} alt="" className="note-music-card-art" />}
                <div className="note-music-card-meta">
                  <div className="note-music-card-title">{noteDraft.music.title}</div>
                  <div className="note-music-card-artist">{noteDraft.music.artist}</div>
                </div>
                {(noteDraft.music.previewUrl || noteDraft.music.youtubeId) && (
                  <NoteViewerPlayer
                    note={{
                      id: myNote?.id || 'draft-preview',
                      music_preview_url: noteDraft.music.previewUrl,
                      music_start: noteDraft.music.start || 0,
                      music_end: noteDraft.music.end || 30,
                      music_youtube_id: noteDraft.music.youtubeId || null,
                    }}
                    playing={(myNote?.id && playingNoteId === myNote.id) || (!myNote && playingNoteId === 'draft-preview')}
                    onPlayChange={(id) => setPlayingNoteId(id)}
                  />
                )}
                <button className="icon-btn" onClick={() => setNoteDraft((d) => ({ ...d, music: null }))}><IconX width={16} height={16} /></button>
              </div>
            ) : (
              <button className="note-add-music-btn" onClick={() => setShowMusicPicker(true)}>
                <IconMusic width={16} height={16} /> Add a song
              </button>
            )}
            <div className="modal-actions">
              {myNote && <button className="modal-btn danger" onClick={deleteNote} disabled={noteBusy}>Delete</button>}
              <button className="modal-btn secondary" onClick={closeNoteEditor} disabled={noteBusy}>Cancel</button>
              <button className="modal-btn primary" onClick={saveNote} disabled={noteBusy || (!noteDraft.content.trim() && !noteDraft.music)}>
                {noteBusy ? 'Saving…' : myNote ? 'Update' : 'Share'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingNote && (
        <div className="modal-overlay" onClick={closeNoteViewer}>
          <div className="modal-card note-viewer-compact" onClick={(e) => e.stopPropagation()}>
            <div className="note-viewer-head">
              <img src={viewingNote.avatar || DEFAULT_AVATAR} alt="" className="note-viewer-avatar" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="note-viewer-name">{viewingNote.full_name || viewingNote.username}</div>
                <div className="note-viewer-handle">@{viewingNote.username}</div>
              </div>
            </div>
            {viewingNote.content && <div className="note-viewer-text">{viewingNote.content}</div>}
            {viewingNote.music_title && (
              <div className="note-viewer-music">
                {viewingNote.music_artwork && <img src={viewingNote.music_artwork} alt="" className="note-viewer-art" />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="note-viewer-music-title">{viewingNote.music_title}</div>
                  <div className="note-viewer-music-artist">{viewingNote.music_artist}</div>
                </div>
                <NoteViewerPlayer note={viewingNote} playing={playingNoteId === viewingNote.id} onPlayChange={playNote} />
              </div>
            )}
            <div className="note-viewer-actions">
              <button className="note-viewer-action primary" onClick={() => likeNote(viewingNote)}>
                {viewingNote.liked_by_me ? '❤️ Liked' : '🤍 Like'}{(viewingNote.likes_count || 0) > 0 && <span>({viewingNote.likes_count})</span>}
              </button>
              <button className="note-viewer-action primary" onClick={() => sendNoteMessage(viewingNote)}>💬 Message</button>
              <button className="note-viewer-cancel" onClick={closeNoteViewer}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showMusicPicker && (
        <MusicPicker onPick={(m) => setNoteDraft((d) => ({ ...d, music: m }))} onClose={() => setShowMusicPicker(false)} />
      )}

      {showNewMessage && (
        <div className="modal-overlay" onClick={() => setShowNewMessage(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">New message</div>
            <input type="text" className="form-input" placeholder="Search users..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} autoFocus />
            <div className="user-results">
              {userResults.map((u) => (
                <div key={u.id} className="user-result-row" onClick={() => startConversation(u)}>
                  <img src={u.avatar || DEFAULT_AVATAR} alt="u" className="user-result-avatar" />
                  <div className="user-result-name">{u.full_name || u.username}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {forwardMessage && (
        <div className="modal-overlay" onClick={() => { if (!forwarding) setForwardMessage(null); }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Forward message</div>
            <div className="forward-message-preview">
              {forwardMessage.message_type === 'image' ? 'Photo' :
                forwardMessage.message_type === 'video' ? 'Video' :
                  forwardMessage.message_type === 'voice' ? 'Voice message' :
                    forwardMessage.content || 'Message'}
            </div>
            <div className="user-results forward-target-list">
              {conversations.length === 0 ? (
                <div className="music-loading">No conversations to forward to.</div>
              ) : conversations.map((target) => (
                <button
                  key={target.conversation_id}
                  type="button"
                  className="user-result-row"
                  onClick={() => forwardTo(target)}
                  disabled={forwarding}
                >
                  {target.avatar ? (
                    <img src={target.avatar} alt="" className="user-result-avatar" />
                  ) : (
                    <div className="user-result-avatar forward-avatar-fallback">{target.is_group ? 'G' : (target.user || '?').slice(0, 1).toUpperCase()}</div>
                  )}
                  <div className="user-result-name">{target.user}</div>
                  {target.is_group && <span className="group-tag">Group</span>}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button className="modal-btn secondary" onClick={() => setForwardMessage(null)} disabled={forwarding}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showNewGroup && (
        <div className="modal-overlay" onClick={() => setShowNewGroup(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">New group</div>
            <input type="text" className="form-input" placeholder="Group name" value={groupName} onChange={(e) => setGroupName(e.target.value)} autoFocus style={{ marginBottom: 10 }} />
            {groupMembers.length > 0 && (
              <div className="chosen-members">
                {groupMembers.map((m) => (
                  <span key={m.id} className="chosen-member" onClick={() => toggleGroupMember(m)}>
                    {m.full_name || m.username} <IconX width={12} height={12} />
                  </span>
                ))}
              </div>
            )}
            <input type="text" className="form-input" placeholder="Add members..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
            <div className="user-results">
              {userResults.map((u) => {
                const picked = !!groupMembers.find((m) => m.id === u.id);
                return (
                  <div key={u.id} className={`user-result-row ${picked ? 'picked' : ''}`} onClick={() => toggleGroupMember(u)}>
                    <img src={u.avatar || DEFAULT_AVATAR} alt="u" className="user-result-avatar" />
                    <div className="user-result-name">{u.full_name || u.username}</div>
                    {picked && <span className="picked-check">✓</span>}
                  </div>
                );
              })}
            </div>
            <div className="modal-actions">
              <button className="modal-btn secondary" onClick={() => setShowNewGroup(false)}>Cancel</button>
              <button className="modal-btn primary" onClick={createGroup} disabled={!groupName.trim() || groupMembers.length === 0}>Create group</button>
            </div>
          </div>
        </div>
      )}

      {showGroupSettings && selected?.is_group && (
        <GroupSettingsModal
          conversationId={selected.conversation_id}
          onClose={() => setShowGroupSettings(false)}
          onUpdated={async () => { await loadConversations(); }}
          onDeleted={() => { setShowGroupSettings(false); setSelected(null); loadConversations(); }}
        />
      )}

      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.error ? 'toast-error' : ''}`} onClick={t.onClick} style={{ cursor: t.onClick ? 'pointer' : 'default' }}>
            {t.avatar && <img src={t.avatar || DEFAULT_AVATAR} alt="" className="toast-avatar" />}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>

      {dragOver && (
        <div className="drag-overlay">
          <div className="drag-overlay-inner">
            <IconImage width={48} height={48} />
            <div>Drop image or video to send</div>
          </div>
        </div>
      )}

      {activeCall && <CallOverlay call={activeCall} onAccept={acceptCall} onDecline={declineCall} onEnd={endCall} wsSend={wsSend} />}
    </div>
  );
};

export default Messages;
