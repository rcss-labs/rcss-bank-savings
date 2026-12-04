import { describe, expect, it } from 'vitest';
import type { Terms } from '@/lib/api';
import { draftToTerms, EMPTY_TERMS_DRAFT, type TermsDraft, termsToDraft } from './termsForm';

const terms: Terms = {
  accepts_pocket_money: true,
  accepts_external: false,
  accepts_rollover: true,
  bonus_rate_bp: 7959,
  bonus_months: 12,
  base_rate_bp: 400,
  term_months: 24,
  monthly_cap_agorot: 20000,
  total_cap_agorot: 150005,
  withdrawal_rule: 'penalty',
  penalty_months: 2,
  tax_rate_bp: 1050,
  is_goal: true,
};

/** A valid draft with the given text fields replaced. */
const draftWith = (changes: Partial<TermsDraft>): TermsDraft => ({ ...termsToDraft(terms), ...changes });

const errorsOf = (draft: TermsDraft) => {
  const result = draftToTerms(draft);
  if (!('errors' in result)) throw new Error(`expected errors, got terms ${JSON.stringify(result.terms)}`);
  return result.errors;
};
const termsOf = (draft: TermsDraft): Terms => {
  const result = draftToTerms(draft);
  if (!('terms' in result)) throw new Error(`expected terms, got errors ${JSON.stringify(result.errors)}`);
  return result.terms;
};

