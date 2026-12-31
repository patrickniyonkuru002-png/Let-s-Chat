import React, { useEffect, useRef, useState } from 'react';
import { IconMicOn, IconMicOff, IconCamOn, IconCamOff, IconCallEnd, IconPhoneIncoming } from './Icons';
import { DEFAULT_AVATAR } from '../utils/defaultAvatar';

const CallOverlay = ({ call, onAccept, onDecline, onEnd, wsSend }) => {
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(call?.type === 'audio');
  const [mediaError, setMediaError] = useState('');
  const [mediaReady, setMediaReady] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [connectionState, setConnectionState] = useState('new');

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pcRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const ringtoneRef = useRef(null);      // HTMLAudioElement for /ring.mp3
  const vibrateRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const pendingOfferRef = useRef(null);
  const pcReadyRef = useRef(false);
  const callRef = useRef(call);
  const wsSendRef = useRef(wsSend);

  useEffect(() => { callRef.current = call; }, [call]);
  useEffect(() => { wsSendRef.current = wsSend; }, [wsSend]);

  const isIncoming = call?.direction === 'incoming';
  const isRinging = call?.status === 'ringing';
  const isConnected = call?.status === 'connected';

  /* ─── Ringtone using /ring.mp3 ─── */
  useEffect(() => {
    if (isRinging) {
      try {
        if (!ringtoneRef.current) {
          const audio = new Audio('/ring.mp3');
          audio.loop = true;
          audio.volume = 1.0;   // MAX volume
          ringtoneRef.current = audio;
        }
        // Try to play — may fail on mobile until a user gesture
        ringtoneRef.current.currentTime = 0;
        ringtoneRef.current.play().catch((e) => {
          console.warn('[call] ring.mp3 autoplay blocked:', e.message);
        });

        // Vibration as backup
        if (navigator.vibrate) {
          navigator.vibrate([600, 300, 600, 300, 600, 2000]);
          vibrateRef.current = setInterval(() => {
            if (navigator.vibrate) navigator.vibrate([600, 300, 600, 300, 600, 2000]);
          }, 4000);
        }
      } catch (e) {
        console.error('[call] ringtone fail:', e);
      }
    } else {
      if (ringtoneRef.current) {
        try {
          ringtoneRef.current.pause();
          ringtoneRef.current.currentTime = 0;
        } catch {}
      }
      if (vibrateRef.current) { clearInterval(vibrateRef.current); vibrateRef.current = null; }
      if (navigator.vibrate) navigator.vibrate(0);
    }

    return () => {
      if (ringtoneRef.current) {
        try { ringtoneRef.current.pause(); } catch {}
      }
      if (vibrateRef.current) { clearInterval(vibrateRef.current); vibrateRef.current = null; }
      if (navigator.vibrate) navigator.vibrate(0);
    };
  }, [isRinging]);

  useEffect(() => {
    if (isConnected && remoteConnected) {
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } else if (!isConnected) {
      if (timerRef.current) clearInterval(timerRef.current);
      setSeconds(0);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isConnected, remoteConnected]);

  /* ─── WebRTC setup ─── */
  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;

    const setup = async () => {
      try {
        // Let mobile browsers select their native echo cancellation path.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: call.type === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const microphoneTrack = stream.getAudioTracks()[0];
        if (microphoneTrack?.applyConstraints) {
          try {
            await microphoneTrack.applyConstraints({
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            });
          } catch { /* Keep the browser's default mobile audio processing. */ }
        }

        if (localVideoRef.current && call.type === 'video') {
          localVideoRef.current.srcObject = stream;
        }
        setMediaReady(true);

        const pc = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
          ],
          iceCandidatePoolSize: 10,
          bundlePolicy: 'max-bundle',
        });
        pcRef.current = pc;

        stream.getTracks().forEach((track) => {
          const sender = pc.addTrack(track, stream);
          try {
            const params = sender.getParameters();
            if (!params.encodings) params.encodings = [{}];
            params.encodings[0].maxBitrate = track.kind === 'video' ? 1500000 : 64000;
            sender.setParameters(params).catch(() => {});
          } catch {}
        });

        pc.ontrack = (event) => {
          console.log('[call] ontrack:', event.track.kind);
          const [remoteStream] = event.streams;
          if (!remoteStream) return;

          if (call.type === 'video' && remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
            remoteVideoRef.current.muted = true;
            remoteVideoRef.current.play().catch(() => {});
          }
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remoteStream;
            remoteAudioRef.current.muted = false;   // ← ensure not muted
            remoteAudioRef.current.play().catch(() => {});
          }
          setRemoteConnected(true);
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            wsSendRef.current({ type: 'webrtc:ice', recipient_id: callRef.current.user.id, candidate: event.candidate });
          }
        };

        pc.onconnectionstatechange = () => {
          setConnectionState(pc.connectionState);
          if (pc.connectionState === 'connected') setRemoteConnected(true);
        };

        pcReadyRef.current = true;

        if (pendingOfferRef.current) {
          const offer = pendingOfferRef.current;
          pendingOfferRef.current = null;
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          wsSendRef.current({ type: 'webrtc:answer', recipient_id: callRef.current.user.id, answer });
        } else if (!isIncoming) {
          const offer = await pc.createOffer();
          try {
            const codecs = RTCRtpSender.getCapabilities('audio')?.codecs || [];
            const opus = codecs.filter(c => c.mimeType === 'audio/opus');
            const rest = codecs.filter(c => c.mimeType !== 'audio/opus');
            if (opus.length && pc.getTransceivers) {
              pc.getTransceivers().forEach(t => {
                if (t.sender && t.sender.track?.kind === 'audio' && t.setCodecPreferences) {
                  t.setCodecPreferences([...opus, ...rest]);
                }
              });
            }
          } catch {}
          await pc.setLocalDescription(offer);
          wsSendRef.current({ type: 'webrtc:offer', recipient_id: callRef.current.user.id, offer });
        }

        for (const cand of pendingCandidatesRef.current) {
          try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
        }
        pendingCandidatesRef.current = [];
      } catch (e) {
        console.error('[call] setup:', e);
        let msg = 'Could not access camera/mic.';
        if (e.name === 'NotAllowedError') msg = 'Permission denied — allow camera & mic in browser settings.';
        else if (e.name === 'NotFoundError') msg = 'No camera/microphone found on this device.';
        else if (e.name === 'NotReadableError') msg = 'Camera/mic in use by another app.';
        else if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
          msg = 'Camera/mic requires HTTPS — open the site over https://.';
        }
        setMediaError(msg);
      }
    };

    setup();
    return () => {
      cancelled = true;
      pcReadyRef.current = false;
      if (pcRef.current) { try { pcRef.current.close(); } catch {} pcRef.current = null; }
      if (streamRef.current) { try { streamRef.current.getTracks().forEach(t => t.stop()); } catch {} streamRef.current = null; }
    };
  }, [isConnected, call?.type, call?.user?.id, isIncoming]);

  useEffect(() => {
    if (!isConnected) return;
    const handleSignal = async (e) => {
      const data = e.detail;
      const pc = pcRef.current;

      if (data.type === 'webrtc:offer') {
        if (!pcReadyRef.current || !pc) { pendingOfferRef.current = data.offer; return; }
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          wsSendRef.current({ type: 'webrtc:answer', recipient_id: callRef.current.user.id, answer });
        } catch (err) { console.error('[call] offer:', err); }
        return;
      }

      if (data.type === 'webrtc:answer') {
        if (!pc || !pcReadyRef.current) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          for (const c of pendingCandidatesRef.current) {
            try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
          }
          pendingCandidatesRef.current = [];
        } catch (err) { console.error('[call] answer:', err); }
        return;
      }

      if (data.type === 'webrtc:ice') {
        if (!pc || !pcReadyRef.current || !pc.remoteDescription || !pc.remoteDescription.type) {
          pendingCandidatesRef.current.push(data.candidate);
          return;
        }
        try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); }
        catch (err) { pendingCandidatesRef.current.push(data.candidate); }
      }
    };
    window.addEventListener('webrtc-signal', handleSignal);
    return () => window.removeEventListener('webrtc-signal', handleSignal);
  }, [isConnected]);

  useEffect(() => {
    if (streamRef.current) streamRef.current.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  }, [muted]);
  useEffect(() => {
    if (streamRef.current) streamRef.current.getVideoTracks().forEach((t) => { t.enabled = !camOff; });
  }, [camOff]);

  if (!call) return null;
  const mmss = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

  const overlayStyle = {
    position: 'fixed', inset: 0,
    background: 'linear-gradient(135deg, #eaf2ff 0%, #f3eaff 50%, #ffeaf5 100%)',
    zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
  };

  const videoBoxStyle = {
    position: 'absolute', inset: 0,
    backgroundColor: '#eaf2ff',
    backgroundImage: 'linear-gradient(135deg, #eaf2ff, #f3eaff, #ffeaf5)',
  };

  const titleStyle = { fontSize: 26, fontWeight: 700, color: '#1c1c1e', marginTop: 8 };
  const statusStyle = { fontSize: 15, color: '#6e6e73', fontVariantNumeric: 'tabular-nums' };

  const actionBase = {
    width: 60, height: 60, borderRadius: '50%',
    background: 'rgba(255, 255, 255, 0.9)', color: '#1c1c1e',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    border: 'none', cursor: 'pointer',
    boxShadow: '0 4px 16px rgba(31, 38, 135, 0.18)',
    transition: 'all 0.15s ease',
  };

  const statusLabel = () => {
    if (!isConnected) return isIncoming ? 'Incoming call…' : 'Ringing…';
    if (!mediaReady) return 'Preparing…';
    if (!remoteConnected) return connectionState === 'connecting' ? 'Connecting…' : 'Ringing…';
    return mmss(seconds);
  };

  return (
    <div className="call-overlay" style={overlayStyle}>
      <div className="call-stage">
        {mediaError ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, padding: '40px 20px', textAlign: 'center', maxWidth: 400 }}>
            <div style={{ fontSize: 48 }}>⚠️</div>
            <div style={{ fontSize: 15, lineHeight: 1.5, color: '#1c1c1e', background: 'rgba(255,255,255,0.9)', padding: '16px 20px', borderRadius: 12 }}>{mediaError}</div>
            <button style={{ ...actionBase, background: '#ff3b30', color: '#fff' }} onClick={() => onEnd('canceled', 0)}>
              <IconCallEnd width={22} height={22} />
            </button>
          </div>
        ) : call.type === 'video' && isConnected ? (
          <div style={videoBoxStyle}>
            <video ref={remoteVideoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', background: '#eaf2ff' }} />
            <audio ref={remoteAudioRef} autoPlay style={{ display: 'none' }} />
            <video ref={localVideoRef} autoPlay muted playsInline
              style={{ position: 'absolute', top: 24, right: 24, width: 140, height: 200, borderRadius: 16, objectFit: 'cover', backgroundColor: '#eaf2ff', boxShadow: '0 10px 30px rgba(31, 38, 135, 0.25)', border: '3px solid #ffffff', transform: 'scaleX(-1)' }} />
          </div>
        ) : (
          <div className="call-audio" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, paddingTop: 60 }}>
            <audio ref={remoteAudioRef} autoPlay />
            <div style={{ width: 180, height: 180, borderRadius: '50%', padding: 6, background: 'linear-gradient(135deg, #0a84ff, #9333ea, #ec4899)' }}>
              <img src={call.user?.avatar || DEFAULT_AVATAR} alt="user" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', background: '#eaf2ff' }} />
            </div>
            <div style={titleStyle}>{call.user?.full_name || call.user?.username}</div>
            <div style={statusStyle}>{statusLabel()}</div>
          </div>
        )}

        <div style={{ position: 'fixed', bottom: 40, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 20 }}>
          {isIncoming && isRinging ? (
            <>
              <button style={{ ...actionBase, background: '#ff3b30', color: '#fff' }} onClick={onDecline}><IconCallEnd width={22} height={22} /></button>
              <button style={{ ...actionBase, background: '#34c759', color: '#fff' }} onClick={onAccept}><IconPhoneIncoming width={22} height={22} /></button>
            </>
          ) : (
            <>
              <button style={{ ...actionBase, ...(muted ? { background: 'linear-gradient(135deg, #0095f6, #7c3aed)', color: '#fff' } : {}) }} onClick={() => setMuted(!muted)}>
                {muted ? <IconMicOff width={22} height={22} /> : <IconMicOn width={22} height={22} />}
              </button>
              {call.type === 'video' && (
                <button style={{ ...actionBase, ...(camOff ? { background: 'linear-gradient(135deg, #0095f6, #7c3aed)', color: '#fff' } : {}) }} onClick={() => setCamOff(!camOff)}>
                  {camOff ? <IconCamOff width={22} height={22} /> : <IconCamOn width={22} height={22} />}
                </button>
              )}
              <button style={{ ...actionBase, background: '#ff3b30', color: '#fff' }} onClick={() => onEnd(isConnected ? 'answered' : 'canceled', seconds)}>
                <IconCallEnd width={22} height={22} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CallOverlay;
