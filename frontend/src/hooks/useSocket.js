import { useEffect, useRef, useState, useCallback } from 'react';

const getWsBase = () => {
  const configured = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
  if (configured) return `${configured.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/ws`;
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.hostname}:5000/ws`;
};

export default function useSocket(onEvent) {
  const wsRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  const stoppingRef = useRef(false);
  const retryRef = useRef(null);

  useEffect(() => { handlerRef.current = onEvent; }, [onEvent]);

  const connect = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED) {
      wsRef.current.close();
    }

    let ws;
    try { ws = new WebSocket(`${getWsBase()}/${token}`); } catch { return; }
    wsRef.current = ws;

    ws.onopen = () => {
      if (stoppingRef.current) { try { ws.close(); } catch {} return; }
      setConnected(true);
    };
    ws.onclose = () => {
      setConnected(false);
      if (stoppingRef.current) return;
      if (retryRef.current) clearTimeout(retryRef.current);
      retryRef.current = setTimeout(connect, 2000);
    };
    ws.onmessage = (e) => {
      try { handlerRef.current?.(JSON.parse(e.data)); } catch {}
    };
  }, []);

  useEffect(() => {
    stoppingRef.current = false;
    connect();
    return () => {
      stoppingRef.current = true;
      if (retryRef.current) clearTimeout(retryRef.current);
      setTimeout(() => {
        if (wsRef.current) {
          try {
            if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
              wsRef.current.close();
            }
          } catch {}
        }
      }, 100);
    };
  }, [connect]);

  const send = useCallback((payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  return { send, connected };
}
