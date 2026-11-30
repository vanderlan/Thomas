import { randomBytes, randomUUID } from 'node:crypto';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import request from 'supertest';
import { loadConfig } from '../../src/config.js';
import type { ErrorProvider, NewRelicErrorEvent } from '../../src/domain/entities.js';
import { createApp } from '../../src/http/app.js';
import { connectDatabase, initializeDatabase } from '../../src/infra/mongo/database.js';
import { createLogger } from '../../src/logger.js';

/** Replaces the NewRelic API: events are configured per application and calls are recorded. */
export class FakeErrorProvider implements ErrorProvider {
  readonly events = new Map<string, NewRelicErrorEvent[]>();
  readonly calls: { newRelicId: string; since: Date; until: Date }[] = [];

  getErrors(newRelicId: string, since: Date, until: Date): Promise<NewRelicErrorEvent[]> {
    this.calls.push({ newRelicId, since, until });
    return Promise.resolve(this.events.get(newRelicId) ?? []);
  }
}

export async function startTestApi() {
  const container: StartedMongoDBContainer = await new MongoDBContainer('mongo:7.0').start();
  const admin = {
    email: 'admin@example.com',
    password: randomBytes(12).toString('hex'),
    name: 'Test Admin',
  };
  const config = loadConfig({
    MONGODB_URI: `${container.getConnectionString()}?directConnection=true`,
    MONGODB_DATABASE: 'thomas-tests',
    JWT_SECRET: randomBytes(48).toString('hex'),
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD: admin.password,
    ADMIN_NAME: admin.name,
    ERROR_LOG_SYNC_ENABLED: 'false',
  });
  const logger = createLogger('silent');
  const database = await connectDatabase(config.mongo);
  await initializeDatabase(database, config.admin, logger);

  const errorProvider = new FakeErrorProvider();
  const { app, sync } = createApp({ config, database, errorProvider, logger });
  const anonymous = request(app);

  const login = async (email = admin.email, password = admin.password) =>
    (await anonymous.post('/Auth/Login').send({ email, password }).expect(200)).body as {
      token: string;
      refreshToken: string;
    };

  const { token } = await login();
  const client = request.agent(app).set('Authorization', `Bearer ${token}`);

  return {
    app,
    admin,
    anonymous,
    client,
    login,
    sync,
    database,
    errorProvider,
    async stop() {
      await database.close();
      await container.stop();
    },
  };
}

export type TestApi = Awaited<ReturnType<typeof startTestApi>>;

export function projectRequest() {
  return {
    name: `Project ${randomUUID()}`,
    description: 'A test project',
    newRelicId: randomUUID(),
    gitHubRepository: 'example-org/example-repo',
    gitHubKeys: { accessToken: `fake-${randomUUID()}`, privateKey: null },
    priorityBranch: 'main',
  };
}

export function userRequest(profile = 1) {
  return {
    name: 'Test User',
    email: `${randomUUID()}@example.com`,
    password: randomUUID(),
    profile,
  };
}

export function errorEvent(errorClass: string, message: string): NewRelicErrorEvent {
  return {
    timestamp: new Date(),
    errorClass,
    message,
    transactionName: 'WebTransaction/orders/get',
    stackTrace: 'at handler (orders.ts:1)',
    errorGroupId: 'group-1',
  };
}
