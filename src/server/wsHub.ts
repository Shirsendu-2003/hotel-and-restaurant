import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

interface ClientMeta {
  topics: Set<string>;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<WebSocket, ClientMeta>();

  attach(server: HttpServer) {
    if (this.wss) return;

    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws) => {
      this.clients.set(ws, { topics: new Set(['/topic/public']) });

      ws.send(
        JSON.stringify({
          topic: '/topic/system',
          event: 'CONNECTED',
          payload: { ok: true },
          timestamp: new Date().toISOString(),
        })
      );

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as {
            type?: string;
            topics?: string[];
          };
          const meta = this.clients.get(ws);
          if (!meta) return;

          if (parsed.type === 'SUBSCRIBE' && Array.isArray(parsed.topics)) {
            meta.topics.clear();
            for (const topic of parsed.topics) {
              if (typeof topic === 'string' && topic.startsWith('/topic/')) {
                meta.topics.add(topic);
              }
            }
          }
        } catch {
          // Ignore malformed client frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
      });

      ws.on('error', () => {
        this.clients.delete(ws);
      });
    });
  }

  broadcast(topics: string[], event: string, payload: unknown) {
    if (!this.wss) return;

    const topicSet = new Set(topics);
    const frame = JSON.stringify({
      topics,
      event,
      payload,
      timestamp: new Date().toISOString(),
    });

    for (const [ws, meta] of this.clients.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const matched = topics.some((topic) => meta.topics.has(topic));
      if (matched || topicSet.has('/topic/public')) {
        ws.send(frame);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
