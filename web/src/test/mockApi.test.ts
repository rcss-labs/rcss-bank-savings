import { describe, expect, it } from 'vitest';
import { apiError, mockApi, takeUnmatched } from './mockApi';

describe('mockApi', () => {
  it('returns the configured body and status', async () => {
    mockApi({ 'GET /api/v1/things': { status: 201, body: { ok: true } } });
    const response = await fetch('/api/v1/things');
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('records method, path, query, body and headers', async () => {
    const api = mockApi({ 'POST /api/v1/things': { body: {} } });
    await fetch('/api/v1/things?a=1&b=two', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'k1' },
      body: JSON.stringify({ name: 'x' }),
    });
    expect(api.calls).toHaveLength(1);
    const call = api.calls[0];
    expect(call?.method).toBe('POST');
    expect(call?.path).toBe('/api/v1/things');
    expect(call?.query).toBe('a=1&b=two');
    expect(call?.body).toEqual({ name: 'x' });
    expect(call?.headers['idempotency-key']).toBe('k1');
  });

  it('fails loudly on an unmocked request', async () => {
    mockApi({});
    await expect(fetch('/api/v1/missing?x=1')).rejects.toThrow('GET /api/v1/missing');
    expect(takeUnmatched()).toEqual(['GET /api/v1/missing?x=1']);
    expect(takeUnmatched()).toEqual([]);
  });

  it("'network-error' rejects like a dropped connection", async () => {
    mockApi({ 'GET /api/v1/down': 'network-error' });
    await expect(fetch('/api/v1/down')).rejects.toThrow(TypeError);
  });

  it('a function reply sees the request', async () => {
    mockApi({
      'POST /api/v1/echo': (req) => ({ body: { got: req.body } }),
      'GET /api/v1/fail': apiError(409, 'conflict', { field: 'x' }),
    });
    const echoed = await fetch('/api/v1/echo', { method: 'POST', body: JSON.stringify({ n: 1 }) });
    expect(await echoed.json()).toEqual({ got: { n: 1 } });
    const failed = await fetch('/api/v1/fail');
    expect(failed.status).toBe(409);
    expect(await failed.json()).toEqual({ error: { code: 'conflict', message: 'conflict', field: 'x' } });
    expect(apiError(400, 'password_policy_failed', { rules: ['require_lower'] })).toEqual({
      status: 400,
      body: {
        error: {
          code: 'password_policy_failed',
          message: 'password_policy_failed',
          rules: ['require_lower'],
        },
      },
    });
  });
});
