'use client';
import { useEffect, useState, useRef } from 'react';

export function usePresence() {
  const [count, setCount] = useState(1);
  const listenerIdRef = useRef<string>('');

  useEffect(() => {
    // Persistent listener ID stored in localStorage so page refreshes in the same browser NEVER change the count
    let storedId = '';
    try {
      storedId = localStorage.getItem('moss_listener_id') || '';
      if (!storedId) {
        storedId = 'moss_' + Math.random().toString(36).slice(2, 11);
        localStorage.setItem('moss_listener_id', storedId);
      }
    } catch {
      storedId = 'moss_' + Math.random().toString(36).slice(2, 11);
    }
    listenerIdRef.current = storedId;

    async function sendHeartbeat() {
      try {
        const postRes = await fetch('/api/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabId: listenerIdRef.current }),
        });
        const postData = await postRes.json();
        if (typeof postData.count === 'number') {
          setCount(postData.count);
          return;
        }

        const res = await fetch('/api/presence');
        const data = await res.json();
        if (typeof data.count === 'number') {
          setCount(data.count);
        }
      } catch {
        // silent fail
      }
    }

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15_000);

    // When the user actually closes the browser/tab, send a leave beacon to cleanly remove this tab
    const handleUnload = () => {
      if (navigator.sendBeacon && listenerIdRef.current) {
        navigator.sendBeacon(
          '/api/presence',
          new Blob([JSON.stringify({ tabId: listenerIdRef.current, action: 'leave' })], {
            type: 'application/json',
          })
        );
      }
    };

    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, []);

  return count;
}
