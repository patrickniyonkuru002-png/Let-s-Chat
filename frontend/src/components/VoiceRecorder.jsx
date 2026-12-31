import React, { useEffect, useRef, useState } from 'react';
import { IconX, IconSend } from './Icons';

const VoiceRecorder = ({ onCancel, onSend, onRecordingChange }) => {
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const startTimeRef = useRef(null);
  const timerRef = useRef(null);
  const heartbeatRef = useRef(null);
  const onRecordingChangeRef = useRef(onRecordingChange);
  const recordingNotifiedRef = useRef(false);

  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => { onRecordingChangeRef.current = onRecordingChange; }, [onRecordingChange]);

  useEffect(() => {
    start();
    const onKey = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleSend(); }
      else if (e.key === 'Escape') { e.preventDefault(); handleCancel(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopEverything();
      if (recordingNotifiedRef.current) onRecordingChangeRef.current?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopEverything = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    if (audioCtxRef.current) { try { audioCtxRef.current.close(); } catch {} }
  };

  /* ─── Draw live waveform (visible bars) ─────────── */
  const drawWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bufferLength = analyser.frequencyBinCount;
    const data = new Uint8Array(bufferLength);
    analyser.getByteTimeDomainData(data);

    const barCount = 40;
    const step = Math.floor(bufferLength / barCount);
    const bars = [];
    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) {
        const v = (data[i * step + j] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / step);
      // Always show a visible minimum so the bar is never "empty" — silence = 6px, loud = 32px
      bars.push(Math.max(0.10, Math.min(1, rms * 3.2)));
    }

    ctx.clearRect(0, 0, w, h);

    // Gradient fill
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#0095f6');
    grad.addColorStop(1, '#7c3aed');
    ctx.fillStyle = grad;

    const barW = w / barCount;
    const gap = 2;
    for (let i = 0; i < barCount; i++) {
      const barH = Math.max(6, bars[i] * h * 0.85);
      const x = i * barW + gap / 2;
      const y = (h - barH) / 2;
      const wBar = Math.max(1.5, barW - gap);
      const r = wBar / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, wBar, barH, r);
      else ctx.rect(x, y, wBar, barH);
      ctx.fill();
    }

    rafRef.current = requestAnimationFrame(drawWaveform);
  };

  /* ─── Start recorder ────────────────────────────── */
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AC = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AC();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);
      analyserRef.current = analyser;

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.start();
      recordingNotifiedRef.current = true;
      onRecordingChangeRef.current?.(true);
      heartbeatRef.current = setInterval(() => onRecordingChangeRef.current?.(true), 4000);

      startTimeRef.current = Date.now();
      timerRef.current = setInterval(() => {
        setSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 200);

      drawWaveform();
    } catch {
      setError('Microphone access denied');
    }
  };

  /* ─── Finish ────────────────────────────────────── */
  const finish = () => new Promise((resolve) => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') return resolve();
    rec.onstop = () => resolve(new Blob(chunksRef.current, { type: 'audio/webm' }));
    rec.stop();
  });

  const handleCancel = async () => {
    if (sending) return;
    await finish();
    stopEverything();
    if (recordingNotifiedRef.current) {
      recordingNotifiedRef.current = false;
      onRecordingChangeRef.current?.(false);
    }
    onCancel();
  };

  const handleSend = async () => {
    if (sending) return;
    setSending(true);
    const realSeconds = startTimeRef.current
      ? Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000))
      : seconds;
    const b = await finish();
    stopEverything();
    if (recordingNotifiedRef.current) {
      recordingNotifiedRef.current = false;
      onRecordingChangeRef.current?.(false);
    }
    if (!b || b.size === 0) { setSending(false); onCancel(); return; }
    const reader = new FileReader();
    reader.onload = () => onSend({ dataUrl: reader.result, duration: realSeconds });
    reader.readAsDataURL(b);
  };

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="voice-recorder">
      <button className="vr-btn" onClick={handleCancel} title="Cancel (Esc)" disabled={sending}>
        <IconX width={18} height={18} />
      </button>

      <div className="vr-body">
        {error ? (
          <span className="vr-error">{error}</span>
        ) : (
          <>
            <span className="vr-time">{mmss}</span>
            <canvas ref={canvasRef} className="vr-wave" aria-label="live waveform" />
          </>
        )}
      </div>

      <button
        className="vr-btn primary"
        onClick={handleSend}
        title="Send (Enter)"
        disabled={!!error || sending}
      >
        <IconSend width={18} height={18} />
      </button>
    </div>
  );
};

export default VoiceRecorder;
