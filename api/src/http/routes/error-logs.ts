import { Router } from 'express';
import type { ErrorLogService } from '../../application/error-logs.js';
import { Role } from '../../domain/entities.js';
import type { Authorization } from '../auth.js';
import { parseFilter } from '../validation.js';

export function errorLogRoutes(
  errorLogs: ErrorLogService,
  { authenticate, authorize }: Authorization,
): Router {
  const router = Router();
  router.use(authenticate, authorize(Role.Admin, Role.Operator));

  router.get('/', async (req, res) => {
    res.json(await errorLogs.list(parseFilter(req)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await errorLogs.get(String(req.params['id'])));
  });

  router.patch('/:id/Resolve', authorize(Role.Admin), async (req, res) => {
    await errorLogs.resolve(String(req.params['id']));
    res.status(202).end();
  });

  return router;
}
