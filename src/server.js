import { setTimeout as wait } from 'node:timers/promises';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, ensureSchema, recordDeployment } from './db.js';

const START_ATTEMPTS = 30;
const RETRY_DELAY_MS = 2_000;

/** Watchtower startet nur die App neu. Darum wartet sie selbst, bis die Datenbank bereit ist. */
async function prepareDatabase(pool, log) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await ensureSchema(pool);
      return;
    } catch (error) {
      if (attempt >= START_ATTEMPTS) throw error;
      log.warn({ attempt, reason: error.message }, 'Datenbank noch nicht bereit');
      await wait(RETRY_DELAY_MS);
    }
  }
}

const config = loadConfig();
const pool = createPool(config.database, (error) => {
  app.log.warn({ reason: error.message }, 'Verbindung zur Datenbank verloren');
});
const app = await buildApp({ pool, config, logger: { level: 'info', base: undefined } });

async function stop(signal) {
  app.log.info({ signal }, 'App wird beendet');
  await app.close();
  await pool.end();
}
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    stop(signal).then(() => process.exit(0), (error) => {
      app.log.error({ err: error }, 'Beenden fehlgeschlagen');
      process.exit(1);
    });
  });
}

try {
  await prepareDatabase(pool, app.log);
  const isNewVersion = await recordDeployment(pool, config);
  await app.listen({ host: '0.0.0.0', port: config.port });
  app.log.info({ version: config.version, revision: config.revision, isNewVersion }, 'Mainstay ist bereit');
} catch (error) {
  app.log.fatal({ err: error }, 'Start fehlgeschlagen');
  process.exit(1);
}
