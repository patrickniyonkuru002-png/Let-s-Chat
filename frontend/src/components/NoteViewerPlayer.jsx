import React, { useEffect, useRef } from 'react';
import { IconPlay, IconPause } from './Icons';

let ytApiPromise = null;
const loadYouTubeApi = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const readyBeforeLoad = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      readyBeforeLoad?.();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
};

const NoteViewerPlayer = ({ note, playing, onPlayChange }) => {
  const audioRef = useRef(null);
  const ytContainerRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const shouldPlayRef = useRef(false);
  const onPlayChangeRef = useRef(onPlayChange);
  const hasYouTube = !!note.music_youtube_id;
  shouldPlayRef.current = !!playing;
  const start = Math.max(0, Number(note.music_start) || 0);
  const savedEnd = Number(note.music_end) || start + 20;
  const end = Math.min(savedEnd, start + 20);

  useEffect(() => { onPlayChangeRef.current = onPlayChange; }, [onPlayChange]);

  useEffect(() => {
    let cancelled = false;
    let clipTimer;
    if (!hasYouTube || !ytContainerRef.current) return undefined;

    loadYouTubeApi().then((YT) => {
      if (cancelled || !ytContainerRef.current) return;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = new YT.Player(ytContainerRef.current, {
        videoId: note.music_youtube_id,
        playerVars: { playsinline: 1, controls: 0, modestbranding: 1, rel: 0, autoplay: shouldPlayRef.current ? 1 : 0 },
        events: {
          onReady: ({ target }) => {
            if (cancelled) return;
            ytPlayerRef.current = target;
            target.seekTo(start, true);
            if (shouldPlayRef.current) target.playVideo();
          },
          onStateChange: ({ data, target }) => {
            if (data === 0) {
              target.pauseVideo();
              target.seekTo(start, true);
              shouldPlayRef.current = false;
              onPlayChangeRef.current?.(null);
            }
          },
        },
      });
    }).catch(() => {});

    clipTimer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!shouldPlayRef.current || !player || typeof player.getCurrentTime !== 'function') return;
      if (player.getCurrentTime() >= end) {
        player.pauseVideo();
        player.seekTo(start, true);
        shouldPlayRef.current = false;
        onPlayChangeRef.current?.(null);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearInterval(clipTimer);
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
    };
  }, [hasYouTube, note.music_youtube_id, start, end]);

  useEffect(() => {
    shouldPlayRef.current = !!playing;
    if (hasYouTube) {
      const player = ytPlayerRef.current;
      if (!player) return;
      if (playing) {
        player.seekTo(start, true);
        player.playVideo();
      } else player.pauseVideo();
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.currentTime = start;
      audio.play().catch(() => {});
    } else audio.pause();
  }, [playing, hasYouTube, start]);

  const toggle = (event) => {
    event.stopPropagation();
    if (onPlayChange) onPlayChange(playing ? null : note.id);
  };

  const hasAudio = hasYouTube || !!note.music_preview_url;
  return (
    <>
      <button
        type="button"
        className="note-viewer-play-btn"
        onClick={toggle}
        disabled={!hasAudio}
        title={hasAudio ? (playing ? 'Pause' : 'Play 20-second clip') : 'Preview unavailable'}
      >
        {playing ? <IconPause width={14} height={14} /> : <IconPlay width={14} height={14} />}
      </button>
      {hasYouTube && <div className="yt-audio-only" aria-hidden><div ref={ytContainerRef} /></div>}
      {!hasYouTube && note.music_preview_url && (
        <audio
          ref={audioRef}
          src={note.music_preview_url}
          preload="none"
          onTimeUpdate={() => {
            const audio = audioRef.current;
            if (audio && audio.currentTime >= end) {
              audio.pause();
              audio.currentTime = start;
              shouldPlayRef.current = false;
              onPlayChangeRef.current?.(null);
            }
          }}
          onEnded={() => onPlayChangeRef.current?.(null)}
        />
      )}
    </>
  );
};

export default NoteViewerPlayer;
