import { ApiError, type ApiErrorCode } from './errors';
import type { PolicyRule } from './types';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type QueryValue = string | number | boolean | undefined;

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, QueryValue>;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export type AuthFailureReason = 'unauthenticated' | 'password_change_required';

const authFailureHandlers = new Set<(reason: AuthFailureReason) => void>();

/** Registers a handler for a session that ended or must change its password; returns the remover. */
export function onAuthFailure(handler: (reason: AuthFailureReason) => void): () => void {
  authFailureHandlers.add(handler);
  return () => {
    authFailureHandlers.delete(handler);
  };
}

/** A v4 UUID. crypto.randomUUID exists only in secure contexts, and the app may be served over plain HTTP. */
export function newIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function buildUrl(path: string, query: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(name, String(value));
  }
  const queryString = params.toString();
  return `/api/v1${path}${queryString ? `?${queryString}` : ''}`;
}

function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError');
}

async function errorFromResponse(response: Response, signal: AbortSignal | undefined): Promise<ApiError> {
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    return new ApiError(response.status, 'unknown', `Unexpected response (${response.status})`);
  }
  const inner = (parsed as { error?: { code?: unknown; message?: unknown; rules?: unknown } } | null)?.error;
  if (!inner || typeof inner.code !== 'string') {
    return new ApiError(response.status, 'unknown', `Unexpected response (${response.status})`);
  }
  const message = typeof inner.message === 'string' ? inner.message : inner.code;
  const rules = Array.isArray(inner.rules)
    ? (inner.rules.filter((rule) => typeof rule === 'string') as PolicyRule[])
    : undefined;
  return new ApiError(response.status, inner.code as ApiErrorCode, message, rules);
}

function reportAuthFailure(method: Method, path: string, error: ApiError) {
  const isSignInProbe =
    (method === 'POST' && path === '/auth/login') || (method === 'GET' && path === '/auth/me');
  if (isSignInProbe) return;
  if (error.code === 'unauthenticated' || error.code === 'password_change_required') {
    for (const handler of authFailureHandlers) handler(error.code);
  }
}

export async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const init: RequestInit = { method, credentials: 'same-origin', headers };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body ?? {});
  }
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options.signal) init.signal = options.signal;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), init);
  } catch (error) {
    if (isAbort(error, options.signal)) throw error;
    throw new ApiError(0, 'network', 'The server could not be reached');
  }

  if (!response.ok) {
    const error = await errorFromResponse(response, options.signal);
    reportAuthFailure(method, path, error);
    throw error;
  }
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (isAbort(error, options.signal)) throw error;
    throw new ApiError(response.status, 'unknown', 'The response was not valid JSON');
  }
}
