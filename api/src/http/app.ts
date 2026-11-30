import { randomUUID } from 'node:crypto';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { AuthService } from '../application/auth.js';
import { ErrorLogService } from '../application/error-logs.js';
import { ErrorSyncService } from '../application/error-sync.js';
import { ProjectService } from '../application/projects.js';
import { UserService } from '../application/users.js';
import type { Config } from '../config.js';
import type { ErrorProvider } from '../domain/entities.js';
import type { Database } from '../infra/mongo/database.js';
import type { Logger } from '../logger.js';
import { createAuthorization } from './auth.js';
import { createErrorHandler } from './error-handler.js';
import { openApiDocument } from './openapi.js';
import { authRoutes } from './routes/auth.js';
import { errorLogRoutes } from './routes/error-logs.js';
import { projectRoutes } from './routes/projects.js';
import { userRoutes } from './routes/users.js';

export const API_VERSION = '1.0';

export interface Dependencies {
  config: Config;
  database: Database;
  errorProvider: ErrorProvider;
  logger: Logger;
}

export function createApp({ config, database, errorProvider, logger }: Dependencies): {
  app: Express;
  sync: ErrorSyncService;
} {
  const { repositories } = database;
  const sync = new ErrorSyncService(repositories, errorProvider, config.errorLogSync, logger);
  const authorization = createAuthorization(config.jwt);
  const app = express();

  app.disable('x-powered-by');
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = String(req.headers['x-correlation-id'] ?? randomUUID()).slice(0, 100);
        res.setHeader('x-correlation-id', id);
        return id;
      },
      // Headers carry tokens, so only the essentials are logged.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  if (config.corsOrigin) {
    app.use((req, res, next) => {
      res.set({
        'Access-Control-Allow-Origin': config.corsOrigin!,
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type,x-api-version,Accept-Language',
      });
      if (req.method === 'OPTIONS') res.status(204).end();
      else next();
    });
  }

  app.get('/health', async (_req, res) => {
    const healthy = await database.db.command({ ping: 1 }).then(
      () => true,
      () => false,
    );
    const status = healthy ? 'Healthy' : 'Unhealthy';
    res.status(healthy ? 200 : 503).json({ status, entries: { mongodb: { status } } });
  });

  app.use('/swagger', swaggerUi.serve, swaggerUi.setup(openApiDocument));

  app.use((req, res, next) => {
    const requested = req.headers['x-api-version'];
    res.set('api-supported-versions', API_VERSION);
    if (requested === undefined || requested === API_VERSION || requested === '1') next();
    else res.status(400).json({ title: 'Unsupported API version', status: 400 });
  });

  app.use(express.json({ limit: '100kb' }));
  app.use('/Auth', authRoutes(new AuthService(repositories, config.jwt)));
  app.use('/Users', userRoutes(new UserService(repositories, logger), authorization));
  app.use('/Projects', projectRoutes(new ProjectService(repositories), sync, authorization));
  app.use('/ErrorLogs', errorLogRoutes(new ErrorLogService(repositories), authorization));
  app.use(createErrorHandler(logger));

  return { app, sync };
}
