import { describe, expect, it } from 'vitest';
import { defineMessages, translate } from './messages';

const catalog = defineMessages({
  he: {
    hello: 'שלום {name}',
    items: { one: 'פריט {count}', two: 'שני פריטים', other: '{count} פריטים' },
    needs: 'צריך {thing}',
  },
  en: {
    hello: 'Hello {name}',
    items: { one: '{count} item', other: '{count} items' },
    needs: 'Needs {thing}',
  },
});

describe('translate', () => {
  it('replaces placeholders', () => {
    expect(translate(catalog, 'en', 'hello', { name: 'Dana' })).toBe('Hello Dana');
    expect(translate(catalog, 'he', 'hello', { name: 'דנה' })).toBe('שלום דנה');
  });

  it('picks the plural form for the language', () => {
    expect(translate(catalog, 'he', 'items', { count: 1 })).toBe('פריט 1');
    expect(translate(catalog, 'he', 'items', { count: 2 })).toBe('שני פריטים');
    expect(translate(catalog, 'he', 'items', { count: 5 })).toBe('5 פריטים');
    expect(translate(catalog, 'en', 'items', { count: 1 })).toBe('1 item');
    expect(translate(catalog, 'en', 'items', { count: 2 })).toBe('2 items');
  });

  it('throws on a missing parameter', () => {
    expect(() => translate(catalog, 'en', 'needs')).toThrow(/thing/);
    expect(() => translate(catalog, 'en', 'hello', { other: 'x' })).toThrow(/name/);
  });
});
