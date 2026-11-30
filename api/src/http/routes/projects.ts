import { Router } from 'express';
import type { ErrorSyncService } from '../../application/error-sync.js';
import type { ProjectService } from '../../application/projects.js';
import { Role } from '../../domain/entities.js';
import { resolveLocale } from '../../i18n/messages.js';
import type { Authorization } from '../auth.js';
import { parseBody, parseFilter, schemas, validateProject } from '../validation.js';

export function projectRoutes(
  projects: ProjectService,
  sync: ErrorSyncService,
  { authenticate, authorize }: Authorization,
): Router {
  const router = Router();
  router.use(authenticate, authorize(Role.Admin));

  router.get('/', async (req, res) => {
    res.json(await projects.list(parseFilter(req)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await projects.get(String(req.params['id'])));
  });

  router.post('/', async (req, res) => {
    const locale = resolveLocale(req.headers['accept-language']);
    const { input, gitHubKeys } = validateProject(parseBody(schemas.project, req), true, locale);
    res.status(201).json(await projects.create(input, gitHubKeys!));
  });

  router.put('/:id', async (req, res) => {
    const locale = resolveLocale(req.headers['accept-language']);
    const { input, gitHubKeys } = validateProject(parseBody(schemas.project, req), false, locale);
    await projects.update(String(req.params['id']), input, gitHubKeys);
    res.status(202).end();
  });

  router.delete('/:id', async (req, res) => {
    await projects.delete(String(req.params['id']));
    res.status(204).end();
  });

  router.post('/:id/Errors/Sync', async (req, res) => {
    res.json(await sync.syncProject(String(req.params['id'])));
  });

  return router;
}
