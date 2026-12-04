import { describe, expect, it } from 'vitest';
import { normalize } from './normalize';

describe('normalize', () => {
  it('removes bidi marks and turns non-breaking spaces into spaces', () => {
    expect(normalize('\u200E\u200F\u202A1\u202E\u2066\u2069')).toBe('1');
    expect(normalize('1\u00A0\u20AA')).toBe('1 \u20AA');
    expect(normalize('1\u202F\u20AA')).toBe('1 \u20AA');
  });
});
