import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Config } from '../config.js';
import { roleOf, type User } from '../domain/entities.js';
import { BusinessError, UnauthorizedUserError } from '../domain/errors.js';
import { sha512 } from '../domain/hash.js';
import { isDuplicateKey, type Repositories } from '../infra/mongo/database.js';

export interface AuthTokens {
  token: string;
  refreshToken: string;
  expiration: Date;
}

const newRefreshToken = (): string => randomBytes(64).toString('hex');

const invalidRefreshToken = () =>
  new UnauthorizedUserError('User.InvalidRefreshToken', 'Authentication.Error');

/** Claim names accepted when reading the e-mail of a (possibly expired) access token. */
const EMAIL_CLAIMS = [
  'email',
  'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress',
];

export class AuthService {
  constructor(
    private readonly repositories: Repositories,
    private readonly jwtConfig: Config['jwt'],
  ) {}

  async login(email: string | null | undefined, password: string | null | undefined) {
    const user =
      email && password
        ? await this.repositories.users.findOne({ Email: email, Password: sha512(password) })
        : null;

    if (!user) {
      throw new UnauthorizedUserError('User.InvalidCredentials', 'Authentication.Error');
    }

    return this.issue(user, await this.currentRefreshToken(user.email));
  }

  /** Rotates the refresh token: it can only be used once. */
  async refresh(token: string | null | undefined, refreshToken: string | null | undefined) {
    const payload = token ? jwt.decode(token, { json: true }) : null;
    const email = EMAIL_CLAIMS.map((claim) => payload?.[claim]).find(
      (value): value is string => typeof value === 'string',
    );

    if (!refreshToken || !email) {
      throw invalidRefreshToken();
    }

    const { users, refreshTokens } = this.repositories;
    const current = await refreshTokens.findOne({ Refreshtoken: refreshToken, Email: email });
    const user = current ? await users.findOne({ Email: current.email }) : null;

    // The delete is the atomic "claim": only one concurrent request can consume the token.
    if (!current || !user || !(await refreshTokens.delete(current.publicId))) {
      throw invalidRefreshToken();
    }

    try {
      const rotated = await refreshTokens.add({ email, refreshtoken: newRefreshToken() });
      return this.issue(user, rotated.refreshtoken);
    } catch (error) {
      const failure = new BusinessError('User.RefreshTokenRotationFailed', 'Authentication.Error');
      throw Object.assign(failure, { status: 500, cause: error });
    }
  }

  /** There is a single refresh token per user, shared by their sessions. */
  private async currentRefreshToken(email: string): Promise<string> {
    const { refreshTokens } = this.repositories;
    const existing = await refreshTokens.findOne({ Email: email });

    if (existing) {
      return existing.refreshtoken;
    }

    try {
      return (await refreshTokens.add({ email, refreshtoken: newRefreshToken() })).refreshtoken;
    } catch (error) {
      const concurrent = isDuplicateKey(error) && (await refreshTokens.findOne({ Email: email }));
      if (concurrent) return concurrent.refreshtoken;
      throw error;
    }
  }

  private issue(user: User, refreshToken: string): AuthTokens {
    const { secret, issuer, audience, expirationMinutes } = this.jwtConfig;
    const exp = Math.floor(Date.now() / 1000) + expirationMinutes * 60;
    const token = jwt.sign(
      {
        email: user.email,
        given_name: user.name,
        sid: user.publicId,
        role: roleOf(user.profile),
        exp,
      },
      secret,
      { algorithm: 'HS512', issuer, audience, noTimestamp: true },
    );

    return { token, refreshToken, expiration: new Date(exp * 1000) };
  }
}
