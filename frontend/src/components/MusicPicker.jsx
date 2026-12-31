import React, { useEffect, useRef, useState } from 'react';
import { IconPlay, IconPause, IconSearch, IconX, IconMusic } from './Icons';

const API_PROTOCOL = window.location.protocol === 'https:' ? 'https' : 'http';
const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || (import.meta.env.PROD ? 'https://let-s-chat-7vyz.onrender.com' : `${API_PROTOCOL}://${window.location.hostname}:5000`);
const API_URL = `${API_BASE}/api`;

const MAX_CLIP_SEC = 20;
const SEARCH_TIMEOUT_MS = 20000;

const fetchJSON = async (url) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

const RWANDA_ARTISTS = [
  'bruce melodie', 'meddy', 'the ben', 'israel mbonyi', 'butera knowless',
  'king james', 'chriss eazy', 'juno kizigenza', 'ariel wayz', 'kenny sol',
  'bwiza', 'element eleeeh', 'bushali', 'kivumbi king', 'ish kevin',
  'riderman', 'jay polly', 'yvan buravan', 'nel ngabo', 'davis d',
  'kevin kade', 'alyn sano', 'mike kayihura', 'christopher muneza',
  'andy bumuntu', 'mani martin', 'cecile kayirebwa', 'ruti joel',
  'vestine and dorcas', 'james & daniella', 'aime uwimana', 'gaby kamanzi',
  'chryso ndasingwa', 'nice ndatabaye', 'ben & chance', 'ambassadors of christ choir',
  'b-threy', 'papa cyangwe', 'icenova', 'calvin mbanda', 'dizo last',
  'igor mabano', 'confy', 'amalon', 'yverry', 'shaffy', 'oda paccy', 'queen cha',
  'charly na nina', 'urban boys', 'dream boys', 'active', 'tom close', 'kitoko',
  'bull dogg', 'fireman', 'green p', 'pfla', 'diplomate', 'ama g the black',
  'danny nanone', 'social mula', 'mico the best', 'uncle austin', 'safi madiba',
  'nizzo kaboss', 'humble jizzo', 'platini p', 'tmc', 'marina', 'clarisse karasira',
  'jules sentore', 'massamba intore', 'kamichi', 'miss jojo', 'rafiki',
  'mighty popo', 'jean-paul samputu', 'corneille', 'stromae', 'gael faye',
];

const SONGS_TAB_SEEDS = [
  'bruce melodie', 'meddy', 'the ben', 'israel mbonyi',
  'juno kizigenza', 'chriss eazy', 'king james', 'ariel wayz',
];

const isRwandan = (text) => {
  const t = (text || '').toLowerCase();
  return RWANDA_ARTISTS.some((artist) => t.includes(artist));
};

const isRwandanSong = (song) => isRwandan(song.artist) || isRwandan(song.album);

const fmtDur = (sec) => {
  if (!sec || !isFinite(sec)) return '';
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const normalizeBackendYT = (r) => ({
  id: `yt-${r.youtube_id}`,
  youtubeId: r.youtube_id,
  title: r.title,
  artist: r.artist,
  album: '',
  artwork: r.artwork,
  previewUrl: null,
  trackUrl: r.url,
  duration: r.duration || null,
  source: 'youtube',
});

const searchYouTubeProxy = async (query) => {
  const data = await fetchJSON(`${API_URL}/music/youtube-search?q=${encodeURIComponent(query)}`);
  return (data?.results || []).map(normalizeBackendYT);
};

let ytApiPromise = null;
const loadYouTubeApi = () => {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onload = () => {
      const check = () => {
        if (window.YT && window.YT.Player) resolve(window.YT);
        else setTimeout(check, 50);
      };
      check();
    };
    document.head.appendChild(tag);
  });
  return ytApiPromise;
};

