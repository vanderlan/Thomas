import { Router } from 'express';
import type { AuthService } from '../../application/auth.js';
import { parseBody, schemas } from '../validation.js';

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/Login', async (req, res) => {
    const { email, password } = parseBody(schemas.login, req);
    res.json(await auth.login(email, password));
  });

  router.post('/RefreshToken', async (req, res) => {
    const { token, refreshToken } = parseBody(schemas.refresh, req);
    res.json(await auth.refresh(token, refreshToken));
  });

  return router;
}
