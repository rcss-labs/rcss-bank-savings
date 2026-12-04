import type { Terms, WithdrawalRule } from '@/lib/api';
import { formatPercentBP, parseMoney, parsePercentToBP } from '@/lib/format';

/** Limits mirrored from api/internal/service/plantypes.go; the server stays the authority. */
export const LIMITS = {
  maxRateBP: 100_000,
  maxTaxRateBP: 10_000,
  minTermMonths: 1,
  maxTermMonths: 240,
  maxCapAgorot: 10_000_000_000,
} as const;

/**
 * The form's text-level state, one entry per `Terms` field. Rates and amounts are the text the person typed
 * (percent and shekels, not basis points and agorot); a cap with its "no cap" box ticked is sent as null.
 */
export type TermsDraft = {
  accepts_pocket_money: boolean;
  accepts_external: boolean;
  accepts_rollover: boolean;
  bonus_rate_bp: string;
  bonus_months: string;
  base_rate_bp: string;
  term_months: string;
  monthly_cap_agorot: string;
  monthly_cap_none: boolean;
  total_cap_agorot: string;
  total_cap_none: boolean;
  withdrawal_rule: WithdrawalRule;
  penalty_months: string;
  tax_rate_bp: string;
  is_goal: boolean;
};

/** Keys of the field messages in messages.ts (`error_<key>`). */
export type TermsErrorKey =
  | 'required'
  | 'not_a_number'
  | 'sources_required'
  | 'rate_range'
  | 'tax_range'
  | 'term_range'
  | 'bonus_range'
  | 'cap_range'
  | 'cap_exceeds_total'
  | 'penalty_range';

export type TermsErrors = Partial<Record<keyof Terms, TermsErrorKey>>;

/** What a new plan type starts with. */
export const EMPTY_TERMS_DRAFT: TermsDraft = {
  accepts_pocket_money: true,
  accepts_external: true,
  accepts_rollover: false,
  bonus_rate_bp: '0',
  bonus_months: '0',
  base_rate_bp: '',
  term_months: '12',
  monthly_cap_agorot: '',
  monthly_cap_none: true,
  total_cap_agorot: '',
  total_cap_none: true,
  withdrawal_rule: 'locked',
  penalty_months: '',
  tax_rate_bp: '0',
  is_goal: false,
};

/** Percent text without the sign, by string work on basis points. */
const percentText = (bp: number) => formatPercentBP(bp, 'en').slice(0, -1);

