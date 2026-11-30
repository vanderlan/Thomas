import { Router } from 'express';
import type { UserService } from '../../application/users.js';
import { Role } from '../../domain/entities.js';
import { resolveLocale } from '../../i18n/messages.js';
import { currentUser, type Authorization } from '../auth.js';
import {
  parseBody,
  parseFilter,
  schemas,
  validatePasswordChange,
  validateUser,
} from '../validation.js';

export function userRoutes(users: UserService, { authenticate, authorize }: Authorization): Router {
  const router = Router();
  const admin = authorize(Role.Admin);
  router.use(authenticate);

  router.get('/', admin, async (req, res) => {
    res.json(await users.list(parseFilter(req)));
  });

  router.get('/:id', admin, async (req, res) => {
    res.json(await users.get(String(req.params['id'])));
  });

  router.post('/', admin, async (req, res) => {
    const locale = resolveLocale(req.headers['accept-language']);
    const input = validateUser(parseBody(schemas.user, req), true, locale);
    res.status(201).json(await users.create(input, currentUser(res).id));
  });

  router.put('/:id', admin, async (req, res) => {
    const locale = resolveLocale(req.headers['accept-language']);
    const { name, email, profile } = validateUser(parseBody(schemas.user, req), false, locale);
    await users.update(String(req.params['id']), { name, email, profile });
    res.status(202).end();
  });

  router.delete('/:id', admin, async (req, res) => {
    await users.delete(String(req.params['id']));
    res.status(204).end();
  });

  // Every signed in user can change their own password.
  router.patch('/Me/Password', async (req, res) => {
    const locale = resolveLocale(req.headers['accept-language']);
    const { currentPassword, newPassword } = validatePasswordChange(
      parseBody(schemas.password, req),
      locale,
    );
    await users.changePassword(currentUser(res).id, currentPassword, newPassword);
    res.status(202).end();
  });

  return router;
}
