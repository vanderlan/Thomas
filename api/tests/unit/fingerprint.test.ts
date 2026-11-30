import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeFingerprint, normalizeMessage } from '../../src/domain/fingerprint.js';

/** Reference values that keep entries stored by earlier versions matching new occurrences. */
const references = JSON.parse(
  readFileSync(new URL('./fingerprints.json', import.meta.url), 'utf8'),
) as { errorClass: string | null; message: string | null; fingerprint: string }[];

describe('fingerprint', () => {
  it.each(references)('is stable for "$message"', ({ errorClass, message, fingerprint }) => {
    expect(computeFingerprint(errorClass, message)).toBe(fingerprint);
  });

  it('ignores the volatile parts of a message', () => {
    expect(computeFingerprint('E', 'Order 123 not found')).toBe(
      computeFingerprint('E', '  order 456   NOT found '),
    );
    expect(normalizeMessage('id 3f2504e0-4f89-11d3-9a0c-0305e82c3301 at 0xFF')).toBe(
      'id {guid} at {hex}',
    );
  });

  it('tells error classes apart', () => {
    expect(computeFingerprint('A', 'same')).not.toBe(computeFingerprint('B', 'same'));
  });
});
