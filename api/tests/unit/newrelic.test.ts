import { describe, expect, it, vi } from 'vitest';
import type { NewRelicConfig } from '../../src/config.js';
import { NewRelicApiError } from '../../src/domain/errors.js';
import { NewRelicErrorProvider, parseResults } from '../../src/infra/newrelic/provider.js';
import {
  buildNerdGraphQuery,
  buildTransactionErrorsQuery,
} from '../../src/infra/newrelic/query.js';
import { createLogger } from '../../src/logger.js';

const since = new Date(1000);
const until = new Date(2000);
const settings: NewRelicConfig = {
  apiKey: 'test-key',
  accountId: 1,
  graphQlEndpoint: 'https://newrelic.test/graphql',
  timeoutSeconds: 5,
  maxResults: 10,
  includeExpectedErrors: false,
};
const body = (results: unknown[]) =>
  JSON.stringify({ data: { actor: { account: { nrql: { results } } } } });
const provider = (fetchImpl: typeof fetch, overrides: Partial<NewRelicConfig> = {}) =>
  new NewRelicErrorProvider({ ...settings, ...overrides }, createLogger('silent'), fetchImpl);

describe('NRQL query', () => {
  it('filters numeric ids by appId and GUIDs by entityGuid', () => {
    expect(buildTransactionErrorsQuery(' 123 ', since, until, 10)).toContain('appId = 123 ');
    expect(buildTransactionErrorsQuery("a'b\\", since, until, 10)).toContain(
      "entityGuid = 'a\\'b\\\\'",
    );
  });

  it('sets the window, the limit and the expected errors filter', () => {
    const nrql = buildTransactionErrorsQuery('1', since, until, 10);
    expect(nrql).toContain('error.expected = false');
    expect(nrql).toMatch(/SINCE 1000 UNTIL 2000 LIMIT 10$/);
    expect(buildTransactionErrorsQuery('1', since, until, 10, true)).not.toContain('expected');
  });

  it('embeds the NRQL as an escaped GraphQL string', () => {
    expect(buildNerdGraphQuery(7, 'a "b"', 3)).toContain('nrql(query: "a \\"b\\"", timeout: 3)');
  });
});

describe('NewRelic provider', () => {
  it('sends the API key and maps the results', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          body([
            { timestamp: 1500, 'error.class': 'E', 'error.message': 5, stack_trace: ['a', 'b'] },
          ]),
        ),
      );

    const [event] = await provider(fetchImpl).getErrors('1', since, until);

    expect(event).toEqual({
      timestamp: new Date(1500),
      errorClass: 'E',
      message: '5',
      stackTrace: 'a\nb',
      transactionName: null,
      errorGroupId: null,
    });
    expect(fetchImpl.mock.calls[0]![1]!.headers).toMatchObject({ 'API-Key': 'test-key' });
  });

  it.each([
    ['not json'],
    [JSON.stringify({ errors: [{ message: 'denied' }] })],
    [JSON.stringify({ data: {} })],
  ])('rejects the payload %s', (payload) => {
    expect(() => parseResults(payload)).toThrow(NewRelicApiError);
  });

  it('translates HTTP and network failures', async () => {
    const denied = vi.fn<typeof fetch>().mockResolvedValue(new Response('no', { status: 403 }));
    const offline = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));

    await expect(provider(denied).getErrors('1', since, until)).rejects.toThrow('status code 403');
    await expect(provider(offline).getErrors('1', since, until)).rejects.toThrow(NewRelicApiError);
  });

  it('requires the credentials before calling NewRelic', async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    await expect(provider(fetchImpl, { apiKey: '' }).getErrors('1', since, until)).rejects.toThrow(
      'NEWRELIC_API_KEY',
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
