import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { connectDatabase, initializeDatabase } from './infra/mongo/database.js';
import { NewRelicErrorProvider } from './infra/newrelic/provider.js';
import { createLogger } from './logger.js';
import { startErrorLogSyncWorker } from './worker.js';

const logger = createLogger();
const config = loadConfig();
const database = await connectDatabase(config.mongo);
await initializeDatabase(database, config.admin, logger);

const errorProvider = new NewRelicErrorProvider(config.newRelic, logger);
const { app, sync } = createApp({ config, database, errorProvider, logger });
const server = app.listen(config.port, (error) => {
  if (error) throw error;
  logger.info({ port: config.port }, 'Thomas API is listening');
});
const worker = startErrorLogSyncWorker(
  (signal) => sync.syncAll(signal),
  config.errorLogSync,
  logger,
);

async function shutdown(): Promise<void> {
  logger.info('Shutting down');
  const closed = new Promise((resolve) => server.close(resolve));
  await Promise.all([worker.stop(), closed]);
  await database.close();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void shutdown());
}
