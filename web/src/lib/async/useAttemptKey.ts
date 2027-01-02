import { useRef } from 'react';
import { newIdempotencyKey } from '../api/client';

/**
 * The idempotency key for one distinct save: it stays the same while the input is unchanged,
 * so a retry of the same save is recorded once by the server, and changes when the input does.
 */
export function useAttemptKey(input: unknown): string {
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const fingerprint = JSON.stringify(input);
  if (attempt.current?.fingerprint !== fingerprint) {
    attempt.current = { fingerprint, key: newIdempotencyKey() };
  }
  return attempt.current.key;
}
