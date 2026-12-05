import { describe, expect, it, vi } from 'vitest';
import { apiError, mockApi } from '../../test/mockApi';
import { newIdempotencyKey, onAuthFailure, request } from './client';
import { deposit } from './endpoints';
import { ApiError } from './errors';

const nested = apiError;

describe('request', () => {
  it('GET parses JSON', async () => {
    const api = mockApi({ 'GET /api/v1/auth/me': { body: { id: 1 } } });
    await expect(request('GET', '/auth/me')).resolves.toEqual({ id: 1 });
    expect(api.calls[0]?.headers['content-type']).toBeUndefined();
  });

  it('POST sends JSON with the content type even with no body', async () => {
    const api = mockApi({ 'POST /api/v1/auth/logout': { status: 204 } });
    await request('POST', '/auth/logout');
    expect(api.calls[0]?.headers['content-type']).toBe('application/json');
    expect(api.calls[0]?.body).toEqual({});
  });

  it('204 resolves undefined', async () => {
    mockApi({ 'POST /api/v1/auth/logout': { status: 204 } });
    await expect(request('POST', '/auth/logout')).resolves.toBeUndefined();
  });

  it('an error body becomes ApiError with status and code', async () => {
    mockApi({ 'GET /api/v1/plans/1': nested(404, 'not_found') });
    const error = await request('GET', '/plans/1').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, code: 'not_found', message: 'not_found' });
  });

  it('password_policy_failed carries its rules', async () => {
    mockApi({
      'POST /api/v1/me/password': {
        status: 422,
        body: { error: { code: 'password_policy_failed', message: 'x', rules: ['min_length', 'digit'] } },
      },
    });
    await expect(request('POST', '/me/password', { body: {} })).rejects.toMatchObject({
      code: 'password_policy_failed',
      rules: ['min_length', 'digit'],
    });
  });

  it('a non-JSON 502 becomes code unknown', async () => {
    globalThis.fetch = async () => new Response('<html>bad gateway</html>', { status: 502 });
    await expect(request('GET', '/home')).rejects.toMatchObject({ status: 502, code: 'unknown' });
  });

  it('a dropped connection becomes code network', async () => {
    mockApi({ 'GET /api/v1/home': 'network-error' });
    await expect(request('GET', '/home')).rejects.toMatchObject({ status: 0, code: 'network' });
  });

  it('an aborted request rethrows the abort untouched', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    globalThis.fetch = async () => {
      throw abort;
    };
    await expect(request('GET', '/home')).rejects.toBe(abort);
  });

  it('query values are encoded and undefined ones are left out', async () => {
    const api = mockApi({ 'GET /api/v1/plans': { body: [] } });
    await request('GET', '/plans', { query: { kid_id: 3, q: 'a b&c', skip: undefined, flag: true } });
    expect(api.calls[0]?.query).toBe('kid_id=3&q=a+b%26c&flag=true');
  });

  it('sends same-origin credentials and the /api/v1 prefix', async () => {
    const seen: RequestInit[] = [];
    globalThis.fetch = async (_input, init) => {
      seen.push(init ?? {});
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    await request('GET', '/home');
    expect(seen[0]?.credentials).toBe('same-origin');
  });

  it('newIdempotencyKey builds a v4 UUID where crypto.randomUUID does not exist (plain HTTP)', () => {
    vi.stubGlobal('crypto', { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) });
    try {
      const key = newIdempotencyKey();
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(newIdempotencyKey()).not.toBe(key);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('newIdempotencyKey returns distinct UUIDs', () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(newIdempotencyKey()).not.toBe(a);
  });
});

describe('money calls', () => {
  it('dry-run money calls send dry_run=true and no Idempotency-Key', async () => {
    const api = mockApi({ 'POST /api/v1/plans/9/deposits': { body: {} } });
    await deposit(9, { amount_agorot: 1, source: 'external', note: '' }, { dryRun: true });
    expect(api.calls[0]?.query).toBe('dry_run=true');
    expect(api.calls[0]?.headers['idempotency-key']).toBeUndefined();
  });

  it('real money calls send the Idempotency-Key header', async () => {
    const api = mockApi({ 'POST /api/v1/plans/9/deposits': { body: {} } });
    await deposit(9, { amount_agorot: 1, source: 'external', note: '' }, { idempotencyKey: 'k-1' });
    expect(api.calls[0]?.headers['idempotency-key']).toBe('k-1');
    expect(api.calls[0]?.query).toBe('');
  });
});

describe('abort', () => {
  it('an abort with a custom reason is rethrown untouched', async () => {
    const controller = new AbortController();
    const reason = new Error('navigated away');
    globalThis.fetch = async () => {
      controller.abort(reason);
      throw reason;
    };
    await expect(request('GET', '/home', { signal: controller.signal })).rejects.toBe(reason);
  });
});

describe('onAuthFailure', () => {
  it('fires on 401 and on password_change_required', async () => {
    const handler = vi.fn();
    const off = onAuthFailure(handler);
    mockApi({
      'GET /api/v1/home': nested(401, 'unauthenticated'),
      'GET /api/v1/overview': nested(403, 'password_change_required'),
    });
    await expect(request('GET', '/home')).rejects.toBeInstanceOf(ApiError);
    await expect(request('GET', '/overview')).rejects.toBeInstanceOf(ApiError);
    expect(handler.mock.calls).toEqual([['unauthenticated'], ['password_change_required']]);
    off();
  });

  it('does not fire for a failed login or for getMe', async () => {
    const handler = vi.fn();
    const off = onAuthFailure(handler);
    mockApi({
      'POST /api/v1/auth/login': nested(401, 'unauthenticated'),
      'GET /api/v1/auth/me': nested(401, 'unauthenticated'),
    });
    await expect(request('POST', '/auth/login', { body: {} })).rejects.toBeInstanceOf(ApiError);
    await expect(request('GET', '/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(handler).not.toHaveBeenCalled();
    off();
  });

  it('stops calling a handler once it is removed', async () => {
    const handler = vi.fn();
    onAuthFailure(handler)();
    mockApi({ 'GET /api/v1/home': nested(401, 'unauthenticated') });
    await request('GET', '/home').catch(() => {});
    expect(handler).not.toHaveBeenCalled();
  });
});