const MusicPicker = ({ onPick, onClose }) => {
  const [tab, setTab] = useState('songs');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState(null);
  const [sourceHint, setSourceHint] = useState('');

  const [playing, setPlaying] = useState(false);
  const [clipStart, setClipStart] = useState(0);
  const [clipEnd, setClipEnd] = useState(MAX_CLIP_SEC);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [ready, setReady] = useState(false);

  const audioRef = useRef(null);
  const ytDivRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const tickRef = useRef(null);
  const clipStartRef = useRef(clipStart);
  const clipEndRef = useRef(clipEnd);

  useEffect(() => { clipStartRef.current = clipStart; }, [clipStart]);
  useEffect(() => { clipEndRef.current = clipEnd; }, [clipEnd]);

  /* Load full-track YouTube results for the built-in songs list. */
  const loadSongs = async () => {
    setLoading(true);
    setSourceHint('');
    try {
      const sourceResults = await Promise.all(SONGS_TAB_SEEDS.map(searchYouTubeProxy));
      const resultsAll = sourceResults.flat();
      const seen = new Set();
      if (resultsAll.length === 0) setSourceHint('YouTube search is unavailable. Try Search again.');

      const deduped = resultsAll.filter((song) => {
        const key = `${song.title.toLowerCase()}|${song.artist.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const rw = deduped.filter(isRwandanSong);
      const rest = deduped.filter((s) => !isRwandanSong(s));
      setResults([...rw, ...rest].slice(0, 90));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'songs' && results.length === 0) loadSongs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  /* Search full-track YouTube results and put Rwandan artists first. */
  useEffect(() => {
    if (tab !== 'search') return;
    const q = query.trim();
    if (!q) { setResults([]); setSourceHint(''); return; }

    setLoading(true);
    setSourceHint('');
    const t = setTimeout(async () => {
      try {
        const all = await searchYouTubeProxy(q);
        if (all.length === 0) setSourceHint('YouTube search is unavailable. Try again in a moment.');

        // If YouTube returned nothing AND Deezer/iTunes also empty → show a hint
        const seen = new Set();
        const deduped = [];
        all.forEach((s) => {
          const key = `${s.title.toLowerCase()}|${s.artist.toLowerCase()}`;
          if (!seen.has(key)) { seen.add(key); deduped.push(s); }
        });

        const rwArtist = deduped.filter((s) => isRwandan(s.artist));
        const rwAlbum = deduped.filter((s) => !isRwandan(s.artist) && isRwandan(s.album));
        const rest = deduped.filter((s) => !isRwandanSong(s));

        setResults([...rwArtist, ...rwAlbum, ...rest].slice(0, 90));
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [query, tab]);

  const selectSong = (song) => {
    setPicked(song);
    setReady(false);
    const knownDur = song.duration || 0;
    const initialEnd = Math.min(MAX_CLIP_SEC, knownDur || MAX_CLIP_SEC);
    setDuration(knownDur);
    setClipStart(0);
    setClipEnd(initialEnd);
    clipStartRef.current = 0;
    clipEndRef.current = initialEnd;
    setPlaying(false);
    setCurrentTime(0);
  };

  const closePicked = () => {
    if (audioRef.current) audioRef.current.pause();
    if (ytPlayerRef.current) { try { ytPlayerRef.current.stopVideo(); } catch {} }
    if (tickRef.current) clearInterval(tickRef.current);
    setPlaying(false);
    setPicked(null);
    setReady(false);
  };

  useEffect(() => {
    if (!picked || picked.source !== 'youtube' || !ytDivRef.current) return;
    let cancelled = false;
    let durationPoll;

    (async () => {
      const YT = await loadYouTubeApi();
      if (cancelled) return;
      if (ytPlayerRef.current) { try { ytPlayerRef.current.destroy(); } catch {} }

      const player = new YT.Player(ytDivRef.current, {
        videoId: picked.youtubeId,
        playerVars: { playsinline: 1, controls: 0, modestbranding: 1, rel: 0, iv_load_policy: 3, fs: 0, disablekb: 1 },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            ytPlayerRef.current = e.target;
            const syncDuration = () => {
              const d = e.target.getDuration();
              if (!d || d <= 0) return false;
              const from = Math.min(clipStartRef.current, Math.max(0, d - 1));
              const to = Math.max(from + 1, Math.min(clipEndRef.current || MAX_CLIP_SEC, d, from + MAX_CLIP_SEC));
              setDuration(d);
              setClipStart(from);
              setClipEnd(to);
              clipStartRef.current = from;
              clipEndRef.current = to;
              setCurrentTime(from);
              e.target.seekTo(from, true);
              setReady(true);
              return true;
            };
            if (!syncDuration()) durationPoll = setInterval(() => {
              if (cancelled || syncDuration()) {
                clearInterval(durationPoll);
                durationPoll = null;
              }
            }, 250);
          },
          onStateChange: (e) => {
            if (e.data === 1) setPlaying(true);
            if (e.data === 2) setPlaying(false);
            if (e.data === 0) {
              try { e.target.seekTo(clipStartRef.current, true); } catch {}
              setCurrentTime(clipStartRef.current);
              e.target.playVideo();
              setPlaying(true);
            }
          },
        },
      });
      ytPlayerRef.current = player;
    })();

    tickRef.current = setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      if (typeof p.getPlayerState === 'function' && p.getPlayerState() !== 1) return;
      const t = p.getCurrentTime();
      setCurrentTime(t);
      if (t >= clipEndRef.current) {
        try { p.seekTo(clipStartRef.current, true); } catch {}
        setCurrentTime(clipStartRef.current);
      }
    }, 250);

    return () => {
      cancelled = true;
      if (durationPoll) clearInterval(durationPoll);
      if (tickRef.current) clearInterval(tickRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  useEffect(() => {
    if (!picked || picked.source === 'youtube') return;
    const a = audioRef.current;
    if (!a) return;
    const onMeta = () => {
      if (a.duration && isFinite(a.duration)) setReady(true);
    };
    a.addEventListener('loadedmetadata', onMeta);
    return () => a.removeEventListener('loadedmetadata', onMeta);
  }, [picked]);

  const togglePlay = () => {
    if (!ready) return;
    if (picked?.source === 'youtube') {
      const p = ytPlayerRef.current;
      if (!p) return;
      if (playing) { p.pauseVideo(); setPlaying(false); }
      else {
        const from = clipStartRef.current;
        try { p.seekTo(from, true); } catch {}
        setCurrentTime(from);
        p.playVideo();
        setPlaying(true);
      }
    } else {
      const a = audioRef.current;
      if (!a) return;
      if (playing) { a.pause(); setPlaying(false); }
      else {
        a.currentTime = clipStartRef.current;
        setCurrentTime(clipStartRef.current);
        a.play();
        setPlaying(true);
      }
    }
  };

  const pauseIfPlaying = () => {
    if (!playing) return;
    if (picked?.source === 'youtube') {
      const p = ytPlayerRef.current;
      if (p) { try { p.pauseVideo(); } catch {} }
    } else if (audioRef.current) audioRef.current.pause();
    setPlaying(false);
  };

  const onAudioTimeUpdate = () => {
    const a = audioRef.current; if (!a) return;
    setCurrentTime(a.currentTime);
    if (a.currentTime >= clipEndRef.current) {
      a.pause();
      a.currentTime = clipStartRef.current;
      setCurrentTime(clipStartRef.current);
      setPlaying(false);
    }
  };

  const setStart = (v) => {
    pauseIfPlaying();
    const selectedLength = Math.min(MAX_CLIP_SEC, clipEnd - clipStart);
    const newStart = Math.max(0, Math.min(v, duration - 1));
    const newEnd = Math.min(duration, newStart + Math.max(1, selectedLength));
    setClipStart(newStart);
    setClipEnd(newEnd);
    clipStartRef.current = newStart;
    clipEndRef.current = newEnd;
    if (picked?.source === 'youtube') {
      const p = ytPlayerRef.current;
      if (p && p.seekTo) p.seekTo(newStart, true);
    } else if (audioRef.current) audioRef.current.currentTime = newStart;
    setCurrentTime(newStart);
  };

  const setEnd = (v) => {
    pauseIfPlaying();
    const newEnd = Math.min(duration, clipStart + MAX_CLIP_SEC, Math.max(v, clipStart + 1));
    setClipEnd(newEnd);
    clipEndRef.current = newEnd;
    if (currentTime < clipStart || currentTime > newEnd) {
      setCurrentTime(clipStart);
      if (picked?.source === 'youtube') ytPlayerRef.current?.seekTo?.(clipStart, true);
      else if (audioRef.current) audioRef.current.currentTime = clipStart;
    }
  };

  const confirm = () => {
    if (!picked) return;
    onPick({
      title: picked.title,
      artist: picked.artist,
      previewUrl: picked.previewUrl,
      artwork: picked.artwork,
      url: picked.trackUrl,
      start: clipStart,
      end: clipEnd,
      youtubeId: picked.youtubeId || null,
    });
    if (audioRef.current) audioRef.current.pause();
    if (ytPlayerRef.current) { try { ytPlayerRef.current.stopVideo(); } catch {} }
    onClose();
  };

  const fmt = (n) => {
    const s = Math.max(0, Math.round(n));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  if (picked) {
    const isYT = picked.source === 'youtube';
    const selLeftPct = (clipStart / Math.max(1, duration)) * 100;
    const selWidthPct = ((clipEnd - clipStart) / Math.max(1, duration)) * 100;
    const playheadPct = (currentTime / Math.max(1, duration)) * 100;

    return (
      <div className="music-picker-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="music-picker-modal" onClick={(e) => e.stopPropagation()}>
          <div className="music-picker-header">
            <button className="icon-btn" onClick={closePicked}><IconX width={18} height={18} /></button>
            <div className="music-picker-title">Select part to share</div>
            <button className="icon-btn" onClick={confirm} style={{ color: 'var(--accent)', fontWeight: 700 }}>Done</button>
          </div>

          <div className="music-trim-info">
            {picked.artwork && <img src={picked.artwork} alt="" className="music-trim-art" />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="music-trim-song">{picked.title}</div>
              <div className="music-trim-artist">{picked.artist}{duration ? <> · {fmt(duration)}</> : null}</div>
            </div>
          </div>

          {isYT && (
            <div className="yt-hidden"><div ref={ytDivRef} /></div>
          )}

          <div className="music-trim-range-wrap">
            <button className="music-trim-play" onClick={togglePlay} disabled={!ready}>
              {playing ? <IconPause width={20} height={20} /> : <IconPlay width={20} height={20} />}
            </button>
            <div className="music-trim-range">
              <div className="music-trim-selected" style={{ left: `${selLeftPct}%`, width: `${selWidthPct}%` }} />
              <div className="music-trim-playhead" style={{ left: `${playheadPct}%` }} />
              <input type="range" min={0} max={Math.max(0, duration - 1)} step={0.1}
                value={clipStart} onChange={(e) => setStart(Number(e.target.value))}
                className="music-trim-slider" aria-label="Clip start" />
              <input type="range" min={0} max={Math.max(1, duration)} step={0.1}
                value={clipEnd} onChange={(e) => setEnd(Number(e.target.value))}
                className="music-trim-slider" aria-label="Clip end" />
            </div>
          </div>

          {!isYT && (
            <audio ref={audioRef} src={picked.previewUrl}
              onTimeUpdate={onAudioTimeUpdate}
              onEnded={() => { setPlaying(false); if (audioRef.current) audioRef.current.currentTime = clipStartRef.current; }}
              preload="auto" />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="music-picker-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="music-picker-modal" onClick={(e) => e.stopPropagation()}>
        <div className="music-picker-header">
          <button className="icon-btn" onClick={onClose}><IconX width={18} height={18} /></button>
          <div className="music-picker-title">Add music</div>
          <div style={{ width: 32 }} />
        </div>

        <div className="music-picker-tabs">
          <button className={`music-tab ${tab === 'songs' ? 'active' : ''}`} onClick={() => { setTab('songs'); setQuery(''); }}>Songs</button>
          <button className={`music-tab ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>Search</button>
        </div>

        {tab === 'search' && (
          <div className="music-search-wrap">
            <IconSearch width={16} height={16} />
            <input type="text" placeholder="Search any song, artist..." value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          </div>
        )}

        {sourceHint && (
          <div style={{
            margin: '0 16px 8px',
            padding: '8px 12px',
            background: 'rgba(0, 149, 246, 0.08)',
            borderRadius: 10,
            fontSize: 12,
            color: 'var(--accent)',
            fontWeight: 500,
          }}>
            ℹ️ {sourceHint}
          </div>
        )}

        <div className="music-list">
          {loading && <div className="music-loading">Loading…</div>}
          {!loading && results.length === 0 && tab === 'search' && query.trim() && (
            <div className="music-loading">No results for "{query}"</div>
          )}
          {!loading && results.length === 0 && tab === 'songs' && (
            <div className="music-loading">No songs found — try the Search tab</div>
          )}
          {results.map((r) => (
            <button key={r.id} className="music-row" onClick={() => selectSong(r)}>
              {r.artwork
                ? <img src={r.artwork} alt="" className="music-row-art" />
                : <div className="music-row-art music-row-art-empty"><IconMusic width={20} height={20} /></div>}
              <div className="music-row-text">
                <div className="music-row-title">{r.title}</div>
                <div className="music-row-artist">{r.artist}{r.duration ? <> · {fmtDur(r.duration)}</> : null}</div>
              </div>
              <div className="music-row-pick">Select</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MusicPicker;
