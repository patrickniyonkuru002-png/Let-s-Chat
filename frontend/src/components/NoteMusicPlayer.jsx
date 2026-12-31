import React, { useEffect, useRef } from 'react';
import { IconPause, IconPlay } from './Icons';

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

/**
 * NoteMusicPlayer — plays a note's trimmed music clip ONLY on user click.
 * `playing` must be a boolean; `true` = play, `false` = paused.
 * `onPlayChange` receives the note id (to play) or null (to stop).
 */
const NoteMusicPlayer = ({ note, playing, onPlayChange }) => {
  const audioRef = useRef(null);
  const ytDivRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const tickRef = useRef(null);
  const shouldPlayRef = useRef(false);
  const ytReadyRef = useRef(false);

  const hasYT = !!note.music_youtube_id;
  const hasPreview = !!note.music_preview_url;
  const start = note.music_start || 0;
  const end = note.music_end || (hasYT ? 0 : 30);

  /* ── Keep a ref of "should play" so callbacks read fresh value ── */
  useEffect(() => {
    shouldPlayRef.current = !!playing;

    if (!playing) {
      // Pause
      if (hasYT && ytPlayerRef.current) {
        try { ytPlayerRef.current.pauseVideo(); } catch {}
      }
      if (!hasYT && audioRef.current) {
        try { audioRef.current.pause(); } catch {}
      }
      return;
    }

    // Play from clip start — audio element
    if (!hasYT && audioRef.current) {
      const a = audioRef.current;
      try {
        if (a.currentTime < start || a.currentTime >= end) a.currentTime = start;
        a.play().catch(() => {});
      } catch {}
    }

    // Play from clip start — YouTube
    if (hasYT && ytReadyRef.current && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(start, true);
        ytPlayerRef.current.playVideo();
      } catch {}
    }
  }, [playing, start, end, hasYT]);

  /* ── YouTube iframe setup (silent, never plays on its own) ── */
  useEffect(() => {
    if (!hasYT || !ytDivRef.current) return;
    let cancelled = false;

    (async () => {
      const YT = await loadYouTubeApi();
      if (cancelled) return;
      if (ytPlayerRef.current) { try { ytPlayerRef.current.destroy(); } catch {} }

      const player = new YT.Player(ytDivRef.current, {
        videoId: note.music_youtube_id,
        playerVars: {
          playsinline: 1,
          controls: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          fs: 0,
          disablekb: 1,
          autoplay: 0,   // ⬅ never autoplay
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            ytPlayerRef.current = e.target;
            ytReadyRef.current = true;
            // Seek to clip start so if the user presses Play, it begins there
            try { e.target.seekTo(start, true); } catch {}
            // If user already clicked play while iframe was loading
            if (shouldPlayRef.current) {
              try {
                e.target.seekTo(start, true);
                e.target.playVideo();
              } catch {}
            }
          },
          onStateChange: (e) => {
            // If the clip ended (0), loop back to start
            if (e.data === 0) {
              try { e.target.seekTo(start, true); } catch {}
              if (shouldPlayRef.current) {
                try { e.target.playVideo(); } catch {}
              }
            }
          },
        },
      });
      ytPlayerRef.current = player;
    })();

    tickRef.current = setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      const t = p.getCurrentTime();
      if (end && t >= end) {
        try { p.seekTo(start, true); } catch {}
        if (!shouldPlayRef.current) {
          try { p.pauseVideo(); } catch {}
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      if (tickRef.current) clearInterval(tickRef.current);
      if (ytPlayerRef.current) { try { ytPlayerRef.current.destroy(); } catch {} }
      ytReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.music_youtube_id]);

  /* ── Preview audio loop check ── */
  const onAudioTime = () => {
    const a = audioRef.current; if (!a) return;
    if (end && a.currentTime >= end) {
      a.currentTime = start;
      if (!shouldPlayRef.current) {
        a.pause();
      } else {
        a.play().catch(() => {});
      }
    }
  };

  const toggle = (e) => {
    e.stopPropagation();
    if (!onPlayChange) return;
    onPlayChange(playing ? null : note.id);
  };

  return (
    <>
      {/* The tap target — play button OR just the whole row */}
      <button
        type="button"
        className="note-music-toggle"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <IconPause width={10} height={10} /> : <IconPlay width={10} height={10} />}
      </button>

      {hasYT && (
        <div className="yt-audio-only" aria-hidden>
          <div ref={ytDivRef} />
        </div>
      )}

      {!hasYT && hasPreview && (
        <audio
          ref={audioRef}
          src={note.music_preview_url}
          preload="none"
          onTimeUpdate={onAudioTime}
          onEnded={() => {
            if (onPlayChange) onPlayChange(null);
          }}
        />
      )}
    </>
  );
};

export default NoteMusicPlayer;