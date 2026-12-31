import { useEffect, useState, useCallback } from 'react';

const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const outputArray = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) outputArray[i] = raw.charCodeAt(i);
  return outputArray;
};

const API_URL = `${window.location.protocol === 'https:' ? 'https' : 'http'}://${window.location.hostname}:5000/api`;

export default function usePushNotifications() {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState('default');
  const [subscribed, setSubscribed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const isSupported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(isSupported);
    if (isSupported) setPermission(Notification.permission);
  }, []);

  const registerServiceWorker = useCallback(async () => {
    if (!supported) return null;
    try {
      const reg = await navigator.serviceWorker.register('/service-worker.js');
      return reg;
    } catch (e) {
      console.error('[push] SW register failed:', e);
      return null;
    }
  }, [supported]);

  const requestAndSubscribe = useCallback(async () => {
    setError('');
    if (!supported) {
      setError('Push notifications not supported in this browser');
      return false;
    }
    try {
      const reg = await registerServiceWorker();
      if (!reg) { setError('Service worker registration failed'); return false; }

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError('Notification permission denied');
        return false;
      }

      const token = localStorage.getItem('token');
      const r = await fetch(`${API_URL}/messages/push/public-key`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await r.json();
      if (!data.publicKey) {
        setError('Push not configured on server');
        return false;
      }

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.publicKey),
      });

      await fetch(`${API_URL}/messages/push/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(subscription.toJSON()),
      });

      setSubscribed(true);
      return true;
    } catch (e) {
      console.error('[push] subscribe failed:', e);
      setError(e.message || 'Subscribe failed');
      return false;
    }
  }, [supported, registerServiceWorker]);

  const unsubscribe = useCallback(async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        const token = localStorage.getItem('token');
        await fetch(`${API_URL}/messages/push/unsubscribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
        setSubscribed(false);
      }
    } catch (e) {
      console.error('[push] unsubscribe failed:', e);
    }
  }, []);

  useEffect(() => {
    if (supported && permission === 'granted') {
      requestAndSubscribe().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, permission]);

  return { supported, permission, subscribed, error, requestAndSubscribe, unsubscribe };
}