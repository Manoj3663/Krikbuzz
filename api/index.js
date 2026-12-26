import { config } from '../server/config.js';
import { initDatabase } from '../server/db.js';
import { initPostgresDatabase } from '../server/postgresDb.js';
import { createPubSub } from '../server/pubsub.js';
import { createMatchSimulator } from '../server/simulator.js';
import { createApp } from '../server/app.js';

let initialized;

async function getApp() {
  if (initialized) return initialized;

  const store = config.databaseUrl
    ? await initPostgresDatabase()
    : initDatabase(config.dbPath);
  const pubsub = await createPubSub();
  const wsHubRef = { current: null };
  const demoSim = createMatchSimulator({
    store,
    pubsub,
    matchId: 'demo',
    enabled: false,
  });
  const engSaSim = createMatchSimulator({
    store,
    pubsub,
    matchId: 'live-eng-sa',
    enabled: false,
  });
  const { app } = createApp({
    store,
    pubsub,
    simulator: demoSim,
    simulators: { demo: demoSim, 'live-eng-sa': engSaSim },
    wsHubRef,
  });

  initialized = app;
  return initialized;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
