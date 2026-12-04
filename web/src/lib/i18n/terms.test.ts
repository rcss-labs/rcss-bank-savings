import { describe, expect, it } from 'vitest';
import { errors, policyRuleMessage } from './errors';
import { translate } from './messages';
import { terms } from './terms';

describe('terms sentences', () => {
  it('fills the rate, months and date placeholders', () => {
    expect(translate(terms, 'en', 'sentence_bonus', { rate: '6%', count: 3, base: '4%' })).toBe(
      '6% a year for the first 3 months, then 4% a year',
    );
    expect(translate(terms, 'en', 'sentence_bonus', { rate: '6%', count: 1, base: '4%' })).toBe(
      '6% a year for the first month, then 4% a year',
    );
    expect(translate(terms, 'he', 'sentence_bonus', { rate: '6%', count: 2, base: '4%' })).toContain(
      'החודשיים',
    );
    expect(translate(terms, 'en', 'sentence_locked_until', { date: '04/12/2026' })).toBe(
      'Locked until 04/12/2026',
    );
    expect(translate(terms, 'en', 'sentence_penalty', { count: 2 })).toBe(
      'Leaving early costs the last 2 months of interest',
    );
    expect(translate(terms, 'en', 'sentence_penalty', { count: 1 })).toBe(
      'Leaving early costs the last month of interest',
    );
    expect(translate(terms, 'en', 'sentence_tax', { rate: '15%' })).toBe('Tax of 15% on profit');
    expect(translate(terms, 'en', 'sentence_no_tax')).toBe('No tax');
  });
});

describe('policyRuleMessage', () => {
  const policy = { min_length: 8 };
  const english = (
    key: Parameters<typeof translate<keyof typeof errors.en>>[2],
    params?: Record<string, string | number>,
  ) => translate(errors, 'en', key, params);
  const hebrew = (
    key: Parameters<typeof translate<keyof typeof errors.en>>[2],
    params?: Record<string, string | number>,
  ) => translate(errors, 'he', key, params);

  it('says plainly that lowercase means a-z and Hebrew letters do not count', () => {
    expect(policyRuleMessage(english, 'lower', policy)).toMatch(/lowercase English letter \(a–z\).*Hebrew/);
    expect(policyRuleMessage(hebrew, 'lower', policy)).toContain('a–z');
    expect(policyRuleMessage(hebrew, 'lower', policy)).toContain('בעברית');
  });

  it('fills in the minimum length', () => {
    expect(policyRuleMessage(english, 'min_length', policy)).toBe('At least 8 characters');
  });
});
