import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../src/logger.js';
import { startErrorLogSyncWorker } from '../../src/worker.js';

const logger = createLogger('silent');
const config = { enabled: true, intervalMinutes: 5, initialLookbackMinutes: 5 };

describe('error log sync worker', () => {
  it('does nothing when disabled', async () => {
    const sync = vi.fn();
    await startErrorLogSyncWorker(sync, { ...config, enabled: false }, logger).stop();

    expect(sync).not.toHaveBeenCalled();
  });

  it('runs right away and stops on demand', async () => {
    const sync = vi.fn().mockResolvedValue(undefined);
    const worker = startErrorLogSyncWorker(sync, config, logger);
    await worker.stop();

    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('survives a failed execution and runs again after the interval', async () => {
    const sync = vi.fn().mockRejectedValue(new Error('boom'));
    let waits = 0;
    const secondRun = Promise.withResolvers<void>();
    const worker = startErrorLogSyncWorker(sync, config, logger, (ms, signal) => {
      expect(ms).toBeLessThanOrEqual(5 * 60_000);
      if (++waits === 1) return Promise.resolve();
      secondRun.resolve();
      return new Promise((_, reject) => signal.addEventListener('abort', reject));
    });

    await secondRun.promise;
    await worker.stop();

    expect(sync).toHaveBeenCalledTimes(2);
  });
});
