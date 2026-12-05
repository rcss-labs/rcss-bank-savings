/*
  Family Bank redesign mockup: the runtime.
  One global, FB: language and formatters, safe HTML templating, the component builders (FB.ui),
  the screen registry, the hash router and the app shell. Screens live in screens/*.js.
  DIRECTION.md ("Rules for screen builders") is the manual for this file.
*/
(function () {
  'use strict';

  const FB = {};
  window.FB = FB;

  // ---------------------------------------------------------------- language
  const search = new URLSearchParams(window.location.search);
  FB.lang = search.get('lang') === 'en' ? 'en' : 'he';
  const DIR = { he: 'rtl', en: 'ltr' };
  document.documentElement.lang = FB.lang;
  document.documentElement.dir = DIR[FB.lang];

  // ---------------------------------------------------------------- safe HTML
  class Safe {
    constructor(text) {
      this.s = text;
    }
    toString() {
      return this.s;
    }
  }
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const raw = (text) => new Safe(String(text));
  function toHtml(value) {
    if (value === null || value === undefined || value === false || value === true) return '';
    if (value instanceof Safe) return value.s;
    if (Array.isArray(value)) return value.map(toHtml).join('');
    return esc(value);
  }
  /** Tagged template: every interpolated value is escaped unless a builder (or html/raw) made it. */
  function html(strings, ...values) {
    let out = strings[0];
    values.forEach((value, index) => {
      out += toHtml(value) + strings[index + 1];
    });
    return new Safe(out);
  }
  /** Attributes from an object; false, null and undefined are left out, true gives a bare attribute. */
  function attrs(map) {
    let out = '';
    Object.entries(map || {}).forEach(([name, value]) => {
      if (value === false || value === null || value === undefined) return;
      out += value === true ? ` ${name}` : ` ${name}="${toHtml(value)}"`;
    });
    return raw(out);
  }
  const cx = (...names) => names.filter(Boolean).join(' ');
  Object.assign(FB, { html, raw, esc, attrs, cx, toHtml });

  // ---------------------------------------------------------------- messages
  function pickForm(message, vars) {
    if (typeof message === 'string') return message;
    if (!message) return '';
    const count = vars && typeof vars.count === 'number' ? vars.count : 0;
    if (count === 1) return message.one;
    if (count === 2 && message.two !== undefined) return message.two;
    return message.other;
  }
  function fill(text, vars) {
    const parts = String(text).split(/\{(\w+)\}/g);
    let out = '';
    parts.forEach((part, index) => {
      out += index % 2 === 0 ? esc(part) : toHtml(vars && vars[part] !== undefined ? vars[part] : `{${part}}`);
    });
    return new Safe(out);
  }
  /** A catalog pasted from a feature's messages.ts ({ he: {...}, en: {...} }) becomes t(key, vars). */
  FB.messages = function messages(catalog) {
    return function t(key, vars) {
      const message = catalog[FB.lang] ? catalog[FB.lang][key] : undefined;
      if (message === undefined) {
        console.warn(`Missing message: ${key}`);
        return new Safe(esc(`[${key}]`));
      }
      return fill(pickForm(message, vars), vars);
    };
  };
  /** One-off text: FB.t({ he: '...', en: '...' }, vars). */
  FB.t = (pair, vars) => fill(pickForm(pair[FB.lang], vars), vars);

  // ---------------------------------------------------------------- formatters
  const LOCALE = { he: 'he-IL', en: 'en-IL' };
  const BIDI_MARKS = /[‎‏؜]/g;
  const currency = (signDisplay) =>
    new Intl.NumberFormat(LOCALE[FB.lang], {
      style: 'currency',
      currency: 'ILS',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay,
    });
  const pad2 = (n) => String(n).padStart(2, '0');
  const dateSep = () => (FB.lang === 'he' ? '.' : '/');
  const f = {
    /** Agorot as text: "190.00 ₪" in Hebrew, "₪190.00" in English. */
    money: (agorot) => currency('auto').format(agorot / 100).replace(BIDI_MARKS, ''),
    signedMoney: (agorot) => currency('exceptZero').format(agorot / 100).replace(BIDI_MARKS, ''),
    /**
     * YYYY-MM-DD as the app's Intl formatting gives it: "5.12.2026" in Hebrew (no leading zeros),
     * "05/12/2026" in English; style 'month' gives "12.2026" / "12/2026" with a two-digit month.
     */
    date(iso, style) {
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
      if (!match) return iso || '';
      const sep = dateSep();
      if (style === 'month') return `${match[2]}${sep}${match[1]}`;
      return FB.lang === 'he' ? `${Number(match[3])}${sep}${Number(match[2])}${sep}${match[1]}` : `${match[3]}${sep}${match[2]}${sep}${match[1]}`;
    },
    /** "2026-12-01T14:05" as the date and the time. */
    dateTime(instant) {
      const match = /T(\d{2}):(\d{2})/.exec(instant || '');
      return match ? `${f.date(instant)}, ${match[1]}:${match[2]}` : f.date(instant);
    },
    monthName(iso, withYear) {
      const [year, month] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat(LOCALE[FB.lang], {
        month: 'long',
        ...(withYear ? { year: 'numeric' } : {}),
        timeZone: 'UTC',
      }).format(Date.UTC(year, month - 1, 1));
    },
    /** Basis points as "3%" or "2.5%". */
    percent(bp) {
      const digits = String(Math.abs(bp)).padStart(3, '0');
      const fraction = digits.slice(-2).replace(/0+$/, '');
      return `${bp < 0 ? '-' : ''}${digits.slice(0, -2)}${fraction ? `.${fraction}` : ''}%`;
    },
    months: (count) => FB.cat.common('months', { count }).s,
    list: (items) => new Intl.ListFormat(LOCALE[FB.lang], { type: 'conjunction' }).format(items),
  };
  FB.f = f;

  // ---------------------------------------------------------------- shared catalogs (verbatim from web/src)
  FB.cat = {
    app: FB.messages({
      he: {
        app_name: 'הבנק המשפחתי',
        skip_to_content: 'דילוג לתוכן',
        main_navigation: 'ניווט ראשי',
        signed_in_as: 'החשבון המחובר:',
        more: 'עוד',
        more_menu: 'תפריט נוסף',
        nav_home: 'בית',
        nav_overview: 'סקירה',
        nav_plan_types: 'סוגי תוכניות',
        nav_liability: 'התחייבויות',
        nav_people: 'אנשים',
        nav_security: 'אבטחה',
        nav_rewards: 'פרסים',
        nav_account: 'החשבון שלי',
        password_changed: 'הסיסמה הוחלפה.',
        loading: 'טוען…',
        load_failed: 'לא הצלחנו לטעון את זה',
        under_construction: 'המסך הזה עדיין בבנייה',
        under_construction_hint: 'הוא יופיע כאן בקרוב.',
      },
      en: {
        app_name: 'Family Bank',
        skip_to_content: 'Skip to content',
        main_navigation: 'Main',
        signed_in_as: 'Signed in as',
        more: 'More',
        more_menu: 'More menu',
        nav_home: 'Home',
        nav_overview: 'Overview',
        nav_plan_types: 'Plan types',
        nav_liability: 'Liability',
        nav_people: 'People',
        nav_security: 'Security',
        nav_rewards: 'Rewards',
        nav_account: 'Account',
        password_changed: 'Your password was changed.',
        loading: 'Loading…',
        load_failed: 'We could not load this',
        under_construction: 'This screen is still under construction',
        under_construction_hint: 'It will appear here soon.',
      },
    }),
    common: FB.messages({
      he: {
        save: 'שמירה',
        cancel: 'ביטול',
        back: 'חזרה',
        retry: 'ניסיון חוזר',
        loading: 'טוען…',
        none: 'אין',
        optional: 'לא חובה',
        sign_out: 'יציאה',
        show_password: 'הצגת הסיסמה',
        hide_password: 'הסתרת הסיסמה',
        of: 'מתוך',
        language: 'שפה',
        language_he: 'עברית',
        language_en: 'English',
        months: { one: 'חודש', two: 'חודשיים', other: '{count} חודשים' },
      },
      en: {
        save: 'Save',
        cancel: 'Cancel',
        back: 'Back',
        retry: 'Try again',
        loading: 'Loading…',
        none: 'None',
        optional: 'optional',
        sign_out: 'Sign out',
        show_password: 'Show password',
        hide_password: 'Hide password',
        of: 'of',
        language: 'Language',
        language_he: 'עברית',
        language_en: 'English',
        months: { one: '{count} month', other: '{count} months' },
      },
    }),
    entries: FB.messages({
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
    }),
    /** Only the sentences and labels the plan screens use; add more from lib/i18n/terms.ts as needed. */
    /** lib/i18n/errors.ts, whole: every API error code and the password-rule sentences. */
    errors: FB.messages({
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
        request_not_pending: 'הבקשה להפקדה כבר לא ממתינה. כדאי לרענן ולבדוק מה קרה איתה.',
        request_exceeds_cap: 'הסכום גדול ממה שאפשר לבקש עכשיו בתוכנית הזו. אפשר לבקש סכום קטן יותר.',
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
        request_not_pending: 'This deposit request is no longer waiting. Refresh to see what happened to it.',
        request_exceeds_cap: 'That is more than can be asked for in this plan right now. Try a smaller amount.',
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
    }),
    terms: FB.messages({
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
        hint_monthly_cap_agorot: 'הסכום המרבי שאפשר להפקיד בכל חודש.',
        hint_total_cap_agorot: 'הסכום המרבי שאפשר להפקיד בתוכנית בסך הכול.',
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
        hint_monthly_cap_agorot: 'The most that can be deposited each month.',
        hint_total_cap_agorot: 'The most that can be deposited in total.',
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
    }),
    chart: FB.messages({
      he: {
        group_label: 'גרף הצמיחה של הכסף',
        title: 'גרף יתרה לאורך זמן',
        description: 'קו מלא הוא ההיסטוריה, קו מקווקו הוא תחזית עד תאריך הסיום',
        legend_history: 'היסטוריה',
        legend_projection: 'תחזית',
        goal: 'יעד',
        axis_today: 'היום',
        axis_ends: 'סיום',
        kind_history: 'יתרה שנרשמה',
        kind_projection: 'תחזית',
        kind_today: 'יתרה נוכחית',
        readout_today: 'היום, {date}, יתרה {amount}',
        readout_selected: 'נקודה נבחרת, {date}, יתרה {amount}, {kind}',
        earlier: 'נקודה מוקדמת יותר',
        later: 'נקודה מאוחרת יותר',
        show_table: 'הצגה כטבלה',
        table_caption: 'נקודות הגרף',
        column_date: 'תאריך',
        column_balance: 'יתרה',
        column_kind: 'סוג',
      },
      en: {
        group_label: 'Growth of the money',
        title: 'Balance over time',
        description: 'Solid line is history, dashed line is the projection to the end date',
        legend_history: 'History',
        legend_projection: 'Projection',
        goal: 'Goal',
        axis_today: 'Today',
        axis_ends: 'Ends',
        kind_history: 'recorded balance',
        kind_projection: 'projection',
        kind_today: 'current balance',
        readout_today: 'Today, {date}, balance {amount}',
        readout_selected: 'Selected point, {date}, balance {amount}, {kind}',
        earlier: 'Earlier point',
        later: 'Later point',
        show_table: 'Show as a table',
        table_caption: 'Chart points',
        column_date: 'Date',
        column_balance: 'Balance',
        column_kind: 'Type',
      },
    }),
    rewards: FB.messages({
      he: {
        months_count: { one: 'חודש אחד', two: 'חודשיים', other: '{count} חודשים' },
        streak_sentence: '{run} מתוך {months} בסכום של {amount} או יותר.',
        streak_so_far: 'החודש עד עכשיו: {soFar}.',
        streak_needed: 'עוד {needed} והרצף נשמר.',
        streak_needed_first: 'עוד {needed} והחודש הזה נספר.',
        streak_counts: 'החודש הזה כבר נספר.',
        streak_done: 'הושלם! הרצף הזה חד־פעמי ולא נשאר מה להשלים.',
        streak_pays: 'רצף מלא מזכה ב־{bonus}',
        streak_completed: { one: 'הושלם פעם אחת', two: 'הושלם פעמיים', other: 'הושלם {count} פעמים' },
        mark_counted: 'חודש {n}: נספר',
        mark_now: 'חודש {n}: החודש הנוכחי, עוד לא הגענו',
        mark_now_counts: 'חודש {n}: החודש הנוכחי, כבר נספר',
        mark_todo: 'חודש {n}: עוד לפנינו',
        key_counted: 'חודש שנספר',
        key_now: 'החודש הנוכחי',
        key_now_counts: 'החודש הנוכחי, כבר נספר',
        key_todo: 'עוד לפנינו',
        badge_earned: 'הושג',
        badge_not_yet: 'עוד לא',
        badge_progress: 'התקדמות בהישג',
        badge_progress_of: '{current} מתוך {target}',
        badge_bonus: 'בונוס',
        challenge_days_left: { one: 'נותר יום אחד', two: 'נותרו יומיים', other: 'נותרו {count} ימים' },
        challenge_last_day: 'היום האחרון',
        challenge_progress: 'התקדמות באתגר',
        challenge_until: 'עד {date}',
        challenge_progress_of: '{current} מתוך {target}',
        challenge_months_progress_of: {
          one: '{current} מתוך חודש אחד',
          two: '{current} מתוך חודשיים',
          other: '{current} מתוך {target} חודשים',
        },
        challenge_bonus: 'השלמה מזכה ב־{bonus}',
        challenge_no_money: 'בלי כסף, רק האתגר',
        challenge_parent_marks: 'הורה מסמן כשזה הושלם',
        challenge_completed: 'הושלם',
        challenge_not_completed: 'לא הושלם',
        bonus_paid: 'שולם לחיסכון שלך',
        bonus_waiting: 'ממתין להורה',
        bonus_declined: 'לא שולם',
        bonus_reversed: 'הבונוס בוטל',
      },
      en: {
        months_count: { one: '{count} month', other: '{count} months' },
        streak_sentence: '{run} of {months} at {amount} or more.',
        streak_so_far: 'This month so far: {soFar}.',
        streak_needed: '{needed} more keeps the streak.',
        streak_needed_first: '{needed} more and this month counts.',
        streak_counts: 'This month already counts.',
        streak_done: 'Done! This streak pays only once, so there is nothing left to do.',
        streak_pays: 'A full streak pays {bonus}',
        streak_completed: { one: 'Completed once', other: 'Completed {count} times' },
        mark_counted: 'Month {n}: counted',
        mark_now: 'Month {n}: this month, not there yet',
        mark_now_counts: 'Month {n}: this month, already counts',
        mark_todo: 'Month {n}: still to go',
        key_counted: 'A month that counted',
        key_now: 'This month so far',
        key_now_counts: 'This month, already counts',
        key_todo: 'Still to go',
        badge_earned: 'Earned',
        badge_not_yet: 'Not yet',
        badge_progress: 'Achievement progress',
        badge_progress_of: '{current} of {target}',
        badge_bonus: 'Bonus',
        challenge_days_left: { one: '{count} day left', other: '{count} days left' },
        challenge_last_day: 'Last day',
        challenge_progress: 'Challenge progress',
        challenge_until: 'Until {date}',
        challenge_progress_of: '{current} of {target}',
        challenge_months_progress_of: {
          one: '{current} of {target} month',
          other: '{current} of {target} months',
        },
        challenge_bonus: 'Completing it pays {bonus}',
        challenge_no_money: 'No money, just the challenge',
        challenge_parent_marks: 'A parent marks it when it is done',
        challenge_completed: 'Completed',
        challenge_not_completed: 'Not completed',
        bonus_paid: 'Paid into your savings',
        bonus_waiting: 'Waiting for a parent',
        bonus_declined: 'Not paid',
        bonus_reversed: 'Bonus reversed',
      },
    }),
    notFound: FB.messages({
      he: {
        title: 'לא מצאנו את זה',
        body: 'הדף או התוכנית לא קיימים, או שהם לא שלך.',
        back_kid: 'חזרה לבית',
        back_parent: 'חזרה לסקירה',
        back_signed_out: 'לכניסה',
      },
      en: {
        title: "We can't find that",
        body: 'That page or plan does not exist, or it is not yours.',
        back_kid: 'Back to Home',
        back_parent: 'Back to Overview',
        back_signed_out: 'To sign in',
      },
    }),
  };

  // ---------------------------------------------------------------- paths (same as web/src/app/paths.ts)
  FB.paths = {
    signIn: () => '/sign-in',
    changePassword: () => '/change-password',
    account: () => '/account',
    kidHome: () => '/',
    kidPlan: (planId) => `/plans/${planId}`,
    kidAsk: (planId, prefill) => {
      const query = new URLSearchParams();
      if (prefill && prefill.amount !== undefined) query.set('amount', String(prefill.amount));
      if (prefill && prefill.source !== undefined) query.set('source', prefill.source);
      const text = query.toString();
      return text ? `/plans/${planId}/ask?${text}` : `/plans/${planId}/ask`;
    },
    kidRewards: () => '/rewards',
    parentOverview: () => '/parent',
    parentKid: (kidId) => `/parent/kids/${kidId}`,
    parentPlan: (planId) => `/parent/plans/${planId}`,
    parentDeposit: (planId) => `/parent/plans/${planId}/deposit`,
    parentWithdraw: (planId) => `/parent/plans/${planId}/withdraw`,
    parentPayOut: (planId) => `/parent/plans/${planId}/pay-out`,
    parentRollOver: (planId) => `/parent/plans/${planId}/roll-over`,
    parentPlanBonus: (planId) => `/parent/plans/${planId}/bonus`,
    parentReverse: (planId, entryId) => `/parent/plans/${planId}/entries/${entryId}/reverse`,
    parentPlanTypes: () => '/parent/plan-types',
    parentPlanTypeNew: () => '/parent/plan-types/new',
    parentPlanType: (planTypeId) => `/parent/plan-types/${planTypeId}`,
    parentOpenPlan: (kidId) => (kidId === undefined ? '/parent/open-plan' : `/parent/open-plan?kid=${kidId}`),
    parentLiability: () => '/parent/liability',
    parentPeople: () => '/parent/people',
    parentSecurity: () => '/parent/security',
    parentRewards: (tab) => (tab ? `/parent/rewards?tab=${encodeURIComponent(tab)}` : '/parent/rewards'),
    parentRequestApprove: (requestId, back) =>
      back
        ? `/parent/requests/${requestId}/approve?back=${encodeURIComponent(back)}`
        : `/parent/requests/${requestId}/approve`,
  };

  // ---------------------------------------------------------------- icons (one set: 24 px grid, 1.75 stroke)
  const ICONS = {
    home: 'M4 11l8-7 8 7v9H4z',
    overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    'plan-types': 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    liability: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
    people:
      'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M17 5.5a3 3 0 0 1 0 5.5M18 14c2 .6 3 2.6 3 6',
    security: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    rewards: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
    account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
    more: 'M5 12h.1M12 12h.1M19 12h.1',
    warning: 'M12 4l9 16H3zM12 10v4M12 17h.1',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.1',
    check: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6',
    error: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v6M12 16.5h.1',
    ring: 'M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z',
    tick: 'M5 12l5 5 9-10',
    close: 'M6 6l12 12M18 6L6 18',
    back: 'M15 5l-7 7 7 7',
    forward: 'M9 5l7 7-7 7',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    plus: 'M12 5v14M5 12h14',
    wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4zM4 7V5h12v2M16 13.5h.1',
    growth: 'M4 19h16M5 15l4-4 3 3 7-8M15 6h4v4',
    inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
    // The 16 achievement icons of web/src/rewards/icons.
    sprout: 'M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 15c0-3 2.5-5 7-5 0 3.5-3 5-7 5z',
    coins: 'M9 14A5 5 0 1 0 9 4a5 5 0 0 0 0 10zM14 10.1a5 5 0 1 1-3.9 3.9',
    'piggy-bank':
      'M4 13a7.5 5.5 0 1 1 15 0 7.5 5.5 0 1 1-15 0zM19 11.2h2.2v3.6H19M14.5 8L16 5l2.4 2.3M16 11h.01M9.5 10.5h3M8 17.9v2.6M15 17.9v2.6M4.2 12c-1.3-.2-2-1-2.2-2.2',
    rocket:
      'M12 3c3 2 4.5 5 4.5 8.5L14.5 15h-5l-2-3.5C7.5 8 9 5 12 3zM9.5 15l-2 4 3-1.5M14.5 15l2 4-3-1.5M12 9.5h.1',
    flag: 'M6 21V4M6 5h11l-2.5 3.5L17 12H6',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.1',
    flame: 'M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-.5-5 1-8.5z',
    trophy:
      'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5c0 3 1.2 4.5 3.2 4.8M16 6h3c0 3-1.2 4.5-3.2 4.8M12 13v4M8.5 20h7M10 17h4',
    star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
    medal: 'M12 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 11.5L6.5 3h4L12 7l1.5-4h4L15 11.5',
    gem: 'M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11M7 4l2.5 5M17 4l-2.5 5',
    mountain: 'M2 20l7-14 7 14zM14 20l3.5-6.5 4 6.5M7 12.5l2-1.3 2 1.3',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    gift: 'M4 10h16v4H4zM5.5 14v6h13v-6M12 10v10M12 10c-2 0-4-1-4-3a2 2 0 0 1 4 0zM12 10c2 0 4-1 4-3a2 2 0 0 0-4 0',
    crown: 'M4 19h16M4.5 15.5l-1-8.5L8 10.5 12 5l4 5.5L20.5 7l-1 8.5z',
  };
  /** Icons that show direction mirror in Hebrew. */
  const FLIPPED = new Set(['back', 'forward']);
  FB.icons = ICONS;

  // ---------------------------------------------------------------- component builders
  const ui = {};
  FB.ui = ui;
  let uid = 0;
  const nextId = (prefix) => `${prefix}-${++uid}`;
  const href = (to) => `#${to}`;

  ui.icon = (name, opts) => {
    const d = ICONS[name];
    if (!d) console.warn(`Unknown icon: ${name}`);
    const flip = opts && opts.flip !== undefined ? opts.flip : FLIPPED.has(name);
    return raw(
      `<svg class="${flip ? 'icon icon-flip' : name === 'more' ? 'icon icon-dots' : 'icon'}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d || ''}"/></svg>`,
    );
  };

  /** An amount in agorot inside an LTR isolate. opts.signed adds the plus sign and the gain/loss colour. */
  ui.money = (agorot, opts) => {
    const signed = Boolean(opts && opts.signed);
    const tone = agorot < 0 ? 'amt--neg' : signed && agorot > 0 ? 'amt--pos' : '';
    const text = signed ? f.signedMoney(agorot) : f.money(agorot);
    return html`<bdi class="${cx('amt', opts && opts.plain ? '' : tone, opts && opts.cls)}" dir="ltr">${text}</bdi>`;
  };
  /** The one large balance of a screen: the same amount, with the agorot and the shekel sign set smaller. */
  ui.figure = (agorot) => {
    const parts = currency('auto').formatToParts(agorot / 100);
    const body = parts.map((part) => {
      const text = part.value.replace(BIDI_MARKS, '');
      if (part.type === 'currency') return html`<span class="figure-unit">${text}</span>`;
      if (part.type === 'decimal' || part.type === 'fraction') return html`<span class="figure-minor">${text}</span>`;
      return part.type === 'literal' ? '' : html`${text}`;
    });
    return html`<bdi class="amt figure" dir="ltr">${body}</bdi>`;
  };
  /** Any number, date or percentage that must not be reordered inside a Hebrew sentence. */
  ui.num = (text) => html`<bdi class="amt" dir="ltr">${text}</bdi>`;
  /** Text a person typed: plan names, notes, display names. */
  ui.userText = (text) => html`<bdi dir="auto">${text}</bdi>`;

  /** A short status word. Tags stay on one line; wrap: true is for a tag whose text is user-length (a name). A sentence is a notice, not a tag. */
  ui.tag = ({ label, tone, icon, wrap }) =>
    html`<span class="${cx('tag', tone && tone !== 'neutral' ? `tag--${tone}` : '', wrap ? 'tag--wrap' : '')}">${icon ? ui.icon(icon) : ''}${label}</span>`;

  function buttonClass(opts) {
    return cx(
      'btn',
      opts.variant && opts.variant !== 'primary' ? `btn--${opts.variant}` : '',
      opts.iconOnly ? 'btn--icon' : '',
      opts.block ? 'btn--block' : '',
      opts.cls,
    );
  }
  /**
   * A button. Wiring, all optional: action (a name in the screen's `actions`), go + flash (navigate, with the
   * success notice), openDialog (a dialog id), closeDialog (true).
   */
  ui.button = (opts) => {
    const map = {
      type: opts.type || 'button',
      class: buttonClass(opts),
      id: opts.id,
      disabled: opts.disabled,
      form: opts.form,
      'aria-label': opts.ariaLabel,
      'aria-disabled': opts.ariaDisabled ? 'true' : undefined,
      'aria-describedby': opts.describedBy,
      'data-action': opts.action,
      'data-arg': opts.arg,
      'data-go': opts.go,
      'data-flash': opts.flash,
      'data-open-dialog': opts.openDialog,
      'data-close-dialog': opts.closeDialog ? '' : undefined,
    };
    return html`<button${attrs(map)}>${opts.icon ? ui.icon(opts.icon) : ''}${opts.iconOnly ? '' : opts.label}</button>`;
  };
  /** A link that looks like a button; `to` is an app path such as /parent/plans/1. */
  ui.linkButton = (opts) =>
    html`<a${attrs({ class: buttonClass(opts), href: href(opts.to), 'aria-label': opts.ariaLabel, 'data-flash': opts.flash })}>${opts.icon ? ui.icon(opts.icon) : ''}${opts.label}</a>`;
  /** A plain text link to an app path. */
  ui.link = ({ to, label, cls }) => html`<a class="${cx('link', cls)}" href="${href(to)}">${label}</a>`;
  /** An action that is unavailable right now: it stays visible, with the reason under it. */
  ui.unavailable = ({ label, reason, icon }) => {
    const id = nextId('reason');
    return html`<div class="action">${ui.button({ label, icon, variant: 'secondary', ariaDisabled: true, describedBy: id })}<span id="${id}" class="action-reason">${reason}</span></div>`;
  };

  ui.card = (opts) => {
    const tagName = opts.to ? 'a' : opts.tag || 'div';
    const titleId = opts.title && opts.region ? nextId('card') : undefined;
    const map = {
      class: cx('card', opts.variant ? `card--${opts.variant}` : '', opts.cls),
      href: opts.to ? href(opts.to) : undefined,
      id: opts.id,
      role: opts.region ? 'region' : opts.role,
      'aria-labelledby': titleId,
      style: opts.style,
    };
    const level = opts.level || 2;
    const title = opts.title ? html`<h${raw(level)}${attrs({ id: titleId })}>${opts.title}</h${raw(level)}>` : '';
    const head = opts.title || opts.head ? (opts.head ? html`<div class="card-head">${title}${opts.head}</div>` : title) : '';
    const sub = opts.sub ? html`<p class="card-sub">${opts.sub}</p>` : '';
    return html`<${raw(tagName)}${attrs(map)}>${head}${sub}${opts.body}</${raw(tagName)}>`;
  };

  /** A label and a number. `value` is ui.money(...); for the one balance of the screen pass ui.figure(...). */
  ui.stat = ({ label, value, note, wide }) =>
    html`<div class="${cx('stat', wide ? 'stat--wide' : '')}"><span class="stat-label">${label}</span><span class="stat-figure">${value}</span>${note ? html`<span class="stat-note">${note}</span>` : ''}</div>`;

  /** A screen's header and body: back link, h1, actions. Every screen's render returns one of these. */
  ui.page = ({ title, titleIsUserText, back, actions, body }) =>
    html`${back ? html`<a class="page-back" href="${href(back.to)}">${ui.icon('back')}<span>${back.label}</span></a>` : ''}
      <div class="page-head"><h1>${titleIsUserText ? ui.userText(title) : title}</h1>${actions ? html`<div class="page-actions">${actions}</div>` : ''}</div>
      ${body}`;

  /** A titled block of a screen: h2 (or h3), an optional link beside it, then the content. */
  ui.section = ({ title, level, link, body, cls, id }) => {
    const headingId = id || nextId('section');
    const lvl = level || 2;
    return html`<section class="${cx('section', cls)}" aria-labelledby="${headingId}"><div class="section-head"><h${raw(lvl)} id="${headingId}">${title}</h${raw(lvl)}>${link || ''}</div>${body}</section>`;
  };

  ui.field = ({ label, hint, error, control, id }) =>
    html`<div class="${cx('field', error ? 'field--invalid' : '')}"><label class="label"${attrs({ for: id })}>${label}</label>${control}${hint ? html`<span class="hint">${hint}</span>` : ''}${error ? html`<span class="error">${ui.icon('error')}${error}</span>` : ''}</div>`;
  /** Show or clear the error line under a field without re-rendering, so typing keeps its focus. */
  FB.fieldError = (input, message) => {
    const field = input && input.closest('.field');
    if (!field) return;
    const text = message ? toHtml(message) : '';
    field.classList.toggle('field--invalid', Boolean(text));
    if (text) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    let line = field.querySelector(':scope > .error');
    if (!text) {
      if (line) line.remove();
      return;
    }
    if (!line) {
      line = document.createElement('span');
      line.className = 'error';
      field.appendChild(line);
    }
    line.innerHTML = toHtml(html`${ui.icon('error')}${message}`);
  };
  const inputAttrs = (opts, extra) =>
    attrs({
      id: opts.id,
      name: opts.name,
      value: opts.value,
      placeholder: opts.placeholder,
      disabled: opts.disabled,
      maxlength: opts.maxLength,
      'aria-label': opts.ariaLabel,
      'aria-invalid': opts.invalid ? 'true' : undefined,
      'data-input': opts.action,
      'data-arg': opts.arg,
      'aria-describedby': opts.describedBy,
      ...extra,
    });
  ui.textInput = (opts) => html`<input${inputAttrs(opts, { type: opts.type || 'text', inputmode: opts.inputMode, dir: opts.dir, class: cx('input', opts.cls), autocomplete: opts.autocomplete })}>`;
  /** A password box with Show / Hide inside its end edge. The runtime wires the button. */
  ui.passwordInput = (opts) =>
    html`<div class="password">${ui.textInput({ ...opts, type: 'password', autocomplete: opts.autocomplete || 'off' })}<button${attrs({ type: 'button', class: 'password-toggle', 'data-password-toggle': '', disabled: opts.disabled })}>${FB.cat.common('show_password')}</button></div>`;
  /** Amounts are typed left to right in both languages. */
  ui.moneyInput = (opts) => html`<input${inputAttrs(opts, { type: 'text', inputmode: 'decimal', dir: 'ltr', class: cx('input input--money', opts.cls) })}>`;
  ui.numberInput = (opts) => html`<input${inputAttrs(opts, { type: 'number', inputmode: 'numeric', dir: 'ltr', min: opts.min, max: opts.max, step: opts.step, class: cx('input input--number', opts.cls) })}>`;
  ui.dateInput = (opts) => html`<input${inputAttrs(opts, { type: 'date', min: opts.min, max: opts.max, class: 'input' })}>`;
  /**
   * A text area. counter: { max, from? } shows "n / max" under it once the text is longer than `from`
   * characters (default 0); the runtime keeps the count live and marks it when it passes the maximum.
   */
  ui.textArea = (opts) => {
    const { value, counter, ...rest } = opts;
    const text = value || '';
    const area = html`<textarea${inputAttrs(rest, { class: 'textarea', rows: opts.rows || 3, 'data-counter-max': counter ? counter.max : undefined, 'data-counter-from': counter && counter.from ? counter.from : undefined })}>${text}</textarea>`;
    if (!counter) return area;
    const length = [...text].length;
    return html`${area}<span${attrs({ class: cx('counter', length > counter.max ? 'counter--over' : ''), hidden: length <= (counter.from || 0) && length <= counter.max ? true : undefined })}><bdi dir="ltr">${length} / ${counter.max}</bdi></span>`;
  };
  ui.select = (opts) =>
    html`<select${inputAttrs({ ...opts, value: undefined }, { class: 'select' })}>${opts.options.map((option) => html`<option${attrs({ value: option.value, selected: option.value === opts.value })}>${option.label}</option>`)}</select>`;
  const choiceBody = (option) =>
    html`<span class="choice-body"><span class="choice-label">${option.label}</span>${option.description || option.detailId ? html`<span class="choice-desc"${attrs({ id: option.detailId })}>${option.description || ''}</span>` : ''}</span>`;
  const choice = (type, opts, option) =>
    html`<label class="${cx('choice', option.disabled || opts.disabled ? 'choice--disabled' : '')}"><input${attrs({
      type,
      name: option.name || opts.name,
      value: option.value,
      checked: type === 'radio' ? option.value === opts.value : Boolean(option.checked),
      disabled: option.disabled || opts.disabled,
      'data-input': opts.action,
    })}>${choiceBody(option)}</label>`;
  /**
   * Radio or checkbox options, each a 44 px row with its own edge. An option may carry a description (the
   * "choice card"); detailId gives that line an id so a live preview can fill it. layout: 'row' puts the
   * options side by side from 720 px. disabled works on the group or on one option; error shows under the group.
   */
  const choices = (type) => (opts) =>
    html`<fieldset${attrs({ class: cx('field', opts.error ? 'field--invalid' : ''), id: opts.id, hidden: opts.hidden })}><legend>${opts.legend}</legend><div class="${cx('choices', opts.layout === 'row' ? 'choices--row' : '')}">${opts.options.map((option) => choice(type, opts, option))}</div>${opts.hint ? html`<span class="hint">${opts.hint}</span>` : ''}${opts.error ? html`<span class="error" role="alert">${ui.icon('error')}${opts.error}</span>` : ''}</fieldset>`;
  ui.radioGroup = choices('radio');
  ui.checkboxGroup = choices('checkbox');
  /** One checkbox on its own; `description` adds a second line, `disabled` greys it. */
  ui.checkbox = ({ label, description, name, value, checked, action, disabled }) => choice('checkbox', { action }, { label, description, name, value, checked, disabled });
  /**
   * An on/off switch with its name and note at the start and the state in words at the end.
   * stateText overrides the On / Off word (for "Off for the whole bank"); the runtime does not change the word,
   * so a screen that toggles without re-rendering sets [data-state] itself.
   */
  ui.switch = ({ id, name, label, note, checked, disabled, action, stateText, kept }) =>
    html`<div class="switch-row"><div class="item-body"><strong id="${id}-name">${label}</strong>${note ? html`<span id="${id}-note" class="small muted">${note}</span>` : ''}</div>
      <label class="${cx('switch', disabled ? 'switch--disabled' : '')}"><input${attrs({ type: 'checkbox', role: 'switch', id, name, checked, disabled, 'data-kept': kept, 'aria-labelledby': `${id}-name`, 'aria-describedby': note ? `${id}-note` : undefined, 'data-input': action })}><span class="switch-track" aria-hidden="true"></span><span class="switch-state" data-state>${stateText}</span></label></div>`;
  /** Two or three choices as joined buttons, one pressed (the language switch). The action reads data-arg. */
  ui.segmented = ({ label, value, options, action, disabled }) =>
    html`<div class="segmented" role="group" aria-label="${label}">${options.map((option) => html`<button${attrs({ type: 'button', class: 'segment', 'aria-pressed': String(option.value === value), 'data-action': action, 'data-arg': option.value, disabled, lang: option.lang })}>${option.label}</button>`)}</div>`;
  /** The language switch of the app. It changes the mockup's language and keeps the viewer's toggle in step. */
  ui.languageSwitch = () =>
    ui.segmented({
      label: FB.cat.common('language'),
      value: FB.lang,
      action: 'fb:language',
      options: [
        { value: 'he', label: FB.cat.common('language_he'), lang: 'he' },
        { value: 'en', label: FB.cat.common('language_en'), lang: 'en' },
      ],
    });
  /** A grid of icons to pick one from: each tile is a radio with the icon and its name under it. */
  ui.iconPicker = ({ legend, name, value, options, action }) =>
    html`<fieldset class="field"><legend>${legend}</legend><div class="icon-grid">${options.map((option) => html`<label class="icon-choice"><input${attrs({ type: 'radio', name, value: option.value, checked: option.value === value, 'data-input': action })}>${ui.icon(option.icon || option.value)}<span>${option.label}</span></label>`)}</div></fieldset>`;
  /** Tags side by side that wrap as a group. */
  ui.tags = (tags) => html`<span class="tag-row">${tags}</span>`;
  /** Fields side by side: two columns from 720 px, one below. */
  ui.fieldGrid = (fields) => html`<div class="field-grid">${fields}</div>`;

  // ---- password rules (features/change-password/rules.ts)
  FB.password = {
    /** The rules that apply under a policy, in the order they are shown. */
    rules(policy) {
      const rules = ['min_length'];
      if (policy.require_lower) rules.push('lower');
      if (policy.require_upper) rules.push('upper');
      if (policy.require_digit) rules.push('digit');
      if (policy.require_symbol) rules.push('symbol');
      if (!policy.allow_username) rules.push('contains_username');
      return rules;
    },
    isMet(rule, password, policy, username) {
      switch (rule) {
        case 'min_length':
          return [...password].length >= policy.min_length;
        case 'lower':
          return /[a-z]/.test(password);
        case 'upper':
          return /[A-Z]/.test(password);
        case 'digit':
          return /\d/.test(password);
        case 'symbol':
          return /[\p{P}\p{S}]/u.test(password);
        default:
          return !username || !password.toLowerCase().includes(username.toLowerCase());
      }
    },
    text: (rule, policy) => FB.cat.errors(`rule_${rule}`, rule === 'min_length' ? { count: policy.min_length } : undefined),
  };
  /**
   * The password rules of a policy, one line each with an icon and words.
   * With `password` (a string, may be empty) each rule ticks as it is met: check = met, ring = not yet.
   * Without it the list only states the rules. `failed` (rule names the server refused) marks those lines
   * with a cross. metLabel / unmetLabel are the screen's own "met" / "not met" words, read by screen readers;
   * showWord: true also shows the "not met" word beside a refused rule. title puts the list in a quiet box
   * under that title (dialogs and settings cards).
   */
  ui.passwordRules = ({ policy, password, username, failed, metLabel, unmetLabel, showWord, label, title, id }) => {
    const refused = failed || [];
    const live = typeof password === 'string';
    const list = html`<ul${attrs({ class: 'rules', id: title ? undefined : id, 'aria-label': label || title })}>${FB.password.rules(policy).map((rule) => {
      const bad = refused.includes(rule);
      const met = live && !bad && FB.password.isMet(rule, password, policy, username || '');
      const kind = bad ? 'failed' : met ? 'met' : live ? 'unmet' : 'plain';
      const icon = bad ? 'close' : met ? 'check' : 'ring';
      const word = bad ? unmetLabel : live ? (met ? metLabel : unmetLabel) : '';
      return html`<li class="rule rule--${kind}">${ui.icon(icon)}<span>${FB.password.text(rule, policy)}${word ? html` <span class="${bad && showWord ? 'rule-word' : 'sr-only'}">${word}</span>` : ''}</span></li>`;
    })}</ul>`;
    return title ? html`<div${attrs({ class: 'rules-box', id })}><p class="label">${title}</p>${list}</div>` : list;
  };

  const NOTICE_ICON = { info: 'info', success: 'check', warning: 'warning', error: 'error' };
  ui.notice = ({ tone, title, body, cls }) => {
    const kind = tone || 'info';
    return html`<div class="${cx('notice', `notice--${kind}`, cls)}" role="${kind === 'error' ? 'alert' : 'status'}">${ui.icon(NOTICE_ICON[kind])}<div class="notice-body">${title ? html`<strong class="notice-title">${title}</strong>` : ''}${body ? html`<div>${body}</div>` : ''}</div></div>`;
  };

  /**
   * A modal dialog. Open it from a button with openDialog: id, or render it with open: true (for a state from
   * the viewer). The × button and Escape close it; so does any button with closeDialog: true.
   */
  ui.dialog = ({ id, title, closeLabel, body, footer, open }) =>
    html`<dialog class="dialog" id="${id}" aria-labelledby="${id}-title"${attrs({ 'data-open': open ? '' : undefined })}>
      <div class="dialog-head"><h2 id="${id}-title">${title}</h2>${ui.button({ iconOnly: true, icon: 'close', variant: 'quiet', ariaLabel: closeLabel, closeDialog: true })}</div>
      <div class="dialog-body">${body}</div>
      ${footer ? html`<div class="dialog-foot">${footer}</div>` : ''}
    </dialog>`;

  /**
   * Tabs. An item with `to` is a link (the tab lives in the URL); otherwise give `action` and read data-arg.
   * collapse: true shows a select instead below 720 px (for five or more tabs): give each item `text`, the
   * plain option label, when its label holds markup. Both are rendered; CSS shows one.
   */
  ui.tabs = ({ label, items, current, action, collapse }) => {
    const bar = html`<div class="${cx('tabs', collapse ? 'tabs--collapse' : '')}" role="tablist" aria-label="${label}">${items.map((item) =>
      item.to
        ? html`<a class="tab" role="tab" href="${href(item.to)}" aria-selected="${item.id === current}">${item.label}</a>`
        : html`<button type="button" class="tab" role="tab" aria-selected="${item.id === current}" data-action="${action}" data-arg="${item.id}">${item.label}</button>`,
    )}</div>`;
    if (!collapse) return bar;
    const selectId = nextId('tabs');
    const options = items.map((item) => html`<option${attrs({ value: item.id, selected: item.id === current, 'data-to': item.to })}>${item.text || item.label}</option>`);
    return html`${bar}<div class="field tabs-select"><label class="label" for="${selectId}">${label}</label><select${attrs({ class: 'select', id: selectId, 'data-tab-select': '', 'data-input': action })}>${options}</select></div>`;
  };

  /** A progress bar. goal: true is the amber of a savings goal; done: true turns it green. */
  ui.progress = ({ label, value, max, done, goal }) => {
    const share = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
    return html`<div class="${cx('progress-track', goal ? 'progress--goal' : '', done ? 'progress--done' : '')}" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><span class="progress-fill" style="inline-size:${share}%"></span></div>`;
  };

  /** One square per month of a streak: counted, this month so far, or still to go. */
  ui.streakMarks = ({ months, run, current }) => {
    const t = FB.cat.rewards;
    const marks = Array.from({ length: months }, (_, index) => {
      const n = index + 1;
      if (index < run) return html`<li class="mark mark--counted">${ui.icon('tick')}<span class="sr-only">${t('mark_counted', { n })}</span></li>`;
      if (index === run && current) {
        return current.counts
          ? html`<li class="mark mark--now-counts">${ui.icon('tick')}<span class="sr-only">${t('mark_now_counts', { n })}</span></li>`
          : html`<li class="mark mark--now"><i class="mark-fill" style="block-size:${Math.round(current.share * 100)}%"></i><span class="sr-only">${t('mark_now', { n })}</span></li>`;
      }
      return html`<li class="mark"><span class="sr-only">${t('mark_todo', { n })}</span></li>`;
    });
    return html`<ol class="marks">${marks}</ol>`;
  };

  /**
   * Label and value pairs as ledger lines. An item with total: true is the bold line under a rule.
   * plain: true is for facts that hold words (a note, a name): no leader, the value wraps beside its label.
   */
  ui.defList = ({ items, cls, plain }) =>
    html`<dl class="${cx('dl', plain ? 'dl--plain' : '', cls)}">${items.map((item) => html`<div class="${cx('dl-row', item.total ? 'dl-row--total' : '')}"><dt><span>${item.term}${item.hint ? html`<span class="dl-hint">${item.hint}</span>` : ''}</span></dt><dd>${item.description}</dd></div>`)}</dl>`;

  /**
   * A table from 720 px up and a list of cards below, with every column's data in both.
   * columns: [{ key, header, cell(row), align?: 'end', primary?: true }]; rowAction(row) gives the buttons.
   */
  ui.dataList = ({ caption, columns, rows, rowAction, actionsHeader, empty, headingLevel }) => {
    if (!rows || rows.length === 0) return html`${empty || ''}`;
    const primary = columns.find((column) => column.primary) || columns[0];
    const others = columns.filter((column) => column !== primary);
    const level = headingLevel || 3;
    const end = (column) => (column.align === 'end' ? 'end' : undefined);
    const table = html`<div class="table-wrap"><table class="table"><caption>${caption}</caption>
      <thead><tr>${columns.map((column) => html`<th scope="col"${attrs({ class: end(column) })}>${column.header}</th>`)}${rowAction ? html`<th scope="col"><span class="sr-only">${actionsHeader}</span></th>` : ''}</tr></thead>
      <tbody>${rows.map((row) => html`<tr>${columns.map((column) => html`<td${attrs({ class: end(column) })}>${column.cell(row)}</td>`)}${rowAction ? html`<td><div class="cell-actions">${rowAction(row)}</div></td>` : ''}</tr>`)}</tbody>
    </table></div>`;
    const list = html`<ul class="rows" role="list" aria-label="${caption}">${rows.map((row) => {
      const actions = rowAction ? rowAction(row) : '';
      return html`<li class="row-card"><h${raw(level)} class="row-title">${primary.cell(row)}</h${raw(level)}>
        <dl class="row-pairs">${others.map((column) => html`<div class="row-pair"><dt>${column.header}</dt><dd>${column.cell(row)}</dd></div>`)}</dl>
        ${toHtml(actions) ? html`<div class="row-actions">${actions}</div>` : ''}</li>`;
    })}</ul>`;
    return html`${table}${list}`;
  };

  /** An empty screen or list: the dashed box with an icon. Inside a card that has its own heading use ui.emptyNote. */
  ui.emptyState = ({ title, body, action, icon }) =>
    html`<div class="empty">${ui.icon(icon || 'inbox')}${title ? html`<h2>${title}</h2>` : ''}${body ? html`<p class="secondary">${body}</p>` : ''}${action || ''}</div>`;
  /** Nothing here yet, inside a card or section: a line or two of words, no box and no icon. */
  ui.emptyNote = ({ title, body }) => html`<div class="empty-note">${title ? html`<h3>${title}</h3>` : ''}${body ? html`<p>${body}</p>` : ''}</div>`;
  /** A load error. Try again returns to the default state; retry: false leaves the button out (nothing to retry). */
  ui.errorState = ({ title, detail, retry }) =>
    html`<div class="error-state" role="alert">${ui.icon('error')}<h2>${title}</h2>${detail ? html`<p class="secondary">${detail}</p>` : ''}${retry === false ? '' : ui.button({ label: FB.cat.common('retry'), variant: 'secondary', action: 'fb:retry' })}</div>`;
  ui.loadingState = ({ label } = {}) =>
    html`<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>${label || FB.cat.common('loading')}</span></div>`;

  /** The confirm bar of a form: fixed to the bottom on phones, a plain row of buttons on desktop. */
  ui.confirmBar = (children) => html`<div class="confirm-bar">${children}</div>`;

  /** What a screen shows until its builder replaces it. */
  ui.placeholder = ({ route }) =>
    html`<div class="placeholder"><h2>${FB.t({ he: 'המסך הזה מגיע בשלב הבא', en: 'Screen coming in the next step' })}</h2><p class="secondary">${FB.t({ he: 'הניווט כבר עובד; התוכן של המסך ייבנה בשלב הבא של העיצוב.', en: 'Navigation already works; this screen is built in the next step of the redesign.' })}</p><code>${route}</code></div>`;

  // ---------------------------------------------------------------- chart
  const charts = new Map();
  const DAY_MS = 86400000;
  const dayNumber = (iso) => {
    const [year, month, day] = iso.split('-').map(Number);
    return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
  };
  const isoFromDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
  function niceTicks(low, high, count) {
    const span = Math.max(high - low, 1);
    const rough = span / Math.max(count - 1, 1);
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((candidate) => candidate >= rough) || rough;
    const ticks = [];
    for (let tick = low; tick < high + step - 1e-9; tick += step) ticks.push(Math.round(tick * 100) / 100);
    return ticks;
  }
  function chartPoints(config) {
    const history = config.history || [];
    const lastHistory = history.length ? history[history.length - 1].date : '';
    return [
      ...history.map((point) => ({ ...point, kind: 'history', day: dayNumber(point.date) })),
      ...(config.projection || [])
        .filter((point) => point.date > lastHistory)
        .map((point) => ({ ...point, kind: 'projection', day: dayNumber(point.date) })),
    ];
  }
  const todayDateOf = (config) =>
    (config.projection && config.projection[0] && config.projection[0].date) ||
    (config.history && config.history.length ? config.history[config.history.length - 1].date : '');

  /**
   * The growth chart: solid history, dashed projection, an optional goal line, a readout with earlier and later
   * buttons, and "show as a table". Time runs left to right in both languages.
   * config: { history: [{ date, balance }], projection: [...], goal?, maturesOn?, legend?: { history?, projection? }, description? }
   */
  ui.chart = (config) => {
    const t = FB.cat.chart;
    const id = nextId('chart');
    charts.set(id, { ...config, selected: null });
    const points = chartPoints(config);
    if (points.length === 0) return html``;
    const today = todayDateOf(config);
    const kindOf = (point) => t(point.kind === 'history' ? 'kind_history' : point.date === today ? 'kind_today' : 'kind_projection');
    const historyLabel = config.legend ? config.legend.history : t('legend_history');
    const projectionLabel = config.legend ? config.legend.projection : t('legend_projection');
    return html`<div class="chart" id="${id}" data-chart>
      <ul class="chart-legend">
        ${historyLabel ? html`<li><span class="chart-swatch" aria-hidden="true"></span>${historyLabel}</li>` : ''}
        ${projectionLabel ? html`<li><span class="chart-swatch chart-swatch--dashed" aria-hidden="true"></span>${projectionLabel}</li>` : ''}
      </ul>
      <div class="chart-plot" dir="ltr" role="slider" tabindex="0" aria-label="${t('group_label')}" aria-valuemin="0" aria-valuemax="${points.length - 1}"></div>
      <div class="chart-readout-row">
        <p class="chart-readout" aria-live="polite"></p>
        <div class="chart-stepper" dir="ltr">
          ${ui.button({ iconOnly: true, icon: 'back', variant: 'secondary', ariaLabel: t('earlier'), cls: 'chart-earlier' })}
          ${ui.button({ iconOnly: true, icon: 'forward', variant: 'secondary', ariaLabel: t('later'), cls: 'chart-later' })}
        </div>
      </div>
      <details class="chart-table"><summary>${t('show_table')}</summary>
        <div class="table-wrap"><table class="table"><caption>${t('table_caption')}</caption>
          <thead><tr><th scope="col">${t('column_date')}</th><th scope="col" class="end">${t('column_balance')}</th><th scope="col">${t('column_kind')}</th></tr></thead>
          <tbody>${points.map((point) => html`<tr><td>${ui.num(f.date(point.date))}</td><td class="end">${ui.money(point.balance)}</td><td>${kindOf(point)}</td></tr>`)}</tbody>
        </table></div>
      </details>
    </div>`;
  };

  function drawChart(element) {
    const config = charts.get(element.id);
    if (!config) return;
    const t = FB.cat.chart;
    const plot = element.querySelector('.chart-plot');
    const points = chartPoints(config);
    const lastIndex = points.length - 1;
    const today = todayDateOf(config);
    let todayIndex = 0;
    points.forEach((point, index) => {
      if (point.date <= today) todayIndex = index;
    });

    const width = Math.max(240, Math.floor(plot.getBoundingClientRect().width) || 328);
    const phone = width < 480;
    const height = phone ? 220 : 320;
    const highest = Math.max(0, config.goal || 0, ...points.map((point) => point.balance)) / 100;
    const yTicks = niceTicks(0, highest, phone ? 3 : 5);
    const yTop = yTicks[yTicks.length - 1] || 1;
    const numberFormat = new Intl.NumberFormat(LOCALE[FB.lang], { maximumFractionDigits: 2 });
    const yLabels = yTicks.map((tick) => numberFormat.format(tick));
    const plotStart = Math.max(28, 14 + Math.max(...yLabels.map((label) => label.length)) * 7);
    const plotEnd = Math.max(plotStart + 1, width - 12);
    const plotTop = 26;
    const plotBottom = height - 46;
    const firstDay = points[0].day;
    const maturityDay = config.maturesOn ? dayNumber(config.maturesOn) : points[lastIndex].day;
    const lastDay = Math.max(maturityDay, points[lastIndex].day);
    const xOf = (day) => (lastDay === firstDay ? plotStart : plotStart + ((day - firstDay) / (lastDay - firstDay)) * (plotEnd - plotStart));
    const yOf = (value) => plotBottom - (value / yTop) * (plotBottom - plotTop);
    const xs = points.map((point) => xOf(point.day));
    const ys = points.map((point) => yOf(point.balance / 100));
    const path = (indexes) => indexes.map((index, n) => `${n === 0 ? 'M' : 'L'}${xs[index].toFixed(1)},${ys[index].toFixed(1)}`).join(' ');
    const historyIndexes = points.flatMap((point, index) => (point.kind === 'history' ? [index] : []));
    const lastHistoryIndex = historyIndexes.length ? historyIndexes[historyIndexes.length - 1] : 0;
    const projectionIndexes = points.flatMap((point, index) => (point.kind === 'projection' || index === lastHistoryIndex ? [index] : []));
    const hasProjection = points.some((point) => point.kind === 'projection');
    const historyPath = path(historyIndexes);
    const area =
      historyIndexes.length > 1
        ? `${historyPath} L${xs[lastHistoryIndex].toFixed(1)},${plotBottom} L${xs[historyIndexes[0]].toFixed(1)},${plotBottom} Z`
        : '';

    const tickCount = lastDay === firstDay ? 1 : phone ? 3 : 5;
    const timeTicks = Array.from({ length: tickCount }, (_, index) => ({
      day: tickCount === 1 ? firstDay : Math.round(firstDay + ((lastDay - firstDay) * index) / (tickCount - 1)),
      anchor: index === 0 ? 'start' : index === tickCount - 1 ? 'end' : 'middle',
    }));
    const todayX = xs[todayIndex];
    const showEnds = lastDay > points[todayIndex].day;
    const endsWidth = t('axis_ends').s.length * 7 + 12;
    const collides = showEnds && plotEnd - todayX < endsWidth + 40;
    const todayLabelX = collides ? plotEnd - endsWidth : todayX;
    const todayAnchor = collides ? 'end' : todayX - plotStart < 30 ? 'start' : plotEnd - todayX < 30 ? 'end' : 'middle';
    const goalY = config.goal === undefined || config.goal === null ? null : yOf(config.goal / 100);
    const selected = config.selected;
    const current = points[selected === null ? todayIndex : selected];

    let svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t('title').s)}. ${esc(config.description || t('description').s)}">`;
    yTicks.forEach((tick, index) => {
      const y = yOf(tick);
      svg += `<line class="chart-grid" x1="${plotStart}" x2="${plotEnd}" y1="${y}" y2="${y}"/><text class="chart-text" x="${plotStart - 6}" y="${y + 4}" text-anchor="end">${esc(yLabels[index])}</text>`;
    });
    svg += `<line class="chart-axis" x1="${plotStart}" x2="${plotEnd}" y1="${plotBottom}" y2="${plotBottom}"/>`;
    timeTicks.forEach(({ day, anchor }) => {
      svg += `<text class="chart-text" x="${xOf(day)}" y="${plotBottom + 18}" text-anchor="${anchor}">${esc(f.date(isoFromDay(day), 'month'))}</text>`;
    });
    svg += `<text class="chart-text" x="${todayLabelX}" y="${plotBottom + 36}" text-anchor="${todayAnchor}">${t('axis_today')}</text>`;
    if (showEnds) svg += `<text class="chart-text" x="${plotEnd}" y="${plotBottom + 36}" text-anchor="end">${t('axis_ends')}</text>`;
    if (goalY !== null) {
      const rtl = FB.lang === 'he';
      svg += `<line class="chart-goal" x1="${plotStart}" x2="${plotEnd}" y1="${goalY}" y2="${goalY}" stroke-dasharray="2 4"/><text class="chart-text chart-goal-label" x="${plotEnd}" y="${goalY - 6}" direction="${rtl ? 'rtl' : 'ltr'}" text-anchor="${rtl ? 'start' : 'end'}">${t('goal')} ${esc(f.money(config.goal))}</text>`;
    }
    if (area) svg += `<path class="chart-area" d="${area}"/>`;
    if (hasProjection) svg += `<path class="chart-projection" d="${path(projectionIndexes)}" stroke-dasharray="8 6"/>`;
    if (historyIndexes.length) svg += `<path class="chart-history" d="${historyPath}"/>`;
    if (historyIndexes.length <= 40) historyIndexes.forEach((index) => (svg += `<circle class="chart-dot" cx="${xs[index]}" cy="${ys[index]}" r="3"/>`));
    if (points[todayIndex].kind === 'history' || points[todayIndex].date === today) svg += `<circle class="chart-today" cx="${xs[todayIndex]}" cy="${ys[todayIndex]}" r="5"/>`;
    if (selected !== null) {
      svg += `<line class="chart-guide" x1="${xs[selected]}" x2="${xs[selected]}" y1="${plotTop}" y2="${plotBottom}"/><circle class="chart-selected" cx="${xs[selected]}" cy="${ys[selected]}" r="6"/>`;
    }
    svg += '</svg>';
    plot.innerHTML = svg;

    const kind = t(current.kind === 'history' ? 'kind_history' : current.date === today ? 'kind_today' : 'kind_projection');
    const readout =
      selected === null
        ? t('readout_today', { date: ui.num(f.date(current.date)), amount: ui.money(current.balance) })
        : t('readout_selected', { date: ui.num(f.date(current.date)), amount: ui.money(current.balance), kind });
    element.querySelector('.chart-readout').innerHTML = readout.s;
    const position = selected === null ? todayIndex : selected;
    plot.setAttribute('aria-valuenow', String(position));
    plot.setAttribute('aria-valuetext', element.querySelector('.chart-readout').textContent);
    element.querySelector('.chart-earlier').disabled = position <= 0;
    element.querySelector('.chart-later').disabled = position >= lastIndex;

    const select = (index) => {
      config.selected = Math.min(lastIndex, Math.max(0, index));
      drawChart(element);
    };
    const selectAt = (clientX) => {
      const x = Math.min(Math.max(clientX - plot.getBoundingClientRect().x, plotStart), plotEnd);
      const day = firstDay + ((x - plotStart) / Math.max(plotEnd - plotStart, 1)) * (lastDay - firstDay);
      let nearest = 0;
      points.forEach((point, index) => {
        if (Math.abs(point.day - day) < Math.abs(points[nearest].day - day)) nearest = index;
      });
      select(nearest);
    };
    plot.onpointerdown = (event) => {
      config.pressed = true;
      selectAt(event.clientX);
    };
    plot.onpointermove = (event) => {
      if (config.pressed) selectAt(event.clientX);
    };
    plot.onpointerup = plot.onpointercancel = plot.onpointerleave = () => {
      config.pressed = false;
    };
    plot.onkeydown = (event) => {
      const moves = { ArrowLeft: position - 1, ArrowRight: position + 1, Home: 0, End: lastIndex };
      if (!(event.key in moves)) return;
      event.preventDefault();
      select(moves[event.key]);
    };
    element.querySelector('.chart-earlier').onclick = () => select(position - 1);
    element.querySelector('.chart-later').onclick = () => select(position + 1);
  }

  // ---------------------------------------------------------------- registry
  const screens = [];
  /**
   * registerScreen({ id, route, role, title: { he, en }, states?, formPage?, bare?, entries?, render(ctx), actions?, mount? })
   * Registering an id again replaces the earlier screen, which is how a real screen takes over its placeholder.
   */
  FB.registerScreen = function registerScreen(def) {
    const segments = def.route.split('/').filter(Boolean);
    const screen = {
      states: [],
      actions: {},
      ...def,
      segments,
      weight: segments.filter((segment) => !segment.startsWith(':')).length * 10 + segments.length,
    };
    screen.states = [{ id: 'default', label: { he: 'רגיל', en: 'Default' } }, ...(def.states || [])].map((state) =>
      typeof state === 'string' ? { id: state, label: { he: state, en: state } } : state,
    );
    const existing = screens.findIndex((other) => other.id === def.id);
    if (existing >= 0) screens[existing] = screen;
    else screens.push(screen);
  };
  FB.screens = screens;

  function matchScreen(path) {
    const parts = path.split('/').filter(Boolean);
    const candidates = screens
      .filter((screen) => screen.route !== '*' && screen.segments.length === parts.length)
      .sort((a, b) => b.weight - a.weight);
    for (const screen of candidates) {
      const params = {};
      const ok = screen.segments.every((segment, index) => {
        if (segment.startsWith(':')) {
          params[segment.slice(1)] = decodeURIComponent(parts[index]);
          return true;
        }
        return segment === parts[index];
      });
      if (ok) return { screen, params };
    }
    return { screen: screens.find((screen) => screen.route === '*'), params: {} };
  }

  /** The concrete path a screen is shown at in the viewer's picker: `path`, or the route with every id as 1. */
  const samplePath = (screen) => screen.path || (screen.route === '*' ? '/no-such-page' : screen.route.replace(/:\w+/g, '1'));

  // ---------------------------------------------------------------- session and navigation
  const NAV = {
    kid: [
      { name: 'home', to: '/', label: 'nav_home', icon: 'home' },
      { name: 'rewards', to: '/rewards', label: 'nav_rewards', icon: 'rewards' },
      { name: 'account', to: '/account', label: 'nav_account', icon: 'account' },
    ],
    parent: [
      { name: 'overview', to: '/parent', label: 'nav_overview', icon: 'overview' },
      { name: 'plan-types', to: '/parent/plan-types', label: 'nav_plan_types', icon: 'plan-types' },
      { name: 'liability', to: '/parent/liability', label: 'nav_liability', icon: 'liability' },
      { name: 'people', to: '/parent/people', label: 'nav_people', icon: 'people' },
      { name: 'security', to: '/parent/security', label: 'nav_security', icon: 'security' },
      { name: 'rewards', to: '/parent/rewards', label: 'nav_rewards', icon: 'rewards' },
      { name: 'account', to: '/account', label: 'nav_account', icon: 'account' },
    ],
  };
  const SECTION_PREFIXES = {
    home: ['/plans/'],
    account: ['/change-password'],
    overview: ['/parent/kids/', '/parent/plans/', '/parent/open-plan', '/parent/requests/'],
  };
  function isNavCurrent(item, path) {
    if (path === item.to) return true;
    if ((SECTION_PREFIXES[item.name] || []).some((prefix) => path.startsWith(prefix))) return true;
    return item.to !== '/' && item.to !== '/parent' && path.startsWith(`${item.to}/`);
  }

  const BAR_CAPACITY = 4;
  const BAR_ITEMS_WITH_MORE = 3;
  let role = 'kid';
  let sheetOpen = false;
  let flash = null;
  let current = null; // { screen, path, query, params, state, ui }

  function navLinks(items, path) {
    const t = FB.cat.app;
    return items.map(
      (item) =>
        html`<li><a class="nav-link" href="${href(item.to)}"${attrs({ 'aria-current': isNavCurrent(item, path) ? 'page' : undefined })}>${ui.icon(item.icon)}<span>${t(item.label)}</span></a></li>`,
    );
  }

  function shell(screen, path, body) {
    const t = FB.cat.app;
    const brand = html`<span class="brand"><span class="brand-mark" aria-hidden="true">₪</span><span>${t('app_name')}</span></span>`;
    const notice = flash ? ui.notice({ tone: 'success', body: flash, cls: 'flash' }) : '';
    if (screen.bare) {
      return html`<div class="shell shell--bare"><div class="shell-body"><header class="topbar">${brand}</header><main id="main" tabindex="-1" class="main main--bare">${notice}${body}</main></div></div>`;
    }
    const me = FB.data.me[role];
    const items = NAV[role];
    const hasMore = items.length > BAR_CAPACITY;
    const barItems = hasMore ? items.slice(0, BAR_ITEMS_WITH_MORE) : items;
    const moreItems = hasMore ? items.slice(BAR_ITEMS_WITH_MORE) : [];
    const moreCurrent = moreItems.some((item) => isNavCurrent(item, path));
    return html`<div class="${cx('shell', screen.formPage ? 'shell--form' : '')}">
      <button type="button" class="skip" data-skip>${t('skip_to_content')}</button>
      <aside class="sidebar">${brand}
        <nav aria-label="${t('main_navigation')}"><ul class="nav-list">${navLinks(items, path)}</ul></nav>
        <div class="sidebar-who">${t('signed_in_as')} ${ui.userText(me.display_name)}</div>
      </aside>
      <div class="shell-body">
        <header class="topbar">${brand}<span class="topbar-who">${ui.userText(me.display_name)}</span></header>
        <main id="main" tabindex="-1" class="${cx('main', screen.formPage ? 'main--form' : '')}">${notice}${body}</main>
      </div>
      <nav class="bottom-bar" aria-label="${t('main_navigation')}">
        <ul class="nav-list">${navLinks(barItems, path)}${
          hasMore
            ? html`<li><button type="button" class="more-button nav-link" data-more aria-expanded="${sheetOpen}" aria-controls="more-sheet"${attrs({ 'aria-current': moreCurrent ? 'true' : undefined })}>${ui.icon('more')}<span>${t('more')}</span></button></li>`
            : ''
        }</ul>
        ${hasMore && sheetOpen ? html`<ul id="more-sheet" class="sheet" aria-label="${t('more_menu')}">${navLinks(moreItems, path)}</ul>` : ''}
      </nav>
    </div>`;
  }

  const appElement = () => document.getElementById('app');

  function parseHash() {
    const text = window.location.hash.replace(/^#/, '') || '/';
    const [path, queryText] = text.split('?');
    return { path: path || '/', query: Object.fromEntries(new URLSearchParams(queryText || '')), full: text };
  }

  function makeContext() {
    return {
      lang: FB.lang,
      t: FB.t,
      f,
      ui,
      html,
      data: FB.data,
      paths: FB.paths,
      role,
      params: current.params,
      query: current.query,
      path: current.path,
      state: current.state,
      /** Values that live while this screen is open: read ctx.local.x, change them with ctx.set({ x }). */
      local: current.local,
      set(patch) {
        Object.assign(current.local, patch);
        render(true);
      },
      rerender: () => render(true),
      /** Replace the inside of one element (a preview, a result) without touching the inputs around it. */
      patch(selector, content) {
        const target = appElement().querySelector(selector);
        if (!target) return;
        target.innerHTML = toHtml(content);
        hydrate(target);
      },
      /** Go to an app path; `flash` is the success notice the next screen shows. */
      go(to, options) {
        navigate(to, options && options.flash);
      },
    };
  }

  function navigate(to, message) {
    flash = message || null;
    flashPending = Boolean(message);
    if (window.location.hash === href(to)) route();
    else window.location.hash = to;
  }
  let flashPending = false;

  function hydrate(root) {
    root.querySelectorAll('[data-chart]').forEach(drawChart);
    root.querySelectorAll('dialog[data-open]').forEach((dialog) => {
      // A dialog a state opened stays closed once the person closed it, until the state or the screen changes.
      if (!dialog.open && !current.dismissed.includes(dialog.id)) dialog.showModal();
    });
  }

  function render(keepScroll) {
    const { screen } = current;
    const scroll = window.scrollY;
    const ctx = makeContext();
    document.title = FB.t(screen.title).s.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
    appElement().innerHTML = shell(screen, current.path, screen.render(ctx)).s;
    hydrate(appElement());
    if (screen.mount) screen.mount(ctx, appElement());
    if (keepScroll) window.scrollTo(0, scroll);
    announce();
  }

  function route() {
    const { path, query, full } = parseHash();
    const { screen, params } = matchScreen(path);
    if (screen.role === 'kid' || screen.role === 'parent') role = screen.role;
    else if (query.as === 'kid' || query.as === 'parent') role = query.as;
    const sameScreen = current && current.screen.id === screen.id;
    let state = 'default';
    if (!current) {
      const wanted = search.get('state');
      if (screen.states.some((entry) => entry.id === wanted)) state = wanted;
    }
    if (!flashPending) flash = null;
    flashPending = false;
    sheetOpen = false;
    current = { screen, path, query, params, full, state, local: sameScreen && current.path === path ? current.local : {}, dismissed: [] };
    render(false);
    window.scrollTo(0, 0);
  }

  /** Tell the viewer (index.html) where the app is, so its pickers and URL stay in step. */
  /** Every screen as the viewer lists it: one entry per sample path, with the screen's states. */
  FB.screenList = () =>
    screens.flatMap((screen) =>
      (screen.entries || [{ path: samplePath(screen), label: screen.title }]).map((entry) => ({
        id: screen.id,
        group: entry.group || (screen.role === 'kid' || screen.role === 'parent' ? screen.role : 'auth'),
        path: entry.path,
        label: entry.label || screen.title,
        states: screen.states.map((state) => state.id),
      })),
    );
  function announce() {
    if (window.parent === window) return;
    window.parent.postMessage(
      {
        type: 'fb:screen',
        id: current.screen.id,
        path: current.full,
        state: current.state,
        states: current.screen.states.map((state) => ({ id: state.id, label: state.label })),
        screens: FB.screenList(),
      },
      '*',
    );
  }

  function setState(state) {
    if (!current || !current.screen.states.some((entry) => entry.id === state)) return;
    current.state = state;
    current.local = {};
    current.dismissed = [];
    flash = null;
    render(false);
  }

  // ---------------------------------------------------------------- events
  function closest(event, selector) {
    return event.target instanceof Element ? event.target.closest(selector) : null;
  }

  /** Switch the mockup's language: through the viewer when it is there (so its toggle follows), else by reloading. */
  FB.setLanguage = (lang) => {
    if (lang === FB.lang) return;
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'fb:language', lang }, '*');
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    window.location.href = url.toString();
  };
  function runAction(name, element, event) {
    if (name === 'fb:retry') return setState('default');
    if (name === 'fb:language') return FB.setLanguage(element.getAttribute('data-arg'));
    const action = current.screen.actions[name];
    if (!action) return console.warn(`No action "${name}" on screen ${current.screen.id}`);
    return action(makeContext(), element, event);
  }

  document.addEventListener('click', (event) => {
    const disabled = closest(event, '[aria-disabled="true"]');
    if (disabled) return event.preventDefault();

    if (closest(event, '[data-skip]')) {
      document.getElementById('main').focus();
      return undefined;
    }
    const more = closest(event, '[data-more]');
    if (more) {
      sheetOpen = !sheetOpen;
      render(true);
      const button = document.querySelector('[data-more]');
      if (button) button.focus();
      return undefined;
    }
    if (sheetOpen && !closest(event, '.bottom-bar')) {
      sheetOpen = false;
      render(true);
    }

    const toggle = closest(event, '[data-password-toggle]');
    if (toggle) {
      const input = toggle.parentElement.querySelector('input');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      toggle.textContent = FB.cat.common(showing ? 'show_password' : 'hide_password').s;
      return undefined;
    }
    const closer = closest(event, '[data-close-dialog]');
    if (closer) {
      const dialog = closer.closest('dialog');
      if (dialog) dialog.close();
    }
    const opener = closest(event, '[data-open-dialog]');
    if (opener) {
      const dialog = document.getElementById(opener.getAttribute('data-open-dialog'));
      if (dialog && !dialog.open) dialog.showModal();
    }
    const actor = closest(event, '[data-action]');
    if (actor && actor.tagName !== 'FORM') runAction(actor.getAttribute('data-action'), actor, event);

    const goer = closest(event, 'button[data-go]');
    if (goer) navigate(goer.getAttribute('data-go'), goer.getAttribute('data-flash'));
    const flasher = closest(event, 'a[data-flash]');
    if (flasher) {
      flash = flasher.getAttribute('data-flash');
      flashPending = true;
    }
    return undefined;
  });

  document.addEventListener('submit', (event) => {
    const form = event.target;
    event.preventDefault();
    if (form.hasAttribute('data-action')) runAction(form.getAttribute('data-action'), form, event);
    else if (form.hasAttribute('data-go')) navigate(form.getAttribute('data-go'), form.getAttribute('data-flash'));
  });

  const onInput = (event) => {
    const counted = closest(event, '[data-counter-max]');
    if (counted) {
      const counter = counted.parentElement.querySelector(':scope > .counter');
      const max = Number(counted.getAttribute('data-counter-max'));
      const length = [...counted.value].length;
      if (counter) {
        counter.hidden = length <= Number(counted.getAttribute('data-counter-from') || 0) && length <= max;
        counter.classList.toggle('counter--over', length > max);
        counter.firstElementChild.textContent = `${length} / ${max}`;
      }
    }
    const tabSelect = closest(event, '[data-tab-select]');
    if (tabSelect) {
      const to = tabSelect.selectedOptions[0].getAttribute('data-to');
      if (to) return navigate(to);
    }
    const input = closest(event, '[data-input]');
    if (input) runAction(input.getAttribute('data-input'), input, event);
    return undefined;
  };
  document.addEventListener('input', onInput);

  document.addEventListener(
    'close',
    (event) => {
      const dialog = event.target;
      // Only a dialog that a viewer state opened: without this, the next re-render would open it again.
      if (current && current.state !== 'default' && dialog.tagName === 'DIALOG' && dialog.hasAttribute('data-open') && dialog.id && !current.dismissed.includes(dialog.id)) current.dismissed.push(dialog.id);
    },
    true,
  );
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sheetOpen) {
      sheetOpen = false;
      render(true);
      const button = document.querySelector('[data-more]');
      if (button) button.focus();
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => document.querySelectorAll('[data-chart]').forEach(drawChart), 100);
  });

  window.addEventListener('message', (event) => {
    const message = event.data || {};
    if (message.type === 'fb:state') setState(message.state);
    if (message.type === 'fb:go') navigate(message.path);
  });

  // ---------------------------------------------------------------- start
  /** Called by screens/manifest.js with the screen files, in order; the app starts when all have run. */
  FB.loadScreens = function loadScreens(files) {
    const next = (index) => {
      if (index >= files.length) {
        window.addEventListener('hashchange', route);
        route();
        return;
      }
      const script = document.createElement('script');
      script.src = `screens/${files[index]}`;
      script.onload = () => next(index + 1);
      script.onerror = () => {
        console.warn(`Screen file not found: ${files[index]}`);
        next(index + 1);
      };
      document.body.appendChild(script);
    };
    next(0);
  };
})();
