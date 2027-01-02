import { afterEach } from 'vitest';

export type MockReply = { status?: number; body?: unknown; delayMs?: number } | 'network-error';

export interface MockRequest {
  method: string;
  path: string;
  query: string;
  body: unknown;
  headers: Record<string, string>;
}

export interface MockApi {
  calls: MockRequest[];
  set(key: string, reply: Route): void;
}

// A function may return a promise, so that a test releases the reply itself.
type Route = MockReply | ((req: MockRequest) => MockReply | Promise<MockReply>);

const originalFetch = globalThis.fetch;
const unmatchedKeys: string[] = [];

/** Returns and clears the keys of requests that had no configured reply. setup.ts fails the test if any remain. */
export function takeUnmatched(): string[] {
  return unmatchedKeys.splice(0);
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

export function apiError(status: number, code: string, extra: object = {}): MockReply {
  return { status, body: { error: { code, message: code, ...extra } } };
}

function parseBody(raw: unknown): unknown {
  if (typeof raw !== 'string' || raw === '') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function collectHeaders(
  init: RequestInit | undefined,
  input: Request | URL | string,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const merged = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, name) => {
    merged.set(name, value);
  });
  merged.forEach((value, name) => {
    headers[name.toLowerCase()] = value;
  });
  return headers;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Replaces `globalThis.fetch`; restored after each test. Keys are "METHOD /api/v1/path[?query]". */
export function mockApi(routes: Record<string, Route>): MockApi {
  const table = new Map<string, Route>(Object.entries(routes));
  const calls: MockRequest[] = [];

  globalThis.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
      globalThis.location?.origin ?? 'http://localhost',
    );
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const query = url.search.replace(/^\?/, '');
    const request: MockRequest = {
      method,
      path: url.pathname,
      query,
      body: parseBody(init?.body),
      headers: collectHeaders(init, input),
    };
    calls.push(request);

    const withQuery = `${method} ${url.pathname}?${query}`;
    const route = (query ? table.get(withQuery) : undefined) ?? table.get(`${method} ${url.pathname}`);
    if (route === undefined) {
      const wanted = `${method} ${url.pathname}${query ? `?${query}` : ''}`;
      unmatchedKeys.push(wanted);
      throw new Error(`mockApi: no reply configured for "${wanted}"`);
    }
    const reply = typeof route === 'function' ? await route(request) : route;
    if (reply === 'network-error') throw new TypeError('Failed to fetch');
    if (reply.delayMs) await sleep(reply.delayMs);
    const status = reply.status ?? 200;
    const noBody = status === 204 || reply.body === undefined;
    return new Response(noBody ? null : JSON.stringify(reply.body), {
      status,
      headers: noBody ? {} : { 'Content-Type': 'application/json' },
    });
  };

  return {
    calls,
    set(key, reply) {
      table.set(key, reply);
    },
  };
}
