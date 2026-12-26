import { WebSocketServer, WebSocket } from 'ws';
import { serializeBall } from './cricket.js';

/**
 * WebSocket Hub with Replay-Before-Live Guarantee (M3)
 *
 * When a client connects to /ws?matchId=<id>&since=<seq>:
 * 1. It enters `replaying` mode with a per-client queue.
 * 2. All persisted balls with `seq > since` are queried from SQLite and sent in strictly ascending `seq` order.
 * 3. Any live ball events that arrived while reading/sending replay are drained in order, skipping any `seq <= lastSentSeq`.
 * 4. Client transitions to `live` mode and receives all subsequent events immediately (single JSON.stringify per broadcast!).
 */
export function createWsHub({ server, store, pubsub }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map(); // matchId -> Set<clientState>

  function getRoom(matchId) {
    let room = rooms.get(matchId);
    if (!room) {
      room = new Set();
      rooms.set(matchId, room);
    }
    return room;
  }

  function safeSend(ws, rawJson) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(rawJson);
    }
  }

  function handleIncomingEvent(matchId, event) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;

    const raw = JSON.stringify(event);
    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.pendingQueue.push({ event, raw });
        continue;
      }

      // Guarantee strictly increasing ball seq per client
      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }
      safeSend(client.ws, raw);
    }
  }

  const unsubscribe = pubsub.subscribe(handleIncomingEvent);

  wss.on('connection', async (ws, req) => {
    let url;
    try {
      url = new URL(req.url || '/ws', 'http://localhost');
    } catch {
      ws.close(1008, 'Invalid URL');
      return;
    }

    const matchId = url.searchParams.get('matchId') || 'demo';
    const rawSince = url.searchParams.get('since');
    const sinceSeq = rawSince !== null && rawSince !== '' ? Math.max(0, parseInt(rawSince, 10) || 0) : 0;

    let match;
    try {
      match = await store.getMatch(matchId);
    } catch (err) {
      console.error('[wsHub] match lookup error:', err);
      ws.close(1011, 'Match lookup failed');
      return;
    }
    if (!match) {
      ws.send(JSON.stringify({ type: 'error', error: `Match "${matchId}" not found` }));
      ws.close(1008, 'Match not found');
      return;
    }

    const client = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      pendingQueue: [],
      lastSentSeq: sinceSeq,
    };

    const room = getRoom(matchId);
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    // Step 1: Replay missed balls strictly from persistent store in ascending seq order
    try {
      const missedRows = await store.getBallsSince(matchId, sinceSeq);
      for (const row of missedRows) {
        const ball = serializeBall(row);
        if (ball.seq > client.lastSentSeq) {
          client.lastSentSeq = ball.seq;
          safeSend(ws, JSON.stringify(ball));
        }
      }

      // Step 2: Drain any live events buffered during replay, preserving seq order & deduplicating
      if (client.pendingQueue.length > 0) {
        for (const item of client.pendingQueue) {
          if (item.event.type === 'ball') {
            if (item.event.seq <= client.lastSentSeq) continue;
            client.lastSentSeq = item.event.seq;
          }
          safeSend(ws, item.raw);
        }
        client.pendingQueue.length = 0;
      }

      client.replaying = false;

      // Step 3: Notify client that replay catch-up is complete and it is now live
      safeSend(
        ws,
        JSON.stringify({
          type: 'synced',
          matchId,
          since: sinceSeq,
          lastSeq: client.lastSentSeq,
          replayedCount: missedRows.length,
        })
      );
    } catch (err) {
      console.error('[wsHub] replay error:', err);
      client.replaying = false;
      client.pendingQueue.length = 0;
    }

    // Optional client-initiated ping message
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg?.type === 'ping') {
          safeSend(ws, JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore non-JSON control messages
      }
    });
  });

  // Heartbeat every 30s to clean up stale sockets
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          room.delete(client);
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 30_000);
  heartbeat.unref?.();

  return {
    getStats() {
      let totalClients = 0;
      const byMatch = {};
      for (const [mId, room] of rooms.entries()) {
        byMatch[mId] = room.size;
        totalClients += room.size;
      }
      return { totalClients, byMatch, pubsubMode: pubsub.mode };
    },
    async close() {
      clearInterval(heartbeat);
      unsubscribe();
      for (const client of wss.clients) {
        client.close(1001, 'Server shutting down');
      }
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
