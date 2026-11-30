import type { RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Config } from '../config.js';
import type { RoleName } from '../domain/entities.js';

export interface CurrentUser {
  id: string;
  email: string;
  role: string;
}

export function currentUser(res: Response): CurrentUser {
  return res.locals['user'] as CurrentUser;
}

export function createAuthorization(config: Config['jwt']) {
  const authenticate: RequestHandler = (req, res, next) => {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];

    try {
      if (scheme?.toLowerCase() !== 'bearer' || !token) throw new Error('missing token');

      const payload = jwt.verify(token, config.secret, {
        algorithms: ['HS512'],
        issuer: config.issuer,
        audience: config.audience,
      }) as jwt.JwtPayload;
      res.locals['user'] = { id: payload['sid'], email: payload['email'], role: payload['role'] };
      next();
    } catch {
      res.status(401).set('WWW-Authenticate', 'Bearer').end();
    }
  };

  const authorize =
    (...roles: RoleName[]): RequestHandler =>
    (_req, res, next) => {
      if ((roles as string[]).includes(currentUser(res).role)) next();
      else res.status(403).end();
    };

  return { authenticate, authorize };
}

export type Authorization = ReturnType<typeof createAuthorization>;
