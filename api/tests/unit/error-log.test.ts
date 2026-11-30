import { describe, expect, it } from 'vitest';
import { ErrorLogStatus, type ErrorLog } from '../../src/domain/entities.js';
import { registerOccurrences } from '../../src/domain/error-log.js';

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
const sample = (message: string, newRelicErrorGroupId: string | null = null) => ({
  message,
  stackTrace: null,
  transactionName: null,
  newRelicErrorGroupId,
});

function entry(status: ErrorLog['status'] = ErrorLogStatus.New): ErrorLog {
  return {
    publicId: 'id',
    createdAt: at(0),
    lastUpdated: at(0),
    projectId: 'p',
    fingerprint: 'f',
    errorClass: 'E',
    message: 'old',
    stackTrace: null,
    transactionName: null,
    newRelicErrorGroupId: 'group',
    status,
    occurrences: 1,
    firstSeenAt: at(10),
    lastSeenAt: at(10),
    resolvedAt: null,
  };
}

describe('registerOccurrences', () => {
  it('sums the occurrences and keeps the most recent sample', () => {
    const errorLog = entry();
    registerOccurrences(errorLog, 2, at(20), sample('new'));

    expect(errorLog).toMatchObject({
      occurrences: 3,
      message: 'new',
      lastSeenAt: at(20),
      newRelicErrorGroupId: 'group',
      status: ErrorLogStatus.Recurring,
    });
  });

  it('only moves the first seen date for an older occurrence', () => {
    const errorLog = entry();
    registerOccurrences(errorLog, 1, at(5), sample('older'));

    expect(errorLog).toMatchObject({ message: 'old', firstSeenAt: at(5), lastSeenAt: at(10) });
  });

  it.each([ErrorLogStatus.Resolved, ErrorLogStatus.Reopened])('reopens status %s', (status) => {
    const errorLog = entry(status);
    registerOccurrences(errorLog, 1, at(20), sample('again'));

    expect(errorLog.status).toBe(ErrorLogStatus.Reopened);
  });

  it('rejects a non positive amount', () => {
    expect(() => registerOccurrences(entry(), 0, at(1), sample('x'))).toThrow(RangeError);
  });
});
