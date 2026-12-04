import { defineMessages } from './messages';

export type WithdrawalRule = 'locked' | 'penalty' | 'free';
export type TermsField =
  | 'accepts_pocket_money'
  | 'accepts_external'
  | 'accepts_rollover'
  | 'bonus_rate_bp'
  | 'bonus_months'
  | 'base_rate_bp'
  | 'term_months'
  | 'monthly_cap_agorot'
  | 'total_cap_agorot'
  | 'withdrawal_rule'
  | 'penalty_months'
  | 'tax_rate_bp'
  | 'is_goal';

/**
 * Labels and plain-words sentences for plan terms. Sentence parameters are already formatted text:
 * `rate` and `base` from formatPercentBP, `date` from formatDate; month counts are plural messages on `count`.
 */
export const terms = defineMessages({
  he: {
    label_accepts_pocket_money: 'מקבלת דמי כיס',
    label_accepts_external: 'מקבלת כסף ממקורות אחרים',
    label_accepts_rollover: 'מקבלת העברה מתוכנית אחרת',
    label_bonus_rate_bp: 'ריבית בתקופת הבונוס (בשנה)',
    label_bonus_months: 'חודשי בונוס',
    label_base_rate_bp: 'ריבית רגילה (בשנה)',
    label_term_months: 'משך התוכנית (בחודשים)',
    label_monthly_cap_agorot: 'תקרת הפקדה חודשית',
    label_total_cap_agorot: 'תקרת הפקדה כוללת',
    label_withdrawal_rule: 'משיכה לפני הזמן',
    label_penalty_months: 'חודשי ריבית שנלקחים כקנס',
    label_tax_rate_bp: 'מס על הרווח',
    label_is_goal: 'תוכנית עם מטרה',
    hint_accepts_pocket_money: 'אפשר להפקיד בה מדמי הכיס.',
    hint_accepts_external: 'אפשר להפקיד בה כסף שהגיע ממקור אחר, כמו מתנה.',
    hint_accepts_rollover: 'אפשר להעביר אליה כסף מתוכנית שהסתיימה.',
    hint_bonus_rate_bp: 'הריבית השנתית בחודשים הראשונים של התוכנית.',
    hint_bonus_months: 'כמה חודשים הריבית המוגדלת נמשכת.',
    hint_base_rate_bp: 'הריבית השנתית אחרי שתקופת הבונוס נגמרת.',
    hint_term_months: 'אחרי כמה זמן התוכנית מסתיימת.',
    hint_monthly_cap_agorot: 'הסכום המרבי שאפשר להפקיד בכל חודש. ריק פירושו בלי הגבלה.',
    hint_total_cap_agorot: 'הסכום המרבי שאפשר להפקיד בתוכנית בסך הכול. ריק פירושו בלי הגבלה.',
    hint_withdrawal_rule: 'מה קורה אם רוצים להוציא כסף לפני שהתוכנית נגמרת.',
    hint_penalty_months: 'כמה חודשי ריבית אחרונים מפסידים במשיכה מוקדמת.',
    hint_tax_rate_bp: 'החלק מהרווח שנגבה כמס כשמוציאים כסף.',
    hint_is_goal: 'תוכנית שחוסכים בה למטרה מסוימת, עם סכום יעד.',
    rule_locked: 'נעולה',
    rule_penalty: 'עם קנס',
    rule_free: 'חופשית',
    sentence_rule_locked: 'אי אפשר למשוך כסף עד שהתוכנית מסתיימת.',
    sentence_rule_penalty: 'אפשר למשוך כסף לפני הזמן, אבל משלמים קנס.',
    sentence_rule_free: 'אפשר למשוך כסף בכל רגע.',
    sentence_bonus: {
      one: '{rate} בשנה לאורך החודש הראשון, ואחר כך {base} בשנה',
      two: '{rate} בשנה לאורך החודשיים הראשונים, ואחר כך {base} בשנה',
      other: '{rate} בשנה לאורך {count} החודשים הראשונים, ואחר כך {base} בשנה',
    },
    sentence_flat_rate: '{rate} בשנה',
    sentence_locked_until: 'נעולה עד {date}',
    sentence_penalty: {
      one: 'משיכה מוקדמת עולה בריבית של החודש האחרון',
      two: 'משיכה מוקדמת עולה בריבית של החודשיים האחרונים',
      other: 'משיכה מוקדמת עולה בריבית של {count} החודשים האחרונים',
    },
    sentence_tax: 'מס של {rate} על הרווח',
    sentence_no_tax: 'בלי מס',
  },
  en: {
    label_accepts_pocket_money: 'Accepts pocket money',
    label_accepts_external: 'Accepts money from other sources',
    label_accepts_rollover: 'Accepts a move from another plan',
    label_bonus_rate_bp: 'Bonus rate (per year)',
    label_bonus_months: 'Bonus months',
    label_base_rate_bp: 'Regular rate (per year)',
    label_term_months: 'Plan length (months)',
    label_monthly_cap_agorot: 'Monthly deposit limit',
    label_total_cap_agorot: 'Total deposit limit',
    label_withdrawal_rule: 'Taking money out early',
    label_penalty_months: 'Months of interest lost as a penalty',
    label_tax_rate_bp: 'Tax on profit',
    label_is_goal: 'Goal plan',
    hint_accepts_pocket_money: 'Money can be deposited here from pocket money.',
    hint_accepts_external: 'Money from another source, such as a gift, can be deposited here.',
    hint_accepts_rollover: 'Money from a plan that has ended can be moved here.',
    hint_bonus_rate_bp: 'The yearly rate during the first months of the plan.',
    hint_bonus_months: 'How long the higher rate lasts.',
    hint_base_rate_bp: 'The yearly rate once the bonus period is over.',
    hint_term_months: 'How long until the plan ends.',
    hint_monthly_cap_agorot: 'The most that can be deposited each month. Empty means no limit.',
    hint_total_cap_agorot: 'The most that can be deposited in total. Empty means no limit.',
    hint_withdrawal_rule: 'What happens if money is taken out before the plan ends.',
    hint_penalty_months: 'How many of the latest months of interest are lost when leaving early.',
    hint_tax_rate_bp: 'The share of the profit taken as tax when money is paid out.',
    hint_is_goal: 'A plan for saving towards something specific, with a target amount.',
    rule_locked: 'Locked',
    rule_penalty: 'With a penalty',
    rule_free: 'Free',
    sentence_rule_locked: 'Money cannot be taken out until the plan ends.',
    sentence_rule_penalty: 'Money can be taken out early, but a penalty applies.',
    sentence_rule_free: 'Money can be taken out at any time.',
    sentence_bonus: {
      one: '{rate} a year for the first month, then {base} a year',
      other: '{rate} a year for the first {count} months, then {base} a year',
    },
    sentence_flat_rate: '{rate} a year',
    sentence_locked_until: 'Locked until {date}',
    sentence_penalty: {
      one: 'Leaving early costs the last month of interest',
      other: 'Leaving early costs the last {count} months of interest',
    },
    sentence_tax: 'Tax of {rate} on profit',
    sentence_no_tax: 'No tax',
  },
});

export type TermsKey = keyof typeof terms.en;
export const termsLabelKey = (field: TermsField): TermsKey => `label_${field}`;
export const termsHintKey = (field: TermsField): TermsKey => `hint_${field}`;
export const withdrawalRuleKey = (rule: WithdrawalRule): TermsKey => `rule_${rule}`;
export const withdrawalRuleSentenceKey = (rule: WithdrawalRule): TermsKey => `sentence_rule_${rule}`;
