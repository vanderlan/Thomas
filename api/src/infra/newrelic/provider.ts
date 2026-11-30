import type { NewRelicConfig } from '../../config.js';
import type { ErrorProvider, NewRelicErrorEvent } from '../../domain/entities.js';
import { NewRelicApiError } from '../../domain/errors.js';
import type { Logger } from '../../logger.js';
import { Attribute, buildNerdGraphQuery, buildTransactionErrorsQuery } from './query.js';

export const API_KEY_HEADER = 'API-Key';

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join('\n');
  }
  return JSON.stringify(value);
}

function asTimestamp(value: unknown): Date {
  if (typeof value === 'number') return new Date(Math.trunc(value));
  if (typeof value === 'string') {
    // A date without an explicit offset is UTC.
    const hasOffset = /(z|[+-]\d{2}:?\d{2})$/i.test(value);
    const parsed = new Date(hasOffset || !value.includes('T') ? value : `${value}Z`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function parseResults(body: string): NewRelicErrorEvent[] {
  let root: unknown;
  try {
    root = JSON.parse(body);
  } catch (error) {
    throw new NewRelicApiError('The NewRelic API returned an invalid JSON response.', {
      cause: error,
    });
  }

  if (isObject(root) && Array.isArray(root['errors']) && root['errors'].length > 0) {
    const messages = root['errors'].map((error) =>
      isObject(error) && typeof error['message'] === 'string'
        ? error['message']
        : JSON.stringify(error),
    );
    throw new NewRelicApiError(`The NewRelic API returned errors: ${messages.join('; ')}`);
  }

  const results = ['data', 'actor', 'account', 'nrql', 'results'].reduce<unknown>(
    (current, segment) => (isObject(current) ? current[segment] : undefined),
    root,
  );

  if (!Array.isArray(results)) {
    throw new NewRelicApiError(
      'The NewRelic API returned an unexpected response: the NRQL results were not found.',
    );
  }

  return results.filter(isObject).map((result) => ({
    timestamp: asTimestamp(result[Attribute.timestamp]),
    errorClass: asText(result[Attribute.errorClass]),
    message: asText(result[Attribute.errorMessage]),
    transactionName: asText(result[Attribute.transactionName]),
    stackTrace: asText(result[Attribute.stackTrace]),
    errorGroupId: asText(result[Attribute.errorGroupId]),
  }));
}

function validateSettings(settings: NewRelicConfig): void {
  if (!settings.apiKey) {
    throw new NewRelicApiError('The NewRelic API key is not configured. Set NEWRELIC_API_KEY.');
  }
  if (settings.accountId <= 0) {
    throw new NewRelicApiError(
      'The NewRelic account id is not configured. Set NEWRELIC_ACCOUNT_ID.',
    );
  }
}

/** NerdGraph client that reads the TransactionError events of an application. */
export class NewRelicErrorProvider implements ErrorProvider {
  constructor(
    private readonly settings: NewRelicConfig,
    private readonly logger: Logger,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async getErrors(
    newRelicId: string,
    since: Date,
    until: Date,
    signal?: AbortSignal,
  ): Promise<NewRelicErrorEvent[]> {
    validateSettings(this.settings);

    const { maxResults, includeExpectedErrors, accountId, timeoutSeconds } = this.settings;
    const nrql = buildTransactionErrorsQuery(
      newRelicId,
      since,
      until,
      maxResults,
      includeExpectedErrors,
    );
    const timeout = AbortSignal.timeout(Math.max(timeoutSeconds, 1) * 1000);

    this.logger.debug({ nrql }, 'Querying NewRelic errors');

    let response: Response;
    let body: string;
    try {
      response = await this.fetchImpl(this.settings.graphQlEndpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          [API_KEY_HEADER]: this.settings.apiKey,
        },
        body: JSON.stringify({ query: buildNerdGraphQuery(accountId, nrql, timeoutSeconds) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      body = await response.text();
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new NewRelicApiError(
        `It was not possible to reach the NewRelic API: ${(error as Error).message}`,
        { cause: error },
      );
    }

    if (!response.ok) {
      throw new NewRelicApiError(
        `The NewRelic API returned the status code ${response.status}. Response: ${body}`,
      );
    }

    const events = parseResults(body);
    this.logger.info(
      { newRelicId, since, until, count: events.length },
      'NewRelic returned error occurrences',
    );

    return events;
  }
}
