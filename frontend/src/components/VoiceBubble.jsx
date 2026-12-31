import React, { useEffect, useRef, useState } from 'react';
import { IconPlay, IconPause } from './Icons';

const VoiceBubble = ({ src, duration, mine }) => {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [realDuration, setRealDuration] = useState(duration || 0);
  const [bars, setBars] = useState(null);
  const audioRef = useRef(null);

  /* decode audio → waveform */
  useEffect(() => {
    let cancelled = false;
    const build = async () => {
      try {
        if (!src || !src.startsWith('data:')) return;
        const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType)) return;
        const base64 = src.split(',')[1];
        const bin = atob(base64);
        const len = bin.length;
        const buf = new Uint8Array(len);
        for (let i = 0; i < len; i++) buf[i] = bin.charCodeAt(i);
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = new AC();
        const audioBuf = await ctx.decodeAudioData(buf.buffer.slice(0));
        const data = audioBuf.getChannelData(0);
        const barCount = 32;
        const chunk = Math.max(1, Math.floor(data.length / barCount));
        const out = [];
        for (let i = 0; i < barCount; i++) {
          let sum = 0;
          for (let j = 0; j < chunk; j++) {
            const v = data[i * chunk + j] || 0;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / chunk);
          out.push(Math.max(0.22, Math.min(1, rms * 4)));   // never a tiny dot
        }
        if (!cancelled) {
          setBars(out);
          if (audioBuf.duration) setRealDuration(Math.round(audioBuf.duration));
        }
        try { ctx.close(); } catch {}
      } catch {}
    };
    build();
    return () => { cancelled = true; };
  }, [src]);

  /* fallback pseudo-bars — always tall enough to look like bars */
  const displayBars = bars || Array.from({ length: 32 }, (_, i) =>
    Math.max(0.25, Math.min(1, 0.35 + Math.abs(Math.sin(i * 0.55)) * 0.55))
  );

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) { a.pause(); setPlaying(false); }
    else { a.play(); setPlaying(true); }
  };

  const mmss = (n) => {
    const s = Math.max(0, Math.round(n || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <div className={`voice-bubble ${mine ? 'mine' : ''}`}>
      <button className="voice-play-btn" onClick={toggle}>
        {playing ? <IconPause width={16} height={16} /> : <IconPlay width={16} height={16} />}
      </button>

      <div className="voice-wave">
        {displayBars.map((h, i) => {
          const active = (i / displayBars.length) * 100 <= progress;
          return (
            <span
              key={i}
              className={`voice-bar ${active ? 'active' : ''}`}
              style={{ height: `${Math.max(4, h * 26)}px` }}
            />
          );
        })}
      </div>

      <span className="voice-time">{mmss(realDuration)}</span>

      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.target.duration;
          if (d && isFinite(d) && d > 0) setRealDuration(Math.round(d));
        }}
        onTimeUpdate={(e) => {
          const a = e.target;
          if (a.duration) setProgress((a.currentTime / a.duration) * 100);
        }}
        onEnded={() => { setPlaying(false); setProgress(0); }}
      />
    </div>
  );
};

export default VoiceBubble;
