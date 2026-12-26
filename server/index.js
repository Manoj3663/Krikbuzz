import http from 'node:http';
import { config, getActiveAiProvider } from './config.js';
import { initDatabase } from './db.js';
import { createPubSub } from './pubsub.js';
import { createWsHub } from './wsHub.js';
import { createMatchSimulator } from './simulator.js';
import { createApp } from './app.js';
import { initPostgresDatabase } from './postgresDb.js';

async function main() {
  const store = config.databaseUrl
    ? await initPostgresDatabase()
    : initDatabase(config.dbPath);
  const pubsub = await createPubSub();
  const demoSim = createMatchSimulator({
    store,
    pubsub,
    matchId: 'demo',
    enabled: config.simulatorEnabled,
    intervalMs: config.simulatorIntervalMs,
    boundaryDelayMs: config.simulatorBoundaryDelayMs,
    wicketDelayMs: config.simulatorWicketDelayMs,
    oneRunDelayMs: config.simulatorOneRunDelayMs,
    twoRunDelayMs: config.simulatorTwoRunDelayMs,
    threeRunDelayMs: config.simulatorThreeRunDelayMs,
  });
  const engSaSim = createMatchSimulator({
    store,
    pubsub,
    matchId: 'live-eng-sa',
    enabled: config.simulatorEnabled,
    intervalMs: config.simulatorIntervalMs,
    boundaryDelayMs: config.simulatorBoundaryDelayMs,
    wicketDelayMs: config.simulatorWicketDelayMs,
    oneRunDelayMs: config.simulatorOneRunDelayMs,
    twoRunDelayMs: config.simulatorTwoRunDelayMs,
    threeRunDelayMs: config.simulatorThreeRunDelayMs,
  });
  const simulators = {
    demo: demoSim,
    'live-eng-sa': engSaSim,
  };

  const wsHubRef = { current: null };
  const { app, close: closeApp } = createApp({ store, pubsub, simulator: demoSim, simulators, wsHubRef });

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
    demoSim.start();
    // Stagger second live match by 4s so both feeds update independently
    setTimeout(() => engSaSim.start(), 4000).unref?.();
  });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('[krikbuzz] Shutting down gracefully...');
    demoSim.stop();
    engSaSim.stop();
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
