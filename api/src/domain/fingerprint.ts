import { sha512 } from './hash.js';

export const UNKNOWN_ERROR_CLASS = 'UnknownError';

const GUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;
const HEXADECIMAL = /\b0x[0-9a-fA-F]+\b/g;
const NUMBER = /\p{Nd}+/gu;
const WHITESPACE = /\s+/g;

/** Removes the volatile parts of a message (GUIDs, hexadecimals, numbers, casing and spacing). */
export function normalizeMessage(message: string | null | undefined): string {
  if (!message?.trim()) {
    return '';
  }

  return message
    .replace(GUID, '{guid}')
    .replace(HEXADECIMAL, '{hex}')
    .replace(NUMBER, '#')
    .replace(WHITESPACE, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Identifies an error on the knowledge base. Changing this algorithm orphans every entry
 * already stored, because the fingerprint is how new occurrences find them.
 */
export function computeFingerprint(
  errorClass: string | null | undefined,
  message: string | null | undefined,
): string {
  const normalizedClass = errorClass?.trim() || UNKNOWN_ERROR_CLASS;

  return sha512(`${normalizedClass}|${normalizeMessage(message)}`);
}
