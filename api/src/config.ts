export interface Config {
  port: number;
  corsOrigin: string | null;
  mongo: { uri: string; database: string | null };
  jwt: { secret: string; issuer: string; audience: string; expirationMinutes: number };
  /** The administrator created on startup. Nothing is seeded when it is not informed. */
  admin: { email: string; password: string; name: string } | null;
  newRelic: NewRelicConfig;
  errorLogSync: ErrorLogSyncConfig;
}

export interface NewRelicConfig {
  apiKey: string;
  accountId: number;
  graphQlEndpoint: string;
  timeoutSeconds: number;
  maxResults: number;
  includeExpectedErrors: boolean;
}

export interface ErrorLogSyncConfig {
  enabled: boolean;
  intervalMinutes: number;
  initialLookbackMinutes: number;
}

type Env = Record<string, string | undefined>;

function text(env: Env, name: string, fallback = ''): string {
  return env[name]?.trim() || fallback;
}

function required(env: Env, name: string): string {
  const value = text(env, name);
  if (!value) {
    throw new Error(`The environment variable ${name} is required.`);
  }
  return value;
}

function integer(env: Env, name: string, fallback: number): number {
  const raw = text(env, name);
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`The environment variable ${name} must be an integer.`);
  }
  return value;
}

function boolean(env: Env, name: string, fallback: boolean): boolean {
  const raw = text(env, name).toLowerCase();
  if (!raw) {
    return fallback;
  }
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`The environment variable ${name} must be "true" or "false".`);
  }
  return raw === 'true';
}

export function loadConfig(env: Env = process.env): Config {
  const secret = required(env, 'JWT_SECRET');
  if (secret.length < 64) {
    throw new Error('JWT_SECRET must have at least 64 characters (required by HS512).');
  }

  const adminEmail = text(env, 'ADMIN_EMAIL');
  const adminPassword = env['ADMIN_PASSWORD'] ?? '';

  return {
    port: integer(env, 'PORT', 5100),
    corsOrigin: text(env, 'CORS_ORIGIN') || null,
    mongo: { uri: required(env, 'MONGODB_URI'), database: text(env, 'MONGODB_DATABASE') || null },
    jwt: {
      secret,
      issuer: text(env, 'JWT_ISSUER', 'Thomas API'),
      audience: text(env, 'JWT_AUDIENCE', 'thomas-web'),
      expirationMinutes: integer(env, 'JWT_EXPIRATION_MINUTES', 15),
    },
    admin:
      adminEmail && adminPassword
        ? { email: adminEmail, password: adminPassword, name: text(env, 'ADMIN_NAME', 'Admin') }
        : null,
    newRelic: {
      apiKey: text(env, 'NEWRELIC_API_KEY'),
      accountId: integer(env, 'NEWRELIC_ACCOUNT_ID', 0),
      graphQlEndpoint: text(env, 'NEWRELIC_GRAPHQL_ENDPOINT', 'https://api.newrelic.com/graphql'),
      timeoutSeconds: integer(env, 'NEWRELIC_TIMEOUT_SECONDS', 30),
      maxResults: integer(env, 'NEWRELIC_MAX_RESULTS', 2000),
      includeExpectedErrors: boolean(env, 'NEWRELIC_INCLUDE_EXPECTED_ERRORS', false),
    },
    errorLogSync: {
      enabled: boolean(env, 'ERROR_LOG_SYNC_ENABLED', true),
      intervalMinutes: integer(env, 'ERROR_LOG_SYNC_INTERVAL_MINUTES', 5),
      initialLookbackMinutes: integer(env, 'ERROR_LOG_SYNC_INITIAL_LOOKBACK_MINUTES', 5),
    },
  };
}
