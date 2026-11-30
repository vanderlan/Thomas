export const Attribute = {
  timestamp: 'timestamp',
  errorClass: 'error.class',
  errorMessage: 'error.message',
  transactionName: 'transactionName',
  stackTrace: 'stack_trace',
  errorGroupId: 'error.group.guid',
} as const;

const MAX_APPLICATION_ID = 9223372036854775807n;

function escapeNrql(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

export function buildTransactionErrorsQuery(
  newRelicId: string,
  since: Date,
  until: Date,
  maxResults: number,
  includeExpectedErrors = false,
): string {
  const id = newRelicId.trim();

  if (!id) {
    throw new TypeError('newRelicId is required');
  }
  if (!Number.isInteger(maxResults) || maxResults <= 0) {
    throw new RangeError('maxResults must be a positive integer');
  }

  const applicationFilter =
    /^\d+$/.test(id) && BigInt(id) <= MAX_APPLICATION_ID
      ? `appId = ${BigInt(id)}`
      : `entityGuid = '${escapeNrql(id)}'`;
  const expectedFilter = includeExpectedErrors
    ? ''
    : ' AND (error.expected IS NULL OR error.expected = false)';

  return (
    `SELECT ${Object.values(Attribute).join(', ')} ` +
    `FROM TransactionError WHERE ${applicationFilter}${expectedFilter} ` +
    `SINCE ${since.getTime()} UNTIL ${until.getTime()} LIMIT ${maxResults}`
  );
}

export function buildNerdGraphQuery(accountId: number, nrql: string, timeoutSeconds = 30): string {
  return `{ actor { account(id: ${accountId}) { nrql(query: ${JSON.stringify(nrql)}, timeout: ${timeoutSeconds}) { results } } } }`;
}
