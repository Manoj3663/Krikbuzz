import { EventEmitter } from 'node:events';
import { config } from './config.js';

/**
 * Pub/Sub abstraction supporting multi-instance WebSocket fan-out (G1).
 * - If REDIS_URL is set and `ioredis` is installed, publishes/subscribes via Redis.
 * - Otherwise uses an in-process EventEmitter (zero external dependencies).
 */
export async function createPubSub() {
  const CHANNEL_PREFIX = 'krikbuzz:match:';

  if (config.redisUrl) {
    try {
      const { default: Redis } = await import('ioredis');
      const pub = new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      const sub = new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      await Promise.all([pub.connect(), sub.connect()]);

      const handlers = new Set();
      await sub.psubscribe(`${CHANNEL_PREFIX}*`);
      sub.on('pmessage', (_pattern, channel, message) => {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        let parsed;
        try {
          parsed = JSON.parse(message);
        } catch {
          return;
        }
        for (const handler of handlers) handler(matchId, parsed);
      });

      console.log(`[pubsub] Connected to Redis at ${config.redisUrl} (instance=${config.instanceId})`);
      return {
        mode: 'redis',
        publish(matchId, event) {
          pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(event)).catch((err) => {
            console.error('[pubsub] Redis publish error:', err.message);
          });
        },
        subscribe(handler) {
          handlers.add(handler);
          return () => handlers.delete(handler);
        },
        async close() {
          await Promise.allSettled([pub.quit(), sub.quit()]);
        },
      };
    } catch (err) {
      console.warn(`[pubsub] Redis unavailable (${err.message}); falling back to in-memory bus.`);
    }
  }

  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  return {
    mode: 'memory',
    publish(matchId, event) {
      emitter.emit('event', matchId, event);
    },
    subscribe(handler) {
      emitter.on('event', handler);
      return () => emitter.off('event', handler);
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}
