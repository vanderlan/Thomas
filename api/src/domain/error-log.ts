import { ErrorLogStatus, type ErrorLog } from './entities.js';

export interface Sample {
  message: string | null;
  stackTrace: string | null;
  transactionName: string | null;
  newRelicErrorGroupId: string | null;
}

/** Registers new occurrences, updating the counters, the most recent sample and the status. */
export function registerOccurrences(
  errorLog: ErrorLog,
  occurrences: number,
  seenAt: Date,
  sample: Sample,
): void {
  if (!Number.isInteger(occurrences) || occurrences <= 0) {
    throw new RangeError('occurrences must be a positive integer');
  }

  errorLog.occurrences += occurrences;

  if (seenAt >= errorLog.lastSeenAt) {
    errorLog.lastSeenAt = seenAt;
    errorLog.message = sample.message;
    errorLog.stackTrace = sample.stackTrace;
    errorLog.transactionName = sample.transactionName;
    errorLog.newRelicErrorGroupId = sample.newRelicErrorGroupId ?? errorLog.newRelicErrorGroupId;
  }

  if (seenAt < errorLog.firstSeenAt) {
    errorLog.firstSeenAt = seenAt;
  }

  errorLog.status =
    errorLog.status === ErrorLogStatus.Resolved || errorLog.status === ErrorLogStatus.Reopened
      ? ErrorLogStatus.Reopened
      : ErrorLogStatus.Recurring;
}