/** Shekel text with two decimals, by string work on agorot (no division). */
const amountText = (agorot: number) => {
  const digits = String(agorot).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

export function termsToDraft(terms: Terms): TermsDraft {
  return {
    accepts_pocket_money: terms.accepts_pocket_money,
    accepts_external: terms.accepts_external,
    accepts_rollover: terms.accepts_rollover,
    bonus_rate_bp: percentText(terms.bonus_rate_bp),
    bonus_months: String(terms.bonus_months),
    base_rate_bp: percentText(terms.base_rate_bp),
    term_months: String(terms.term_months),
    monthly_cap_agorot: terms.monthly_cap_agorot === null ? '' : amountText(terms.monthly_cap_agorot),
    monthly_cap_none: terms.monthly_cap_agorot === null,
    total_cap_agorot: terms.total_cap_agorot === null ? '' : amountText(terms.total_cap_agorot),
    total_cap_none: terms.total_cap_agorot === null,
    withdrawal_rule: terms.withdrawal_rule,
    penalty_months: String(terms.penalty_months),
    tax_rate_bp: percentText(terms.tax_rate_bp),
    is_goal: terms.is_goal,
  };
}

type Parsed<T> = { value: T } | { error: TermsErrorKey };

function parseWhole(text: string): Parsed<number> {
  const trimmed = text.trim();
  if (trimmed === '') return { error: 'required' };
  if (!/^\d+$/.test(trimmed)) return { error: 'not_a_number' };
  return { value: Number(trimmed) };
}

function parseRate(text: string, max: number, rangeError: TermsErrorKey): Parsed<number> {
  if (text.trim() === '') return { error: 'required' };
  const basisPoints = parsePercentToBP(text);
  if (basisPoints === null) return { error: 'not_a_number' };
  return basisPoints > max ? { error: rangeError } : { value: basisPoints };
}

function parseCap(text: string, none: boolean): Parsed<number | null> {
  if (none) return { value: null };
  if (text.trim() === '') return { error: 'required' };
  const agorot = parseMoney(text);
  // parseMoney also answers null above the maximum, so one message covers "not an amount" and "too large".
  if (agorot === null || agorot <= 0 || agorot > LIMITS.maxCapAgorot) return { error: 'cap_range' };
  return { value: agorot };
}

export function draftToTerms(draft: TermsDraft): { terms: Terms } | { errors: TermsErrors } {
  const errors: TermsErrors = {};
  const keep = <T>(field: keyof Terms, parsed: Parsed<T>): T | undefined => {
    if ('error' in parsed) {
      errors[field] = parsed.error;
      return undefined;
    }
    return parsed.value;
  };

  if (!draft.accepts_pocket_money && !draft.accepts_external && !draft.accepts_rollover) {
    errors.accepts_pocket_money = 'sources_required';
  }

  const bonusRate = keep('bonus_rate_bp', parseRate(draft.bonus_rate_bp, LIMITS.maxRateBP, 'rate_range'));
  const baseRate = keep('base_rate_bp', parseRate(draft.base_rate_bp, LIMITS.maxRateBP, 'rate_range'));
  const taxRate = keep('tax_rate_bp', parseRate(draft.tax_rate_bp, LIMITS.maxTaxRateBP, 'tax_range'));

  const termParsed = parseWhole(draft.term_months);
  const termMonths = keep(
    'term_months',
    'value' in termParsed &&
      (termParsed.value < LIMITS.minTermMonths || termParsed.value > LIMITS.maxTermMonths)
      ? { error: 'term_range' }
      : termParsed,
  );

  const bonusParsed = parseWhole(draft.bonus_months);
  const bonusMonths = keep(
    'bonus_months',
    'value' in bonusParsed && termMonths !== undefined && bonusParsed.value > termMonths
      ? { error: 'bonus_range' }
      : bonusParsed,
  );

  const monthlyCap = keep('monthly_cap_agorot', parseCap(draft.monthly_cap_agorot, draft.monthly_cap_none));
  const totalCap = keep('total_cap_agorot', parseCap(draft.total_cap_agorot, draft.total_cap_none));
  if (typeof monthlyCap === 'number' && typeof totalCap === 'number' && monthlyCap > totalCap) {
    errors.monthly_cap_agorot = 'cap_exceeds_total';
  }

  // The penalty field is hidden for the other rules, so whatever it holds is ignored and 0 is sent.
  let penaltyMonths: number | undefined = 0;
  if (draft.withdrawal_rule === 'penalty') {
    const penaltyParsed = parseWhole(draft.penalty_months);
    penaltyMonths = keep(
      'penalty_months',
      'value' in penaltyParsed &&
        (penaltyParsed.value < 1 || (termMonths !== undefined && penaltyParsed.value > termMonths))
        ? { error: 'penalty_range' }
        : penaltyParsed,
    );
  }

  if (
    Object.keys(errors).length > 0 ||
    bonusRate === undefined ||
    baseRate === undefined ||
    taxRate === undefined ||
    termMonths === undefined ||
    bonusMonths === undefined ||
    monthlyCap === undefined ||
    totalCap === undefined ||
    penaltyMonths === undefined
  ) {
    return { errors };
  }

  return {
    terms: {
      accepts_pocket_money: draft.accepts_pocket_money,
      accepts_external: draft.accepts_external,
      accepts_rollover: draft.accepts_rollover,
      bonus_rate_bp: bonusRate,
      bonus_months: bonusMonths,
      base_rate_bp: baseRate,
      term_months: termMonths,
      monthly_cap_agorot: monthlyCap,
      total_cap_agorot: totalCap,
      withdrawal_rule: draft.withdrawal_rule,
      penalty_months: penaltyMonths,
      tax_rate_bp: taxRate,
      is_goal: draft.is_goal,
    },
  };
}
