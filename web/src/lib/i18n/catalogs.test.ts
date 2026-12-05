import { describe, expect, it } from 'vitest';
import { common } from './common';
import { entries } from './entries';
import { API_ERROR_CODES, errorMessage, errors } from './errors';
import type { Catalog, Message } from './messages';
import { translate } from './messages';
import { terms } from './terms';

const catalogs: Record<string, Catalog<string>> = { common, errors, entries, terms };

function texts(message: Message): string[] {
  return typeof message === 'string' ? [message] : Object.values(message);
}
// Language names are shown in their own language in both catalogs, on purpose.
const ENDONYMS = new Set(['language_he', 'language_en']);
const hebrew = /[֐-׿]/;
const onlyPlaceholdersOrSymbols = (text: string) => !/[A-Za-z֐-׿]/.test(text.replace(/\{[a-zA-Z]+\}/g, ''));

describe('errors', () => {
  it('has a message for every API code in both languages', () => {
    for (const code of API_ERROR_CODES) {
      expect(errors.he, code).toHaveProperty(code);
      expect(errors.en, code).toHaveProperty(code);
    }
    expect(API_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'feature_disabled',
        'award_not_waiting',
        'already_awarded',
        'streak_amount_too_low',
        'request_not_pending',
        'request_exceeds_cap',
      ]),
    );
    expect(API_ERROR_CODES).toContain('network');
    expect(API_ERROR_CODES).toContain('unknown');
  });

  it('falls back to the generic message for the status class', () => {
    const t = (key: string) => translate(errors, 'en', key as never);
    expect(errorMessage(t, { code: 'cap_exceeded', status: 409 })).toBe(t('cap_exceeded'));
    expect(errorMessage(t, { code: 'brand_new_code', status: 404 })).toBe(t('status_4xx'));
    expect(errorMessage(t, { code: 'brand_new_code', status: 503 })).toBe(t('status_5xx'));
    expect(errorMessage(t, { code: 'brand_new_code', status: 0 })).toBe(t('unknown'));
  });
});

describe('catalog language coverage', () => {
  for (const [name, catalog] of Object.entries(catalogs)) {
    it(`${name}: no English value contains Hebrew letters and every Hebrew value contains one`, () => {
      expect(Object.keys(catalog.he).sort()).toEqual(Object.keys(catalog.en).sort());
      for (const [key, message] of Object.entries(catalog.en)) {
        if (name === 'common' && ENDONYMS.has(key)) continue;
        for (const text of texts(message)) expect(hebrew.test(text), `${name}.en.${key}`).toBe(false);
      }
      for (const [key, message] of Object.entries(catalog.he)) {
        if (name === 'common' && ENDONYMS.has(key)) continue;
        for (const text of texts(message)) {
          if (onlyPlaceholdersOrSymbols(text)) continue;
          expect(hebrew.test(text), `${name}.he.${key}`).toBe(true);
        }
      }
    });
  }
});
