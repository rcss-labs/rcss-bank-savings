import { describe, expect, it } from 'vitest';
import { isolate } from './isolate';

describe('isolate', () => {
  it('wraps text in first-strong isolate and pop-directional-isolate characters', () => {
    expect(isolate('Summer')).toBe('\u2068Summer\u2069');
  });
});