describe('terms form', () => {
  it('round-trips terms through a draft', () => {
    expect(termsToDraft(terms)).toEqual({
      accepts_pocket_money: true,
      accepts_external: false,
      accepts_rollover: true,
      bonus_rate_bp: '79.59',
      bonus_months: '12',
      base_rate_bp: '4',
      term_months: '24',
      monthly_cap_agorot: '200.00',
      monthly_cap_none: false,
      total_cap_agorot: '1500.05',
      total_cap_none: false,
      withdrawal_rule: 'penalty',
      penalty_months: '2',
      tax_rate_bp: '10.5',
      is_goal: true,
    });
    expect(termsOf(termsToDraft(terms))).toEqual(terms);

    const open: Terms = {
      ...terms,
      monthly_cap_agorot: null,
      total_cap_agorot: null,
      withdrawal_rule: 'free',
      penalty_months: 0,
      bonus_rate_bp: 0,
      tax_rate_bp: 0,
    };
    expect(termsOf(termsToDraft(open))).toEqual(open);
  });

  it('accepts every limit exactly', () => {
    const edge = termsOf(
      draftWith({
        bonus_rate_bp: '1000',
        base_rate_bp: '0',
        tax_rate_bp: '100',
        term_months: '240',
        bonus_months: '240',
        monthly_cap_agorot: '100000000',
        total_cap_agorot: '100000000',
        penalty_months: '240',
      }),
    );
    expect(edge).toMatchObject({
      bonus_rate_bp: 100000,
      base_rate_bp: 0,
      tax_rate_bp: 10000,
      term_months: 240,
      bonus_months: 240,
      monthly_cap_agorot: 10000000000,
      total_cap_agorot: 10000000000,
      penalty_months: 240,
    });
    expect(termsOf(draftWith({ term_months: '1', bonus_months: '0', penalty_months: '1' }))).toMatchObject({
      term_months: 1,
      bonus_months: 0,
      penalty_months: 1,
    });
    expect(termsOf(draftWith({ monthly_cap_agorot: '0.01', total_cap_agorot: '0.01' }))).toMatchObject({
      monthly_cap_agorot: 1,
      total_cap_agorot: 1,
    });
  });

  it('needs at least one source', () => {
    const none = { accepts_pocket_money: false, accepts_external: false, accepts_rollover: false };
    expect(errorsOf(draftWith(none))).toEqual({ accepts_pocket_money: 'sources_required' });
    for (const one of ['accepts_pocket_money', 'accepts_external', 'accepts_rollover'] as const) {
      expect(termsOf(draftWith({ ...none, [one]: true }))[one]).toBe(true);
    }
  });

  it('bonus months cannot exceed the term', () => {
    expect(errorsOf(draftWith({ term_months: '12', bonus_months: '13' }))).toEqual({
      bonus_months: 'bonus_range',
    });
    expect(termsOf(draftWith({ term_months: '12', bonus_months: '12' })).bonus_months).toBe(12);
    expect(errorsOf(draftWith({ bonus_months: '' }))).toEqual({ bonus_months: 'required' });
    expect(errorsOf(draftWith({ bonus_months: '-1' }))).toEqual({ bonus_months: 'not_a_number' });
    expect(errorsOf(draftWith({ bonus_months: '1.5' }))).toEqual({ bonus_months: 'not_a_number' });
  });

  it('penalty months are required for the penalty rule and zero otherwise', () => {
    expect(errorsOf(draftWith({ penalty_months: '' }))).toEqual({ penalty_months: 'required' });
    expect(errorsOf(draftWith({ penalty_months: '0' }))).toEqual({ penalty_months: 'penalty_range' });
    expect(errorsOf(draftWith({ term_months: '24', penalty_months: '25' }))).toEqual({
      penalty_months: 'penalty_range',
    });
    expect(termsOf(draftWith({ term_months: '24', penalty_months: '24' })).penalty_months).toBe(24);
    expect(errorsOf(draftWith({ penalty_months: 'two' }))).toEqual({ penalty_months: 'not_a_number' });

    // The field is hidden for the other rules: whatever it holds, 0 is sent.
    for (const rule of ['locked', 'free'] as const) {
      expect(termsOf(draftWith({ withdrawal_rule: rule, penalty_months: '7' })).penalty_months).toBe(0);
      expect(termsOf(draftWith({ withdrawal_rule: rule, penalty_months: 'junk' })).penalty_months).toBe(0);
    }
  });

  it('monthly cap cannot exceed total cap', () => {
    expect(errorsOf(draftWith({ monthly_cap_agorot: '100.01', total_cap_agorot: '100.00' }))).toEqual({
      monthly_cap_agorot: 'cap_exceeds_total',
    });
    expect(termsOf(draftWith({ monthly_cap_agorot: '100.00', total_cap_agorot: '100.00' }))).toMatchObject({
      monthly_cap_agorot: 10000,
      total_cap_agorot: 10000,
    });
    // One cap alone is never compared.
    expect(
      termsOf(draftWith({ monthly_cap_agorot: '500', total_cap_none: true })).total_cap_agorot,
    ).toBeNull();
  });

  it('caps must be an amount above zero and at most 100,000,000', () => {
    for (const bad of ['0', '0.00', '100000000.01', '-5', 'abc']) {
      expect(errorsOf(draftWith({ monthly_cap_agorot: bad, total_cap_agorot: '5' })), bad).toEqual({
        monthly_cap_agorot: 'cap_range',
      });
      expect(errorsOf(draftWith({ total_cap_agorot: bad })), bad).toEqual({ total_cap_agorot: 'cap_range' });
    }
    expect(errorsOf(draftWith({ monthly_cap_agorot: '' }))).toEqual({ monthly_cap_agorot: 'required' });
  });

  it('rates above 1000% and tax above 100% are refused', () => {
    expect(errorsOf(draftWith({ bonus_rate_bp: '1000.01' }))).toEqual({ bonus_rate_bp: 'rate_range' });
    expect(errorsOf(draftWith({ base_rate_bp: '1000.01' }))).toEqual({ base_rate_bp: 'rate_range' });
    expect(errorsOf(draftWith({ tax_rate_bp: '100.01' }))).toEqual({ tax_rate_bp: 'tax_range' });
    expect(
      termsOf(draftWith({ bonus_rate_bp: '1000', base_rate_bp: '1000', tax_rate_bp: '100' })),
    ).toMatchObject({ bonus_rate_bp: 100000, base_rate_bp: 100000, tax_rate_bp: 10000 });
    expect(errorsOf(draftWith({ base_rate_bp: '' }))).toEqual({ base_rate_bp: 'required' });
    expect(errorsOf(draftWith({ tax_rate_bp: '-1' }))).toEqual({ tax_rate_bp: 'not_a_number' });
    expect(errorsOf(draftWith({ base_rate_bp: '-1' }))).toEqual({ base_rate_bp: 'not_a_number' });
    expect(errorsOf(draftWith({ bonus_rate_bp: '-0.5' }))).toEqual({ bonus_rate_bp: 'not_a_number' });
    expect(errorsOf(draftWith({ bonus_rate_bp: '4.123' }))).toEqual({ bonus_rate_bp: 'not_a_number' });
  });

  it('term must be 1 to 240', () => {
    expect(errorsOf(draftWith({ term_months: '0' }))).toEqual({ term_months: 'term_range' });
    expect(errorsOf(draftWith({ term_months: '241' }))).toEqual({ term_months: 'term_range' });
    expect(errorsOf(draftWith({ term_months: '' }))).toEqual({ term_months: 'required' });
    expect(errorsOf(draftWith({ term_months: '12.5' }))).toEqual({ term_months: 'not_a_number' });
    expect(termsOf(draftWith({ term_months: '1', bonus_months: '1', penalty_months: '1' })).term_months).toBe(
      1,
    );
    expect(termsOf(draftWith({ term_months: '240' })).term_months).toBe(240);
  });

  it('an unticked cap becomes null', () => {
    // A cap is "no cap" when its box is ticked: the typed amount is ignored and null is sent.
    const result = termsOf(
      draftWith({
        monthly_cap_none: true,
        monthly_cap_agorot: '999',
        total_cap_none: true,
        total_cap_agorot: 'junk',
      }),
    );
    expect(result.monthly_cap_agorot).toBeNull();
    expect(result.total_cap_agorot).toBeNull();
  });

  it('starts a new plan type from valid-after-completion defaults', () => {
    expect(errorsOf(EMPTY_TERMS_DRAFT)).toEqual({ base_rate_bp: 'required' });
    expect(termsOf({ ...EMPTY_TERMS_DRAFT, base_rate_bp: '4' }).monthly_cap_agorot).toBeNull();
  });
});
