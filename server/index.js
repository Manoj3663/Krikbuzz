import http from 'node:http';
import { config, getActiveAiProvider } from './config.js';
import { initDatabase } from './db.js';
import { createPubSub } from './pubsub.js';
import { createWsHub } from './wsHub.js';
import { createMatchSimulator } from './simulator.js';
import { createApp } from './app.js';

async function main() {
  const store = initDatabase(config.dbPath);
  const pubsub = await createPubSub();
  const simulator = createMatchSimulator({
    store,
    pubsub,
    matchId: 'demo',
    enabled: config.simulatorEnabled,
    intervalMs: config.simulatorIntervalMs,
    boundaryDelayMs: config.simulatorBoundaryDelayMs,
  });

  const wsHubRef = { current: null };
  const { app, close: closeApp } = createApp({ store, pubsub, simulator, wsHubRef });

  const server = http.createServer(app);
  const wsHub = createWsHub({ server, store, pubsub });
  wsHubRef.current = wsHub;

  server.listen(config.port, config.host, () => {
    console.log(
      `[krikbuzz] Server running at http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`
    );
    console.log(
      `[krikbuzz] DB=${config.dbPath} | PubSub=${pubsub.mode} | AI=${getActiveAiProvider()} | Simulator=${config.simulatorEnabled ? `ON (${config.simulatorIntervalMs}ms, boundary=${config.simulatorBoundaryDelayMs}ms)` : 'OFF'}`
    );
    simulator.start();
  });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('[krikbuzz] Shutting down gracefully...');
    simulator.stop();
    await wsHub.close();
    closeApp();
    await pubsub.close();
    store.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[krikbuzz] Fatal startup error:', err);
  process.exit(1);
});
