import { setTimeout as sleep } from 'node:timers/promises';
import type { ErrorLogSyncConfig } from './config.js';
import type { Logger } from './logger.js';

/**
 * Runs the synchronization at a fixed interval. Executions never overlap and a failed one does
 * not stop the job. Meant to run on a single instance of the API.
 */
export function startErrorLogSyncWorker(
  sync: (signal: AbortSignal) => Promise<unknown>,
  config: ErrorLogSyncConfig,
  logger: Logger,
  wait = (ms: number, signal: AbortSignal): Promise<unknown> => sleep(ms, undefined, { signal }),
): { stop(): Promise<void> } {
  const controller = new AbortController();
  const { signal } = controller;
  const intervalMs = Math.max(config.intervalMinutes, 1) * 60_000;

  async function run(): Promise<void> {
    while (!signal.aborted) {
      const startedAt = Date.now();

      try {
        await sync(signal);
      } catch (error) {
        if (!signal.aborted) logger.error({ err: error }, 'Error on the error log sync job');
      }

      const remaining = Math.max(intervalMs - (Date.now() - startedAt), 0);
      await wait(remaining, signal).catch(() => undefined);
    }
  }

  if (!config.enabled) {
    logger.warn('The error log sync job is disabled (ERROR_LOG_SYNC_ENABLED)');
  }

  const done = config.enabled ? run() : Promise.resolve();

  return {
    stop: () => {
      controller.abort();
      return done;
    },
  };
}
