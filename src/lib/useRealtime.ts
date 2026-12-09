import { useEffect, useRef } from 'react';

export interface RealtimeMessage {
  topics?: string[];
  event: string;
  payload: unknown;
  timestamp: string;
}

export function useRealtime(
  topics: string[],
  onMessage: (msg: RealtimeMessage) => void
) {
  const callbackRef = useRef(onMessage);
  callbackRef.current = onMessage;
  const topicsKey = topics.slice().sort().join('|');

  useEffect(() => {
    if (topics.length === 0) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByCleanup = false;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        ws?.send(JSON.stringify({ type: 'SUBSCRIBE', topics }));
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as RealtimeMessage;
          if (parsed && parsed.event && parsed.event !== 'CONNECTED') {
            callbackRef.current(parsed);
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(8000, 800 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicsKey]);
}
