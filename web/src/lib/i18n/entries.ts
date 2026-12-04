import { defineMessages } from './messages';

export type EntryKind =
  | 'deposit'
  | 'interest'
  | 'bonus'
  | 'withdrawal'
  | 'penalty'
  | 'tax'
  | 'payout'
  | 'reversal';
export type Source = 'pocket_money' | 'external' | 'rollover';

export const entries = defineMessages({
  he: {
    kind_deposit: 'הפקדה',
    kind_interest: 'ריבית',
    kind_bonus: 'בונוס',
    kind_withdrawal: 'משיכה',
    kind_penalty: 'קנס',
    kind_tax: 'מס',
    kind_payout: 'פדיון',
    kind_reversal: 'ביטול פעולה',
    source_pocket_money: 'דמי כיס',
    source_external: 'מקור אחר (מתנה, כסף שהרווחת)',
    source_rollover: 'העברה מתוכנית אחרת',
    reversed: 'בוטל',
    tax_waived: 'המס בוטל',
  },
  en: {
    kind_deposit: 'Deposit',
    kind_interest: 'Interest',
    kind_bonus: 'Bonus',
    kind_withdrawal: 'Withdrawal',
    kind_penalty: 'Penalty',
    kind_tax: 'Tax',
    kind_payout: 'Payout',
    kind_reversal: 'Reversal',
    source_pocket_money: 'Pocket money',
    source_external: 'Other (a gift, money earned)',
    source_rollover: 'Moved from another plan',
    reversed: 'Reversed',
    tax_waived: 'Tax waived',
  },
});

export type EntryKey = keyof typeof entries.en;
export const entryKindKey = (kind: EntryKind): EntryKey => `kind_${kind}`;
export const sourceKey = (source: Source): EntryKey => `source_${source}`;
