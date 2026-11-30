import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const env = { MONGODB_URI: 'mongodb://localhost:27017/thomas', JWT_SECRET: 'x'.repeat(64) };

describe('configuration', () => {
  it('has no default secrets or administrator', () => {
    const config = loadConfig(env);

    expect(config.admin).toBeNull();
    expect(config.newRelic.apiKey).toBe('');
    expect(() => loadConfig({ MONGODB_URI: env.MONGODB_URI })).toThrow('JWT_SECRET');
    expect(() => loadConfig({ ...env, JWT_SECRET: 'short' })).toThrow('64');
    expect(() => loadConfig({ JWT_SECRET: env.JWT_SECRET })).toThrow('MONGODB_URI');
  });

  it('rejects malformed values', () => {
    expect(() => loadConfig({ ...env, ERROR_LOG_SYNC_ENABLED: 'yes' })).toThrow();
    expect(() => loadConfig({ ...env, PORT: 'abc' })).toThrow();
  });
});
