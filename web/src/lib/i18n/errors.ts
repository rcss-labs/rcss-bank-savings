import type { PolicyRule } from '../api/types';
import { defineMessages, type Translator } from './messages';

/** Every code the web app translates: the API's codes plus the two the client adds itself. */
export const API_ERROR_CODES = [
  'invalid_input',
  'invalid_credentials',
  'account_locked',
  'password_change_required',
  'password_policy_failed',
  'password_unchanged',
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'username_taken',
  'cannot_deactivate_self',
  'last_parent',
  'plan_not_active',
  'plan_locked',
  'source_not_accepted',
  'cap_exceeded',
  'date_out_of_window',
  'negative_balance',
  'nothing_to_roll_over',
  'not_reversible',
  'already_reversed',
  'plan_type_not_offered',
  'feature_disabled',
  'award_not_waiting',
  'already_awarded',
  'streak_amount_too_low',
  'idempotency_key_reused',
  'request_in_progress',
  'internal',
  'network',
  'unknown',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const errors = defineMessages({
  he: {
    invalid_input: 'הפרטים שהוזנו אינם תקינים. כדאי לבדוק ולנסות שוב.',
    invalid_credentials: 'שם המשתמש או הסיסמה שגויים.',
    account_locked: 'החשבון ננעל זמנית אחרי כמה ניסיונות כושלים. אפשר לנסות שוב מאוחר יותר.',
    password_change_required: 'צריך להחליף סיסמה לפני שממשיכים.',
    password_policy_failed: 'הסיסמה לא עומדת בכללי הסיסמאות.',
    password_unchanged: 'הסיסמה החדשה זהה לסיסמה הנוכחית. צריך לבחור סיסמה אחרת.',
    unauthenticated: 'ההתחברות פגה. צריך להתחבר שוב.',
    forbidden: 'אין לך הרשאה לעשות את זה.',
    not_found: 'לא מצאנו את מה שחיפשת.',
    conflict: 'משהו השתנה בינתיים. כדאי לרענן ולנסות שוב.',
    username_taken: 'שם המשתמש הזה כבר תפוס.',
    cannot_deactivate_self: 'אי אפשר להשבית את החשבון שמחובר כרגע.',
    last_parent: 'חייב להישאר לפחות הורה פעיל אחד.',
    plan_not_active: 'התוכנית כבר לא פעילה.',
    plan_locked: 'התוכנית נעולה ועדיין אי אפשר למשוך ממנה.',
    source_not_accepted: 'התוכנית הזו לא מקבלת הפקדות מהמקור שנבחר.',
    cap_exceeded: 'ההפקדה גדולה מהתקרה שמותרת בתוכנית.',
    date_out_of_window: 'התאריך מחוץ לטווח המותר.',
    negative_balance: 'הסכום גדול מהיתרה שבתוכנית.',
    nothing_to_roll_over: 'אין מה להעביר מהתוכנית הזו.',
    not_reversible: 'אי אפשר לבטל את הפעולה הזו.',
    already_reversed: 'הפעולה הזו כבר בוטלה.',
    plan_type_not_offered: 'סוג התוכנית הזה כבר לא מוצע.',
    feature_disabled: 'התכונה הזו כבויה כרגע.',
    award_not_waiting: 'הפרס הזה כבר לא ממתין להחלטה.',
    already_awarded: 'הפרס הזה כבר ניתן.',
    streak_amount_too_low: 'הסכום צריך להיות גבוה מהחיסכון החודשי המינימלי של כל הילדים שהכלל חל עליהם.',
    idempotency_key_reused: 'הבקשה הזו כבר נשלחה עם פרטים אחרים. כדאי לרענן ולנסות שוב.',
    request_in_progress: 'הבקשה עדיין בטיפול. כדאי להמתין רגע ולבדוק שוב.',
    internal: 'משהו השתבש אצלנו. כדאי לנסות שוב בעוד רגע.',
    network: 'אין תשובה מהשרת. כדאי לבדוק את החיבור ולנסות שוב.',
    unknown: 'משהו השתבש. כדאי לנסות שוב.',
    status_4xx: 'הבקשה לא התקבלה. כדאי לבדוק ולנסות שוב.',
    status_5xx: 'השרת נתקל בבעיה. כדאי לנסות שוב בעוד רגע.',
    rule_min_length: 'לפחות {count} תווים',
    rule_lower: 'לפחות אות קטנה אחת באנגלית (a–z). אותיות בעברית לא נחשבות לכלל הזה.',
    rule_upper: 'לפחות אות גדולה אחת באנגלית (A–Z). לאותיות בעברית אין גדולות וקטנות, ולכן הן לא נחשבות.',
    rule_digit: 'לפחות ספרה אחת',
    rule_symbol: 'לפחות סימן אחד, כמו ! או ?',
    rule_contains_username: 'הסיסמה לא יכולה לכלול את שם המשתמש',
  },
  en: {
    invalid_input: 'Some of the details are not valid. Please check and try again.',
    invalid_credentials: 'The username or password is wrong.',
    account_locked: 'This account is locked for a while after too many failed attempts. Try again later.',
    password_change_required: 'You need to change your password before you continue.',
    password_policy_failed: 'That password does not meet the password rules.',
    password_unchanged: 'The new password is the same as the current one. Choose a different one.',
    unauthenticated: 'Your sign-in has ended. Please sign in again.',
    forbidden: 'You are not allowed to do that.',
    not_found: 'We could not find what you were looking for.',
    conflict: 'Something changed in the meantime. Refresh and try again.',
    username_taken: 'That username is already taken.',
    cannot_deactivate_self: 'You cannot deactivate the account you are signed in with.',
    last_parent: 'At least one active parent must remain.',
    plan_not_active: 'This plan is no longer active.',
    plan_locked: 'This plan is locked, so money cannot be taken out yet.',
    source_not_accepted: 'This plan does not accept deposits from the chosen source.',
    cap_exceeded: 'The deposit is more than this plan allows.',
    date_out_of_window: 'The date is outside the allowed range.',
    negative_balance: 'The amount is more than the balance in the plan.',
    nothing_to_roll_over: 'There is nothing to move out of this plan.',
    not_reversible: 'This action cannot be reversed.',
    already_reversed: 'This action has already been reversed.',
    plan_type_not_offered: 'This plan type is no longer offered.',
    feature_disabled: 'This feature is switched off right now.',
    award_not_waiting: 'This award is no longer waiting for a decision.',
    already_awarded: 'This reward has already been given.',
    streak_amount_too_low:
      'The amount must be higher than the monthly minimum saving of every kid the rule applies to.',
    idempotency_key_reused: 'This request was already sent with different details. Refresh and try again.',
    request_in_progress: 'This request is still being processed. Wait a moment and check again.',
    internal: 'Something went wrong on our side. Please try again in a moment.',
    network: 'There was no answer from the server. Check your connection and try again.',
    unknown: 'Something went wrong. Please try again.',
    status_4xx: 'The request was not accepted. Please check and try again.',
    status_5xx: 'The server ran into a problem. Please try again in a moment.',
    rule_min_length: 'At least {count} characters',
    rule_lower: 'At least one lowercase English letter (a–z). Hebrew letters do not count for this rule.',
    rule_upper:
      'At least one uppercase English letter (A–Z). Hebrew has no capitals, so Hebrew letters do not count.',
    rule_digit: 'At least one digit',
    rule_symbol: 'At least one symbol, such as ! or ?',
    rule_contains_username: 'The password cannot contain the username',
  },
});

export type ErrorKey = keyof typeof errors.en;

const KNOWN_CODES: readonly string[] = API_ERROR_CODES;

/** The message for the error's code; an unknown code falls back to the generic message for its status class. */
export function errorMessage(t: Translator<ErrorKey>, error: { code: string; status: number }): string {
  if (KNOWN_CODES.includes(error.code)) return t(error.code as ApiErrorCode);
  if (error.status >= 500) return t('status_5xx');
  if (error.status >= 400) return t('status_4xx');
  return t('unknown');
}

const RULE_KEYS: Record<PolicyRule, ErrorKey> = {
  min_length: 'rule_min_length',
  lower: 'rule_lower',
  upper: 'rule_upper',
  digit: 'rule_digit',
  symbol: 'rule_symbol',
  contains_username: 'rule_contains_username',
};

/** One password rule in plain words, filled in from the policy that applies. */
export function policyRuleMessage(
  t: Translator<ErrorKey>,
  rule: PolicyRule,
  policy: { min_length: number },
): string {
  return t(RULE_KEYS[rule], rule === 'min_length' ? { count: policy.min_length } : undefined);
}
