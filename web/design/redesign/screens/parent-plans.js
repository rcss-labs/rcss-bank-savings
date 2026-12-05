/*
  Parent plan set-up: parent-kid, parent-open-plan, parent-plan-types, parent-plan-type-new, parent-plan-type.
  Each FB.registerScreen call with one of these ids replaces the placeholder. Rules: DIRECTION.md, "Rules for screen builders".
  Copy is verbatim from web/src/features/parent-kid, parent-open-plan and parent-plan-types (messages.ts) and lib/i18n/terms.ts.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const data = () => FB.data;
  const tCommon = FB.cat.common;
  const tErrors = FB.cat.errors;

  const LOADING = { id: 'loading', label: { he: 'טוען', en: 'Loading' } };
  const ERROR = { id: 'error', label: { he: 'שגיאת טעינה', en: 'Load error' } };

  // ================================================================ Sample data of this file
  const LONG_TYPE_NAME = 'Long-term locked deposit for the big things we save up for over two years';
  FB.data.planTypes = [
    {
      id: 1, name: 'חיסכון דמי כיס', description: 'לדמי כיס שנחסכים כל חודש, עם משיכה מוקדמת בקנס קטן.', offered: true,
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: false,
      bonus_rate_bp: 300, bonus_months: 0, base_rate_bp: 300, term_months: 12,
      monthly_cap_agorot: 10000, total_cap_agorot: null, withdrawal_rule: 'penalty', penalty_months: 1, tax_rate_bp: 0, is_goal: false,
    },
    {
      id: 2, name: 'Flexible pocket money', description: '', offered: true,
      accepts_pocket_money: true, accepts_external: false, accepts_rollover: false,
      bonus_rate_bp: 250, bonus_months: 0, base_rate_bp: 250, term_months: 12,
      monthly_cap_agorot: null, total_cap_agorot: null, withdrawal_rule: 'free', penalty_months: 0, tax_rate_bp: 0, is_goal: false,
    },
    {
      id: 3, name: 'תוכנית יעד', description: 'Saving up for something specific, with a bonus rate at the start.', offered: true,
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: true,
      bonus_rate_bp: 500, bonus_months: 3, base_rate_bp: 200, term_months: 12,
      monthly_cap_agorot: 15000, total_cap_agorot: 60000, withdrawal_rule: 'locked', penalty_months: 0, tax_rate_bp: 1500, is_goal: true,
    },
    {
      id: 4, name: LONG_TYPE_NAME, description: '', offered: false,
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: false,
      bonus_rate_bp: 400, bonus_months: 0, base_rate_bp: 400, term_months: 24,
      monthly_cap_agorot: null, total_cap_agorot: 120000, withdrawal_rule: 'penalty', penalty_months: 2, tax_rate_bp: 0, is_goal: false,
    },
  ];
  const planTypeOf = (id) => data().planTypes.find((type) => type.id === Number(id));
  const KID_SETTINGS = { 3: { language: 'he', pocket: 5000, minimum: 4000, active: true }, 4: { language: 'en', pocket: 12000, minimum: 10000, active: true } };
  const CLOSED_PLANS = { 3: [{ id: 9, name: 'Summer 2025 savings', matures_on: '2026-08-31' }, { id: 10, name: 'חיסכון ליום ההולדת', matures_on: '2026-03-01' }], 4: [] };
  const KID_POLICY = { min_length: 8, rules: ['min_length', 'lower', 'digit', 'contains_username'] };

  const num = (text) => {
    const clean = String(text === undefined || text === null ? '' : text).trim().replace(',', '.');
    return clean !== '' && !Number.isNaN(Number(clean)) ? Number(clean) : null;
  };
  const dash = html`<span class="muted" aria-hidden="true">–</span>`;

  // ================================================================ Shared terms (lib/i18n/terms.ts) and plan types (parent-plan-types/messages.ts)
  const tT = FB.messages({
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
      hint_bonus_rate_bp: 'הריבית השנתית בחודשים הראשונים של התוכנית.',
      hint_bonus_months: 'כמה חודשים הריבית המוגדלת נמשכת.',
      hint_base_rate_bp: 'הריבית השנתית אחרי שתקופת הבונוס נגמרת.',
      hint_term_months: 'אחרי כמה זמן התוכנית מסתיימת.',
      hint_penalty_months: 'כמה חודשי ריבית אחרונים מפסידים במשיכה מוקדמת.',
      hint_tax_rate_bp: 'החלק מהרווח שנגבה כמס כשמוציאים כסף.',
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
      hint_bonus_rate_bp: 'The yearly rate during the first months of the plan.',
      hint_bonus_months: 'How long the higher rate lasts.',
      hint_base_rate_bp: 'The yearly rate once the bonus period is over.',
      hint_term_months: 'How long until the plan ends.',
      hint_penalty_months: 'How many of the latest months of interest are lost when leaving early.',
      hint_tax_rate_bp: 'The share of the profit taken as tax when money is paid out.',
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
      sentence_penalty: {
        one: 'Leaving early costs the last month of interest',
        other: 'Leaving early costs the last {count} months of interest',
      },
      sentence_tax: 'Tax of {rate} on profit',
      sentence_no_tax: 'No tax',
    },
  });

  const tTypes = FB.messages({
    he: {
      title_list: 'סוגי תוכניות',
      title_new: 'סוג תוכנית חדש',
      title_edit: 'עריכת סוג תוכנית',
      list_hint: 'שינוי בסוג לא משנה תוכניות קיימות.',
      new_button: 'סוג חדש',
      back_to_list: 'חזרה לסוגי תוכניות',
      load_failed: 'לא הצלחנו לטעון את סוגי התוכניות',
      list_caption: 'סוגי התוכניות',
      empty_title: 'עדיין אין סוגי תוכניות',
      empty_hint: 'אפשר להתחיל בסוג חדש.',
      col_name: 'שם',
      col_rates: 'ריבית ותקופה',
      col_limits: 'תקרות',
      col_withdrawal: 'משיכה מוקדמת ומס',
      col_status: 'סוג ומצב',
      actions_header: 'פעולות',
      rates_bonus: {
        one: '{rate} לחודש הראשון, ואחר כך {base}',
        two: '{rate} לחודשיים הראשונים, ואחר כך {base}',
        other: '{rate} ל־{count} החודשים הראשונים, ואחר כך {base}',
      },
      rates_flat: '{rate}',
      limit_monthly: 'חודשית',
      limit_total: 'כוללת',
      no_monthly_cap_line: 'ללא תקרה חודשית',
      no_total_cap_line: 'ללא תקרה כוללת',
      penalty_short: {
        one: 'קנס: חודש ריבית',
        two: 'קנס: חודשיים של ריבית',
        other: 'קנס: {count} חודשי ריבית',
      },
      kind_goal: 'עם מטרה',
      kind_long_term: 'ארוכת טווח',
      offered: 'מוצע',
      not_offered: 'לא מוצע',
      edit: 'עריכה',
      edit_named: 'עריכה: {name}',
      stop_offering: 'הפסקת הצעה',
      stop_offering_named: 'הפסקת הצעה: {name}',
      offer_again: 'הצעה מחדש',
      offer_again_named: 'הצעה מחדש: {name}',
      stop_title: 'להפסיק להציע את {name}?',
      stop_body: 'תוכניות שכבר נפתחו לא ישתנו. אי אפשר יהיה לפתוח תוכניות חדשות מהסוג הזה עד שיוצע שוב.',
      offer_title: 'להציע שוב את {name}?',
      offer_body: 'תוכניות שכבר נפתחו לא ישתנו. אפשר יהיה לפתוח מהסוג הזה תוכניות חדשות.',
      close: 'סגירה',
      edit_notice: 'שינויים חלים רק על תוכניות שייפתחו מעכשיו. תוכניות קיימות לא משתנות.',
      name_label: 'שם',
      description_label: 'תיאור',
      name_required: 'צריך להזין שם.',
      name_too_long: 'השם יכול להכיל בין תו אחד ל־100 תווים.',
      description_too_long: 'התיאור יכול להכיל עד 1000 תווים.',
      hint_monthly_cap: 'הסכום המרבי שאפשר להפקיד בכל חודש.',
      hint_total_cap: 'הסכום המרבי שאפשר להפקיד בתוכנית בסך הכול.',
      save: 'שמירה',
      saving: 'שומרים…',
      created: 'סוג התוכנית נוצר.',
      saved: 'סוג התוכנית נשמר.',
      offered_label: 'מוצעת לתוכניות חדשות',
      sources_legend: 'מקורות הפקדה מותרים',
      rates_hint: 'הריבית שנתית, והיא מצטברת מדי חודש.',
      no_monthly_cap: 'ללא תקרה חודשית',
      no_total_cap: 'ללא תקרה כוללת',
      kind_legend: 'אופי התוכנית',
      kind_goal_description: 'חוסכים למטרה מסוימת, עם סכום יעד.',
      kind_long_term_description: 'חיסכון ארוך טווח, בלי מטרה מוגדרת.',
      error_required: 'צריך למלא ערך.',
      error_not_a_number: 'צריך להזין מספר תקין.',
      error_sources_required: 'צריך לבחור לפחות מקור הפקדה אחד.',
      error_rate_range: 'הריבית צריכה להיות בין 0% ל־1000%.',
      error_tax_range: 'המס צריך להיות בין 0% ל־100%.',
      error_term_range: 'התקופה צריכה להיות בין חודש אחד ל־240 חודשים.',
      error_bonus_range: 'חודשי הבונוס לא יכולים להיות יותר מתקופת התוכנית.',
      error_cap_range: 'צריך להזין סכום גדול מאפס, עד 100,000,000.',
      error_cap_exceeds_total: 'התקרה החודשית לא יכולה להיות גדולה מהתקרה הכוללת.',
      error_penalty_range: 'הקנס צריך להיות בין חודש אחד לתקופת התוכנית.',
    },
    en: {
      title_list: 'Plan types',
      title_new: 'New plan type',
      title_edit: 'Edit plan type',
      list_hint: 'Changing a type never changes plans that already exist.',
      new_button: 'New plan type',
      back_to_list: 'Back to Plan types',
      load_failed: 'We could not load the plan types',
      list_caption: 'Plan types',
      empty_title: 'There are no plan types yet',
      empty_hint: 'Start with a new plan type.',
      col_name: 'Name',
      col_rates: 'Rates and term',
      col_limits: 'Caps',
      col_withdrawal: 'Early withdrawal and tax',
      col_status: 'Kind and status',
      actions_header: 'Actions',
      rates_bonus: {
        one: '{rate} for the first month, then {base}',
        other: '{rate} for {count} months, then {base}',
      },
      rates_flat: '{rate}',
      limit_monthly: 'Monthly',
      limit_total: 'Total',
      no_monthly_cap_line: 'Monthly: no cap',
      no_total_cap_line: 'Total: no cap',
      penalty_short: {
        one: 'Penalty: 1 month of interest',
        other: 'Penalty: {count} months of interest',
      },
      kind_goal: 'Goal',
      kind_long_term: 'Long-term',
      offered: 'Offered',
      not_offered: 'Not offered',
      edit: 'Edit',
      edit_named: 'Edit: {name}',
      stop_offering: 'Stop offering',
      stop_offering_named: 'Stop offering: {name}',
      offer_again: 'Offer again',
      offer_again_named: 'Offer again: {name}',
      stop_title: 'Stop offering {name}?',
      stop_body: 'Plans that are already open are not affected. No new plans can be opened with this type until it is offered again.',
      offer_title: 'Offer {name} again?',
      offer_body: 'Plans that are already open are not affected. New plans can be opened with this type.',
      close: 'Close',
      edit_notice: 'Changes apply only to plans opened from now on. Existing plans are not changed.',
      name_label: 'Name',
      description_label: 'Description',
      name_required: 'Enter a name.',
      name_too_long: 'The name must be 1 to 100 characters.',
      description_too_long: 'The description can be at most 1000 characters.',
      hint_monthly_cap: 'The most that can be deposited each month.',
      hint_total_cap: 'The most that can be deposited in total.',
      save: 'Save',
      saving: 'Saving…',
      created: 'The plan type was created.',
      saved: 'The plan type was saved.',
      offered_label: 'Offered for new plans',
      sources_legend: 'Accepted deposit sources',
      rates_hint: 'Rates are yearly and compound monthly.',
      no_monthly_cap: 'No monthly cap',
      no_total_cap: 'No total cap',
      kind_legend: 'Kind of plan',
      kind_goal_description: 'Saving towards something specific, with a target amount.',
      kind_long_term_description: 'Long-term saving with no set target.',
      error_required: 'Enter a value.',
      error_not_a_number: 'Enter a valid number.',
      error_sources_required: 'Choose at least one deposit source.',
      error_rate_range: 'The rate must be between 0% and 1000%.',
      error_tax_range: 'The tax must be between 0% and 100%.',
      error_term_range: 'The term must be between 1 and 240 months.',
      error_bonus_range: 'Bonus months cannot be more than the term.',
      error_cap_range: 'Enter an amount above zero, up to 100,000,000.',
      error_cap_exceeds_total: 'The monthly cap cannot be higher than the total cap.',
      error_penalty_range: 'The penalty must be between 1 month and the term.',
    },
  });

  // ================================================================ The terms form, shared by Open a plan and the plan type form
  const TERM_KEYS = ['accepts', 'bonus_rate', 'bonus_months', 'base_rate', 'term', 'monthly_cap', 'monthly_none', 'total_cap', 'total_none', 'rule', 'penalty_months', 'tax', 'kind'];
  const percentText = (bp) => String(bp / 100);
  const moneyText = (agorot) => (agorot === null ? '' : String(agorot / 100));

  /** The form values a plan type starts a form with (termsToDraft). */
  function draftOf(type) {
    return {
      accepts: [type.accepts_pocket_money && 'pocket_money', type.accepts_external && 'external', type.accepts_rollover && 'rollover'].filter(Boolean),
      bonus_rate: percentText(type.bonus_rate_bp),
      bonus_months: String(type.bonus_months),
      base_rate: percentText(type.base_rate_bp),
      term: String(type.term_months),
      monthly_cap: moneyText(type.monthly_cap_agorot),
      monthly_none: type.monthly_cap_agorot === null,
      total_cap: moneyText(type.total_cap_agorot),
      total_none: type.total_cap_agorot === null,
      rule: type.withdrawal_rule,
      penalty_months: type.withdrawal_rule === 'penalty' ? String(type.penalty_months) : '',
      tax: percentText(type.tax_rate_bp),
      kind: type.is_goal ? 'goal' : 'long_term',
    };
  }
  /** What a new plan type starts with (EMPTY_TERMS_DRAFT). */
  const EMPTY_DRAFT = {
    accepts: ['pocket_money', 'external'], bonus_rate: '0', bonus_months: '0', base_rate: '', term: '12', monthly_cap: '', monthly_none: true,
    total_cap: '', total_none: true, rule: 'locked', penalty_months: '', tax: '0', kind: 'long_term',
  };

  /** Every named control of a form as values (radios by group, the sources as a list, checkboxes as true or false). */
  function capture(form) {
    const values = {};
    form.querySelectorAll('[name]').forEach((control) => {
      if (control.type === 'radio') {
        if (control.checked) values[control.name] = control.value;
      } else if (control.type === 'checkbox' && control.name === 'accepts') {
        values.accepts = values.accepts || [];
        if (control.checked) values.accepts.push(control.value);
      } else if (control.type === 'checkbox') {
        values[control.name] = control.checked;
      } else {
        values[control.name] = control.value;
      }
    });
    return values;
  }
  /** Put the focus back on the control that was just used, since the form is drawn again. */
  function refocus(element) {
    if (!element || !element.name) return;
    const selector = element.type === 'radio' || element.type === 'checkbox' ? `[name="${element.name}"][value="${element.value}"]` : `[name="${element.name}"]`;
    const again = document.querySelector(selector);
    if (again) again.focus();
  }
  function refresh(ctx, element) {
    const form = element.closest('form');
    ctx.set({ v: { ...(ctx.local.v || {}), ...capture(form) } });
    refocus(element);
  }

  /** draftToTerms: the errors of a form's terms, keyed by field (a missing key is a valid field). */
  function validateTerms(v) {
    const errors = {};
    const fail = (key, code) => {
      if (!errors[key]) errors[key] = code;
    };
    const number = (key, min, max, code, whole) => {
      const text = String(v[key]).trim();
      const value = num(text);
      if (text === '') fail(key, 'required');
      else if (value === null) fail(key, 'not_a_number');
      else if (value < min || value > max || (whole && !Number.isInteger(value))) fail(key, code);
      return value;
    };
    if (!v.accepts || v.accepts.length === 0) fail('accepts', 'sources_required');
    number('bonus_rate', 0, 1000, 'rate_range');
    number('base_rate', 0, 1000, 'rate_range');
    number('tax', 0, 100, 'tax_range');
    const term = number('term', 1, 240, 'term_range', true);
    const bonus = number('bonus_months', 0, 240, 'bonus_range', true);
    if (bonus !== null && term !== null && bonus > term) fail('bonus_months', 'bonus_range');
    let monthly = null;
    let total = null;
    if (!v.monthly_none) monthly = number('monthly_cap', 0.01, 100000000, 'cap_range');
    if (!v.total_none) total = number('total_cap', 0.01, 100000000, 'cap_range');
    if (monthly !== null && total !== null && monthly > total) fail('monthly_cap', 'cap_exceeds_total');
    if (v.rule === 'penalty') {
      const penalty = number('penalty_months', 1, term === null ? 240 : term, 'penalty_range', true);
      if (penalty === null) fail('penalty_months', 'required');
    }
    return errors;
  }
  /** The terms of a valid form, as the plan type fields. */
  function termsOf(v) {
    return {
      bonus_rate_bp: Math.round(num(v.bonus_rate) * 100), bonus_months: num(v.bonus_months), base_rate_bp: Math.round(num(v.base_rate) * 100), term_months: num(v.term),
      monthly_cap_agorot: v.monthly_none ? null : Math.round(num(v.monthly_cap) * 100), total_cap_agorot: v.total_none ? null : Math.round(num(v.total_cap) * 100),
      withdrawal_rule: v.rule, penalty_months: v.rule === 'penalty' ? num(v.penalty_months) : 0, tax_rate_bp: Math.round(num(v.tax) * 100), is_goal: v.kind === 'goal',
    };
  }
  const rateSentence = (terms) =>
    terms.bonus_months > 0
      ? tT('sentence_bonus', { rate: ui.num(f.percent(terms.bonus_rate_bp)), base: ui.num(f.percent(terms.base_rate_bp)), count: terms.bonus_months })
      : tT('sentence_flat_rate', { rate: ui.num(f.percent(terms.base_rate_bp)) });

  /** Every field of the terms (TermsFields.tsx). `prefix` keeps the ids of two forms apart. */
  function termsFields(v, errors, prefix) {
    const message = (key) => (errors[key] ? tTypes(`error_${errors[key]}`) : undefined);
    const percentField = (key, field) =>
      ui.field({ id: `${prefix}-${key}`, label: tT(`label_${field}`), hint: tT(`hint_${field}`), error: message(key), control: ui.moneyInput({ id: `${prefix}-${key}`, name: key, value: v[key], invalid: Boolean(errors[key]) }) });
    const wholeField = (key, field) =>
      ui.field({ id: `${prefix}-${key}`, label: tT(`label_${field}`), hint: tT(`hint_${field}`), error: message(key), control: ui.moneyInput({ id: `${prefix}-${key}`, name: key, value: v[key], invalid: Boolean(errors[key]) }) });
    const capField = (key, noneKey, field, hint, noCap) =>
      html`<div class="stack stack--tight">
        ${ui.field({ id: `${prefix}-${key}`, label: tT(`label_${field}`), hint: tTypes(hint), error: message(key), control: ui.moneyInput({ id: `${prefix}-${key}`, name: key, value: v[key], disabled: v[noneKey], invalid: Boolean(errors[key]) }) })}
        ${ui.checkbox({ label: tTypes(noCap), name: noneKey, checked: v[noneKey], action: 'refresh' })}
      </div>`;
    const option = (value, label, description) => ({ value, label: html`<span class="stack stack--tight"><strong>${label}</strong><span class="small muted">${description}</span></span>` });
    return html`<div class="stack stack--loose">
      <div class="stack stack--tight">
        ${ui.checkboxGroup({
          legend: tTypes('sources_legend'),
          name: 'accepts',
          options: ['pocket_money', 'external', 'rollover'].map((source) => ({ value: source, label: tT(`label_accepts_${source}`), checked: v.accepts.includes(source) })),
        })}
        ${errors.accepts ? html`<span class="error" role="alert">${ui.icon('error')}${tTypes('error_sources_required')}</span>` : ''}
      </div>
      <div class="controls">${percentField('bonus_rate', 'bonus_rate_bp')}${wholeField('bonus_months', 'bonus_months')}${percentField('base_rate', 'base_rate_bp')}${wholeField('term', 'term_months')}</div>
      <p class="small muted">${tTypes('rates_hint')}</p>
      <div class="controls">${capField('monthly_cap', 'monthly_none', 'monthly_cap_agorot', 'hint_monthly_cap', 'no_monthly_cap')}${capField('total_cap', 'total_none', 'total_cap_agorot', 'hint_total_cap', 'no_total_cap')}</div>
      ${ui.radioGroup({
        legend: tT('label_withdrawal_rule'),
        name: 'rule',
        value: v.rule,
        action: 'refresh',
        options: ['locked', 'penalty', 'free'].map((rule) => option(rule, tT(`rule_${rule}`), tT(`sentence_rule_${rule}`))),
      })}
      ${v.rule === 'penalty' ? wholeField('penalty_months', 'penalty_months') : ''}
      ${percentField('tax', 'tax_rate_bp')}
      ${ui.radioGroup({
        legend: tTypes('kind_legend'),
        name: 'kind',
        value: v.kind,
        action: 'refresh',
        options: [option('goal', tTypes('kind_goal'), tTypes('kind_goal_description')), option('long_term', tTypes('kind_long_term'), tTypes('kind_long_term_description'))],
      })}
    </div>`;
  }

  // ================================================================ Parent Kid
  const tKid = FB.messages({
    he: {
      title: 'ילד או ילדה',
      back: 'חזרה לסקירה',
      load_failed: 'לא הצלחנו לטעון את המסך',
      status_active: 'החשבון פעיל',
      status_inactive: 'החשבון מושבת',
      total_saved: 'סך הכול נחסך',
      interest_earned: 'רווח מריבית',
      bonuses_earned: 'בונוסים שהתקבלו',
      username: 'שם משתמש',
      open_plan: 'פתיחת תוכנית עבור {name}',
      plans_title: 'תוכניות',
      plans_empty: 'עדיין אין תוכניות פתוחות.',
      plan_goal_tag: 'תוכנית יעד',
      plan_ready_tag: 'מוכנה לאיסוף',
      plan_goal_of: 'מתוך {goal}',
      plan_goal_progress: 'ההתקדמות ליעד',
      plan_goal_left: 'נשאר',
      plan_goal_reached: 'היעד הושג',
      plan_rate_until: '{rate} בשנה · עד {date}',
      plan_net: 'אם התוכנית תסתיים היום: {amount}',
      closed_title: 'תוכניות סגורות',
      closed_caption: 'תוכניות סגורות',
      closed_name: 'תוכנית',
      closed_matured: 'מועד סיום התוכנית',
      settings_title: 'הגדרות',
      field_name: 'שם לתצוגה',
      field_language: 'שפה',
      field_pocket_money: 'דמי כיס חודשיים',
      field_pocket_money_hint: 'בשקלים',
      field_min_saving: 'מינימום חיסכון חודשי',
      field_min_saving_hint: 'בשקלים. הסקירה מסמנת חודש שבו הסכום נמוך מזה',
      error_name: 'השם צריך להיות באורך של 1 עד 100 תווים.',
      error_amount: 'צריך להזין סכום של 0 או יותר.',
      error_min_above_pocket: 'המינימום לחיסכון לא יכול להיות גבוה מדמי הכיס.',
      save: 'שמירת הגדרות',
      saved: 'ההגדרות נשמרו.',
      account_title: 'חשבון',
      deactivate: 'השבתת החשבון',
      reactivate: 'הפעלת החשבון מחדש',
      deactivate_title: 'להשבית את החשבון של {name}?',
      deactivate_body: 'לא תהיה אפשרות להיכנס לחשבון של {name}. התוכניות ממשיכות להרוויח ריבית כרגיל, וההורים ממשיכים לראות אותן.',
      reactivate_title: 'להפעיל מחדש את החשבון של {name}?',
      reactivate_body: 'אפשר יהיה שוב להיכנס לחשבון של {name}.',
      password_title: 'סיסמה',
      password_hint: 'איפוס קובע סיסמה זמנית. בכניסה הבאה לחשבון של {name} יהיה צריך לבחור סיסמה חדשה.',
      reset: 'איפוס סיסמה',
      reset_title: 'איפוס סיסמה עבור {name}',
      reset_field: 'סיסמה זמנית חדשה',
      reset_note: 'בכניסה הבאה לחשבון של {name} יהיה צריך לבחור סיסמה חדשה.',
      reset_rules_title: 'מה הסיסמה צריכה להכיל',
      reset_keyboard_note: 'כדי להקליד את הסיסמה צריך לעבור למקלדת האנגלית.',
      rule_not_met: '(לא מתקיים)',
      reset_submit: 'איפוס הסיסמה',
      reset_required: 'צריך להזין סיסמה זמנית.',
      reset_done: 'הסיסמה אופסה. בכניסה הבאה לחשבון של {name} יהיה צריך לבחור סיסמה חדשה.',
      cancel: 'ביטול',
      close: 'סגירה',
    },
    en: {
      title: 'Kid',
      back: 'Back to Overview',
      load_failed: 'We could not load this screen',
      status_active: 'Account active',
      status_inactive: 'Account deactivated',
      total_saved: 'Total saved',
      interest_earned: 'Earned in interest',
      bonuses_earned: 'Bonuses earned',
      username: 'Username',
      open_plan: 'Open a plan for {name}',
      plans_title: 'Plans',
      plans_empty: 'There are no open plans yet.',
      plan_goal_tag: 'Goal plan',
      plan_ready_tag: 'Ready to collect',
      plan_goal_of: 'of {goal}',
      plan_goal_progress: 'Progress to the goal',
      plan_goal_left: 'Left',
      plan_goal_reached: 'Goal reached',
      plan_rate_until: '{rate} a year · until {date}',
      plan_net: 'If the plan ended today: {amount}',
      closed_title: 'Closed plans',
      closed_caption: 'Closed plans',
      closed_name: 'Plan',
      closed_matured: 'Matures on',
      settings_title: 'Settings',
      field_name: 'Display name',
      field_language: 'Language',
      field_pocket_money: 'Monthly pocket money',
      field_pocket_money_hint: 'In shekels',
      field_min_saving: 'Minimum monthly saving',
      field_min_saving_hint: 'In shekels. The overview flags a month that falls short',
      error_name: 'The name must be 1 to 100 characters.',
      error_amount: 'Enter an amount of 0 or more.',
      error_min_above_pocket: 'The minimum saving cannot be more than the pocket money.',
      save: 'Save settings',
      saved: 'Settings saved.',
      account_title: 'Account',
      deactivate: 'Deactivate account',
      reactivate: 'Reactivate account',
      deactivate_title: 'Deactivate the account of {name}?',
      deactivate_body: '{name} will no longer be able to sign in. Their plans keep earning interest as usual, and parents can still see them.',
      reactivate_title: 'Reactivate the account of {name}?',
      reactivate_body: '{name} will be able to sign in again.',
      password_title: 'Password',
      password_hint: 'Resetting sets a temporary password. {name} will choose their own at the next sign-in.',
      reset: 'Reset password',
      reset_title: 'Reset the password of {name}',
      reset_field: 'New temporary password',
      reset_note: '{name} will have to choose their own password at the next sign-in.',
      reset_rules_title: 'What the password needs',
      reset_keyboard_note: 'Switch to the English keyboard to type the password.',
      rule_not_met: '(not met)',
      reset_submit: 'Reset the password',
      reset_required: 'Enter a temporary password.',
      reset_done: 'The password was reset. {name} will have to choose a new one at the next sign-in.',
      cancel: 'Cancel',
      close: 'Close',
    },
  });
  /** lib/i18n/errors.ts: the password rules and the refusal the reset dialog shows. */
  const tRules = FB.messages({
    he: {
      password_policy_failed: 'הסיסמה לא עומדת בכללי הסיסמאות.',
      rule_min_length: 'לפחות {count} תווים',
      rule_lower: 'לפחות אות קטנה אחת באנגלית (a–z). אותיות בעברית לא נחשבות לכלל הזה.',
      rule_digit: 'לפחות ספרה אחת',
      rule_contains_username: 'הסיסמה לא יכולה לכלול את שם המשתמש',
    },
    en: {
      password_policy_failed: 'That password does not meet the password rules.',
      rule_min_length: 'At least {count} characters',
      rule_lower: 'At least one lowercase English letter (a–z). Hebrew letters do not count for this rule.',
      rule_digit: 'At least one digit',
      rule_contains_username: 'The password cannot contain the username',
    },
  });

  const currentRate = (plan) => (plan.bonus_until && data().today < plan.bonus_until ? plan.bonus_rate_bp : plan.base_rate_bp);

  function kidPlanCard(plan) {
    const summary = data().summary(plan.id);
    const isGoal = plan.goal_amount_agorot !== null;
    const reached = summary.goal_reached === true;
    return ui.card({
      cls: 'plan-card b-4',
      body: html`<div class="card-head"><h3>${ui.link({ to: paths.parentPlan(plan.id), label: ui.userText(plan.name) })}</h3>
          ${isGoal || plan.status === 'matured' ? html`<span class="cluster">${isGoal ? ui.tag({ tone: 'accent', label: tKid('plan_goal_tag') }) : ''}${plan.status === 'matured' ? ui.tag({ tone: 'warning', icon: 'check', label: tKid('plan_ready_tag') }) : ''}</span>` : ''}</div>
        <p class="plan-balance">${ui.money(summary.balance_agorot)}${isGoal ? html` <span class="muted">${tKid('plan_goal_of', { goal: ui.money(plan.goal_amount_agorot) })}</span>` : ''}</p>
        ${
          isGoal
            ? html`${ui.progress({ label: tKid('plan_goal_progress'), value: summary.balance_agorot, max: plan.goal_amount_agorot, goal: true, done: reached })}
                <p class="small">${reached ? ui.tag({ tone: 'positive', icon: 'check', label: tKid('plan_goal_reached') }) : html`<span class="muted">${tKid('plan_goal_left')}:</span> ${ui.money(summary.goal_remaining_agorot)}`}</p>`
            : ''
        }
        <p class="small muted">${tKid('plan_rate_until', { rate: ui.num(f.percent(currentRate(plan))), date: ui.num(f.date(plan.matures_on, 'month')) })}</p>
        <p class="small muted">${tKid('plan_net', { amount: ui.money(summary.net_if_ended_today_agorot) })}</p>`,
    });
  }

  function kidSettingsCard(ctx, kid, saved) {
    const own = KID_SETTINGS[kid.id];
    const invalid = ctx.state === 'settings-errors';
    const v = { name: kid.display_name, language: own.language, pocket: moneyText(own.pocket), minimum: moneyText(own.minimum), ...(invalid ? { name: '', pocket: '50', minimum: '60' } : {}), ...(ctx.local.settings || {}) };
    const submitted = invalid || ctx.local.settingsSubmitted;
    const nameLength = [...v.name.trim()].length;
    const pocket = num(v.pocket);
    const minimum = num(v.minimum);
    const nameError = submitted && (nameLength < 1 || nameLength > 100) ? tKid('error_name') : undefined;
    const pocketError = submitted && (pocket === null || pocket < 0) ? tKid('error_amount') : undefined;
    const minimumError = submitted && (minimum === null || minimum < 0 ? tKid('error_amount') : pocket !== null && minimum > pocket ? tKid('error_min_above_pocket') : undefined);
    const edited = Boolean(ctx.local.settings) || invalid;
    return ui.card({
      cls: 'b-7',
      title: tKid('settings_title'),
      body: html`<form id="kid-settings" class="form" novalidate data-action="saveSettings">
        ${saved ? ui.notice({ tone: 'success', body: tKid('saved') }) : ''}
        ${ui.field({ id: 'kid-name', label: tKid('field_name'), error: nameError, control: ui.textInput({ id: 'kid-name', name: 'name', value: v.name, invalid: Boolean(nameError), action: 'edited' }) })}
        ${ui.field({ id: 'kid-language', label: tKid('field_language'), control: ui.select({ id: 'kid-language', name: 'language', value: v.language, action: 'edited', options: [{ value: 'he', label: tCommon('language_he') }, { value: 'en', label: tCommon('language_en') }] }) })}
        ${ui.field({ id: 'kid-pocket', label: tKid('field_pocket_money'), hint: tKid('field_pocket_money_hint'), error: pocketError, control: ui.moneyInput({ id: 'kid-pocket', name: 'pocket', value: v.pocket, invalid: Boolean(pocketError), action: 'edited' }) })}
        ${ui.field({ id: 'kid-minimum', label: tKid('field_min_saving'), hint: tKid('field_min_saving_hint'), error: minimumError, control: ui.moneyInput({ id: 'kid-minimum', name: 'minimum', value: v.minimum, invalid: Boolean(minimumError), action: 'edited' }) })}
        <div>${ui.button({ id: 'kid-settings-save', type: 'submit', label: tKid('save'), disabled: !edited })}</div>
      </form>`,
    });
  }

  function resetDialog(ctx, kid) {
    const name = ui.userText(kid.display_name);
    const failed = ctx.state === 'reset-failed' ? ['lower', 'digit'] : [];
    const missing = ctx.state === 'reset-required' || ctx.local.resetMissing;
    return ui.dialog({
      id: 'reset-password',
      title: tKid('reset_title', { name }),
      closeLabel: tKid('close'),
      open: ['reset-dialog', 'reset-required', 'reset-failed'].includes(ctx.state),
      body: html`<form id="reset-password-form" class="form" novalidate data-action="reset">
        ${failed.length ? ui.notice({ tone: 'error', body: tRules('password_policy_failed') }) : ''}
        <p>${tKid('reset_note', { name })}</p>
        ${ui.field({ id: 'reset-temp', label: tKid('reset_field'), error: missing ? tKid('reset_required') : undefined, control: ui.textInput({ id: 'reset-temp', name: 'temporary', value: failed.length ? 'secret' : '', invalid: missing, autocomplete: 'off' }) })}
        <div class="stack stack--tight">
          <h3>${tKid('reset_rules_title')}</h3>
          <ul class="stack stack--tight small">${KID_POLICY.rules.map((rule) => {
            const bad = failed.includes(rule);
            const text = tRules(`rule_${rule}`, rule === 'min_length' ? { count: KID_POLICY.min_length } : undefined);
            return bad ? html`<li class="error">${ui.icon('close')}<span>${text}<span class="sr-only"> ${tKid('rule_not_met')}</span></span></li>` : html`<li><span aria-hidden="true">•</span> ${text}</li>`;
          })}</ul>
          <p class="small muted">${tKid('reset_keyboard_note')}</p>
        </div>
      </form>`,
      footer: html`${ui.button({ variant: 'quiet', label: tKid('cancel'), closeDialog: true })}${ui.button({ type: 'submit', form: 'reset-password-form', variant: 'danger', label: tKid('reset_submit') })}`,
    });
  }

  registerScreen({
    id: 'parent-kid',
    route: '/parent/kids/:kidId',
    role: 'parent',
    path: '/parent/kids/4',
    title: { he: 'פרטי הילד', en: 'Kid' },
    states: [
      { id: 'settings-errors', label: { he: 'הגדרות עם שגיאות', en: 'Settings with errors' } },
      { id: 'deactivate-dialog', label: { he: 'חלון השבתת חשבון', en: 'Deactivate dialog' } },
      { id: 'inactive', label: { he: 'חשבון מושבת', en: 'Account deactivated' } },
      { id: 'reactivate-dialog', label: { he: 'חלון הפעלה מחדש', en: 'Reactivate dialog' } },
      { id: 'reset-dialog', label: { he: 'חלון איפוס סיסמה', en: 'Reset password dialog' } },
      { id: 'reset-required', label: { he: 'איפוס בלי סיסמה', en: 'Reset: password missing' } },
      { id: 'reset-failed', label: { he: 'איפוס: הסיסמה לא עומדת בכללים', en: 'Reset: rules not met' } },
      { id: 'reset-done', label: { he: 'אחרי איפוס סיסמה', en: 'After a password reset' } },
      { id: 'with-closed', label: { he: 'עם תוכניות סגורות', en: 'With closed plans' } },
      { id: 'no-plans', label: { he: 'בלי תוכניות', en: 'No plans' } },
      LOADING,
      ERROR,
    ],
    actions: {
      edited(ctx, element) {
        const save = document.getElementById('kid-settings-save');
        if (save) save.disabled = false;
        const notice = element.closest('form').querySelector('.notice--success');
        if (notice) notice.remove();
      },
      saveSettings(ctx, form) {
        const values = capture(form);
        const pocket = num(values.pocket);
        const minimum = num(values.minimum);
        const nameLength = [...values.name.trim()].length;
        const valid = nameLength >= 1 && nameLength <= 100 && pocket !== null && pocket >= 0 && minimum !== null && minimum >= 0 && minimum <= pocket;
        if (!valid) return ctx.set({ settings: values, settingsSubmitted: true, saved: false });
        return ctx.set({ settings: values, settingsSubmitted: false, saved: true });
      },
      toggleActive(ctx) {
        ctx.set({ active: !(ctx.local.active === undefined ? ctx.state !== 'inactive' && ctx.state !== 'reactivate-dialog' : ctx.local.active), resetDone: false });
      },
      reset(ctx, form) {
        if (capture(form).temporary === '') {
          ctx.set({ resetMissing: true });
          const dialog = document.getElementById('reset-password');
          if (dialog && !dialog.open) dialog.showModal();
          return;
        }
        ctx.set({ resetMissing: false, resetDone: true });
      },
    },
    render(ctx) {
      const back = { to: paths.parentOverview(), label: tKid('back') };
      if (ctx.state === 'loading') return ui.page({ title: tKid('title'), back, body: ui.loadingState({ label: tCommon('loading') }) });
      if (ctx.state === 'error') return ui.page({ title: tKid('title'), back, body: ui.errorState({ title: tKid('load_failed'), detail: tErrors('network') }) });
      const kid = data().user(ctx.params.kidId);
      if (!kid || kid.role !== 'kid') return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      const name = ui.userText(kid.display_name);
      const active = ctx.local.active === undefined ? !['inactive', 'reactivate-dialog'].includes(ctx.state) : ctx.local.active;
      const empty = ctx.state === 'no-plans';
      const plans = empty ? [] : data().plansOf(kid.id).filter((plan) => plan.status !== 'closed');
      const totals = plans.reduce((sum, plan) => ({ saved: sum.saved + data().summary(plan.id).balance_agorot, interest: sum.interest + data().summary(plan.id).interest_earned_agorot, bonuses: sum.bonuses + data().summary(plan.id).bonuses_earned_agorot }), { saved: 0, interest: 0, bonuses: 0 });
      const closed = ctx.state === 'with-closed' ? CLOSED_PLANS[3] : CLOSED_PLANS[kid.id] || [];
      const resetDone = ctx.state === 'reset-done' || ctx.local.resetDone;

      const meta = html`<div class="page-meta">${ui.tag({ tone: active ? 'positive' : 'neutral', icon: active ? 'check' : undefined, label: tKid(active ? 'status_active' : 'status_inactive') })}
        <span class="small muted">${tKid('username')}: <bdi dir="ltr">${kid.username}</bdi></span></div>`;
      const totalsCard = ui.card({
        cls: 'b-12',
        body: html`<div class="stat-row">
          ${ui.stat({ label: tKid('total_saved'), value: ui.figure(totals.saved) })}
          ${ui.stat({ label: tKid('interest_earned'), value: ui.money(totals.interest) })}
          ${totals.bonuses > 0 ? ui.stat({ label: tKid('bonuses_earned'), value: ui.money(totals.bonuses) }) : ''}
        </div>`,
      });
      const plansSection = ui.section({
        id: 'kid-plans',
        cls: 'b-12',
        title: tKid('plans_title'),
        body: plans.length === 0 ? html`<p class="muted">${tKid('plans_empty')}</p>` : html`<div class="bento">${plans.map(kidPlanCard)}</div>`,
      });
      const closedSection =
        closed.length > 0
          ? ui.section({
              id: 'kid-closed',
              cls: 'b-12',
              title: tKid('closed_title'),
              body: ui.dataList({
                caption: tKid('closed_caption'),
                rows: closed,
                columns: [
                  { key: 'name', header: tKid('closed_name'), primary: true, cell: (plan) => ui.userText(plan.name) },
                  { key: 'matured', header: tKid('closed_matured'), cell: (plan) => ui.num(f.date(plan.matures_on)) },
                ],
              }),
            })
          : '';
      const accountCard = ui.card({
        cls: 'b-5',
        body: html`<div class="stack stack--loose">
          <div class="stack"><h2>${tKid('account_title')}</h2>
            <div>${ui.button({ variant: active ? 'danger' : 'secondary', label: tKid(active ? 'deactivate' : 'reactivate'), openDialog: 'toggle-active' })}</div></div>
          <div class="stack"><h2>${tKid('password_title')}</h2>
            <p class="muted">${tKid('password_hint', { name })}</p>
            <div>${ui.button({ variant: 'secondary', label: tKid('reset'), openDialog: 'reset-password' })}</div></div>
        </div>`,
      });
      const toggleDialog = ui.dialog({
        id: 'toggle-active',
        title: tKid(active ? 'deactivate_title' : 'reactivate_title', { name }),
        closeLabel: tKid('close'),
        open: ctx.state === 'deactivate-dialog' || ctx.state === 'reactivate-dialog',
        body: html`<p>${tKid(active ? 'deactivate_body' : 'reactivate_body', { name })}</p>`,
        footer: html`${ui.button({ variant: 'quiet', label: tKid('cancel'), closeDialog: true })}${ui.button({ variant: active ? 'danger' : 'primary', label: tKid(active ? 'deactivate' : 'reactivate'), action: 'toggleActive', closeDialog: true })}`,
      });
      return ui.page({
        title: kid.display_name,
        titleIsUserText: true,
        back,
        actions: ui.linkButton({ to: paths.parentOpenPlan(kid.id), variant: 'secondary', label: tKid('open_plan', { name }) }),
        body: html`${resetDone ? ui.notice({ tone: 'success', body: tKid('reset_done', { name }) }) : ''}${meta}
          <div class="bento">${totalsCard}${plansSection}${closedSection}${kidSettingsCard(ctx, kid, ctx.local.saved)}${accountCard}</div>
          ${toggleDialog}${resetDialog(ctx, kid)}`,
      });
    },
  });

  // ================================================================ Parent Open Plan
  const tOpen = FB.messages({
    he: {
      title: 'פתיחת תוכנית',
      back_to_overview: 'חזרה לסקירה',
      load_failed: 'לא הצלחנו לטעון את הילדים וסוגי התוכניות',
      no_kids_title: 'אין עדיין ילדים פעילים',
      no_kids_hint: 'כדי לפתוח תוכנית צריך קודם להוסיף ילד או ילדה במסך האנשים.',
      go_people: 'למסך האנשים',
      no_types_title: 'אין סוג תוכנית שמוצע כרגע',
      no_types_hint: 'כדי לפתוח תוכנית צריך לפחות סוג אחד שמוצע. אפשר להוסיף או להציע סוג במסך סוגי התוכניות.',
      go_plan_types: 'לסוגי התוכניות',
      section_who: 'מי ובאיזה סוג',
      kid_label: 'ילד או ילדה',
      kid_placeholder: 'בחירה',
      kid_required: 'צריך לבחור ילד או ילדה.',
      type_legend: 'סוג התוכנית',
      type_line: '{rates} · {rule}',
      section_terms: 'התאמה לתוכנית הזאת (לא חובה)',
      terms_intro: 'התנאים מתחילים כתנאים של סוג התוכנית. שינוי כאן משפיע רק על התוכנית הזאת.',
      terms_locked_notice: 'אחרי שהתוכנית נפתחת אי אפשר לשנות את התנאים. רק את השם ואת היעד אפשר לעדכן אחר כך.',
      section_details: 'שם ויעד',
      name_label: 'שם התוכנית',
      name_required: 'צריך להזין שם.',
      name_too_long: 'השם יכול להכיל עד 100 תווים.',
      goal_name_label: 'שם היעד',
      goal_name_hint: 'לא חובה.',
      goal_amount_label: 'סכום היעד',
      goal_amount_hint: 'הסכום שרוצים לחסוך, גדול מאפס.',
      goal_amount_required: 'צריך להזין סכום יעד גדול מאפס.',
      section_summary: 'לפני הפתיחה',
      summary_monthly_cap: 'אפשר להפקיד עד {amount} בחודש.',
      summary_no_monthly_cap: 'אין תקרה חודשית להפקדות.',
      summary_total_cap: 'אפשר להפקיד בסך הכול עד {amount}.',
      summary_no_total_cap: 'אין תקרה כוללת להפקדות.',
      summary_goal: 'חוסכים ליעד של {amount}.',
      summary_dates: 'התוכנית נפתחת היום. ריבית הבונוס נמשכת {bonus}, והתוכנית מסתיימת אחרי {term}.',
      summary_dates_no_bonus: 'התוכנית נפתחת היום ומסתיימת אחרי {term}.',
      summary_dates_note: 'תאריכי התוכנית ייקבעו בפתיחה ויוצגו במסך הבא.',
      summary_incomplete: 'התקציר יופיע כשכל הפרטים יהיו תקינים.',
      discard_title: 'להחליף את השינויים?',
      discard_body: 'מעבר לסוג {name} יחליף את התנאים שהותאמו בתנאים של הסוג הזה.',
      discard_confirm: 'החלפת התנאים',
      discard_keep: 'להשאיר את השינויים',
      close: 'סגירה',
      submit: 'פתיחת התוכנית',
      submitting: 'הפתיחה מתבצעת…',
      opened: 'התוכנית נפתחה.',
    },
    en: {
      title: 'Open a plan',
      back_to_overview: 'Back to overview',
      load_failed: 'We could not load the kids and plan types',
      no_kids_title: 'There are no active kids yet',
      no_kids_hint: 'To open a plan, first add a kid on the People screen.',
      go_people: 'Go to People',
      no_types_title: 'No plan type is offered right now',
      no_types_hint: 'To open a plan, at least one type must be offered. Add or offer one on the Plan types screen.',
      go_plan_types: 'Go to Plan types',
      section_who: 'Who and which type',
      kid_label: 'Kid',
      kid_placeholder: 'Choose',
      kid_required: 'Choose a kid.',
      type_legend: 'Plan type',
      type_line: '{rates} · {rule}',
      section_terms: 'Adjust for this plan (optional)',
      terms_intro: "The terms start as the plan type's terms. A change here applies to this plan only.",
      terms_locked_notice: 'Terms cannot be changed after the plan is opened. Only the name and the goal can be edited later.',
      section_details: 'Name and goal',
      name_label: 'Plan name',
      name_required: 'Enter a name.',
      name_too_long: 'The name can have up to 100 characters.',
      goal_name_label: 'Goal name',
      goal_name_hint: 'Optional.',
      goal_amount_label: 'Goal amount',
      goal_amount_hint: 'The amount to save up to, above zero.',
      goal_amount_required: 'Enter a goal amount above zero.',
      section_summary: 'Before opening',
      summary_monthly_cap: 'Up to {amount} can be deposited each month.',
      summary_no_monthly_cap: 'There is no monthly deposit limit.',
      summary_total_cap: 'Up to {amount} can be deposited in total.',
      summary_no_total_cap: 'There is no total deposit limit.',
      summary_goal: 'Saving towards a goal of {amount}.',
      summary_dates: 'The plan opens today. The bonus rate lasts {bonus}, and the plan ends after {term}.',
      summary_dates_no_bonus: 'The plan opens today and ends after {term}.',
      summary_dates_note: "The plan's dates are set when it opens and shown on the next screen.",
      summary_incomplete: 'The summary appears once every detail is valid.',
      discard_title: 'Replace your changes?',
      discard_body: "Switching to {name} replaces the terms you edited with that type's terms.",
      discard_confirm: 'Replace the terms',
      discard_keep: 'Keep my changes',
      close: 'Close',
      submit: 'Open the plan',
      submitting: 'Opening…',
      opened: 'The plan was opened.',
    },
  });

  const offeredTypes = () => data().planTypes.filter((type) => type.offered);

  /** What each viewer state puts in the form on top of the defaults. */
  const OPEN_STATES = {
    'name-error': { kid: '4', name: '', submitted: true },
    'goal-plan': { type: '3', kid: '4', name: 'אופניים חדשים' },
    'goal-errors': { type: '3', kid: '4', name: 'אופניים חדשים', goal_amount: '', submitted: true },
    'terms-errors': { kid: '3', name: 'חיסכון לחופשה', penalty_months: '', base_rate: '1500', accepts: [], submitted: true },
    'kid-error': { name: 'חיסכון לחופשה', submitted: true },
  };

  function openPlanValues(ctx) {
    const wanted = ctx.query && ctx.query.kid && data().kids().some((kid) => String(kid.id) === ctx.query.kid) ? ctx.query.kid : '';
    const stateValues = OPEN_STATES[ctx.state] || {};
    const local = ctx.local.v || {};
    const typeId = String(local.type || stateValues.type || offeredTypes()[0].id);
    return { kid: wanted, name: '', goal_name: '', goal_amount: '', ...draftOf(planTypeOf(typeId)), ...stateValues, ...local, type: typeId };
  }
  const openPlanSubmitted = (ctx) => Boolean((OPEN_STATES[ctx.state] && OPEN_STATES[ctx.state].submitted) || ctx.local.submitted);

  function typeLine(type) {
    return tOpen('type_line', { rates: rateSentence(type), rule: tT(`rule_${type.withdrawal_rule}`) });
  }

  function summaryLines(terms, v) {
    const lines = [rateSentence(terms), tT(`sentence_rule_${terms.withdrawal_rule}`)];
    if (terms.withdrawal_rule === 'penalty') lines.push(tT('sentence_penalty', { count: terms.penalty_months }));
    lines.push(terms.tax_rate_bp > 0 ? tT('sentence_tax', { rate: ui.num(f.percent(terms.tax_rate_bp)) }) : tT('sentence_no_tax'));
    lines.push(terms.monthly_cap_agorot === null ? tOpen('summary_no_monthly_cap') : tOpen('summary_monthly_cap', { amount: ui.money(terms.monthly_cap_agorot) }));
    lines.push(terms.total_cap_agorot === null ? tOpen('summary_no_total_cap') : tOpen('summary_total_cap', { amount: ui.money(terms.total_cap_agorot) }));
    const goal = num(v.goal_amount);
    if (terms.is_goal && goal !== null && goal > 0) lines.push(tOpen('summary_goal', { amount: ui.money(Math.round(goal * 100)) }));
    lines.push(
      terms.bonus_months > 0
        ? tOpen('summary_dates', { bonus: ui.num(f.months(terms.bonus_months)), term: ui.num(f.months(terms.term_months)) })
        : tOpen('summary_dates_no_bonus', { term: ui.num(f.months(terms.term_months)) }),
    );
    return lines;
  }

  registerScreen({
    id: 'parent-open-plan',
    route: '/parent/open-plan',
    role: 'parent',
    title: { he: 'פתיחת תוכנית', en: 'Open a plan' },
    states: [
      { id: 'goal-plan', label: { he: 'סוג עם מטרה', en: 'A goal plan type' } },
      { id: 'name-error', label: { he: 'שם חסר', en: 'Name required' } },
      { id: 'kid-error', label: { he: 'ילד לא נבחר', en: 'Kid not chosen' } },
      { id: 'goal-errors', label: { he: 'סכום יעד חסר', en: 'Goal amount required' } },
      { id: 'terms-errors', label: { he: 'שגיאות בתנאים', en: 'Errors in the terms' } },
      { id: 'discard-dialog', label: { he: 'חלון החלפת שינויים', en: 'Replace changes dialog' } },
      { id: 'no-kids', label: { he: 'אין ילדים פעילים', en: 'No active kids' } },
      { id: 'no-types', label: { he: 'אין סוג מוצע', en: 'No offered type' } },
      LOADING,
      ERROR,
    ],
    actions: {
      refresh,
      pickType(ctx, element) {
        const form = element.closest('form');
        const captured = capture(form);
        const previous = openPlanValues(ctx);
        const target = element.value;
        if (target === previous.type) return;
        const original = draftOf(planTypeOf(previous.type));
        const edited = TERM_KEYS.some((key) => JSON.stringify(captured[key]) !== JSON.stringify(original[key]));
        if (edited) {
          ctx.set({ v: { ...(ctx.local.v || {}), ...captured, type: previous.type }, pending: target });
          const dialog = document.getElementById('discard-terms');
          if (dialog && !dialog.open) dialog.showModal();
        } else {
          ctx.set({ v: { ...(ctx.local.v || {}), ...captured, ...draftOf(planTypeOf(target)), type: target } });
          refocus(element);
        }
      },
      confirmType(ctx) {
        const target = ctx.local.pending || (planTypeOf(offeredTypes()[1].id) && String(offeredTypes()[1].id));
        ctx.set({ v: { ...(ctx.local.v || {}), ...draftOf(planTypeOf(target)), type: target }, pending: null });
      },
      submit(ctx, form) {
        const v = { ...openPlanValues(ctx), ...capture(form) };
        const goal = num(v.goal_amount);
        const failed = v.kid === '' || [...v.name.trim()].length === 0 || [...v.name.trim()].length > 100 || Object.keys(validateTerms(v)).length > 0 || (v.kind === 'goal' && !(goal !== null && goal > 0));
        if (failed) return ctx.set({ v: { ...(ctx.local.v || {}), ...capture(form) }, submitted: true });
        return ctx.go(paths.parentPlan(v.kid === '3' ? 1 : 3), { flash: tOpen('opened') });
      },
    },
    render(ctx) {
      const back = { to: paths.parentOverview(), label: tOpen('back_to_overview') };
      if (ctx.state === 'loading') return ui.page({ title: tOpen('title'), back, body: ui.loadingState({ label: tCommon('loading') }) });
      if (ctx.state === 'error') return ui.page({ title: tOpen('title'), back, body: ui.errorState({ title: tOpen('load_failed'), detail: tErrors('network') }) });
      if (ctx.state === 'no-kids') {
        return ui.page({ title: tOpen('title'), back, body: ui.emptyState({ icon: 'people', title: tOpen('no_kids_title'), body: tOpen('no_kids_hint'), action: ui.linkButton({ to: paths.parentPeople(), label: tOpen('go_people') }) }) });
      }
      if (ctx.state === 'no-types') {
        return ui.page({ title: tOpen('title'), back, body: ui.emptyState({ icon: 'plan-types', title: tOpen('no_types_title'), body: tOpen('no_types_hint'), action: ui.linkButton({ to: paths.parentPlanTypes(), label: tOpen('go_plan_types') }) }) });
      }
      const v = openPlanValues(ctx);
      const submitted = openPlanSubmitted(ctx);
      const termErrors = submitted ? validateTerms(v) : {};
      const nameLength = [...v.name.trim()].length;
      const nameError = submitted && (nameLength === 0 ? tOpen('name_required') : nameLength > 100 ? tOpen('name_too_long') : undefined);
      const goal = num(v.goal_amount);
      const goalError = submitted && v.kind === 'goal' && !(goal !== null && goal > 0) ? tOpen('goal_amount_required') : undefined;
      const kidError = submitted && v.kid === '' ? tOpen('kid_required') : undefined;
      const valid = Object.keys(validateTerms(v)).length === 0;
      const lines = valid ? summaryLines(termsOf(v), v) : null;
      const pendingId = ctx.local.pending || (ctx.state === 'discard-dialog' ? String(offeredTypes()[1].id) : null);
      const pendingType = pendingId ? planTypeOf(pendingId) : planTypeOf(offeredTypes()[1].id);

      const who = ui.card({
        title: tOpen('section_who'),
        body: html`<div class="stack stack--loose">
          ${ui.field({ id: 'open-kid', label: tOpen('kid_label'), error: kidError, control: ui.select({ id: 'open-kid', name: 'kid', value: v.kid, invalid: Boolean(kidError), action: 'refresh', options: [{ value: '', label: tOpen('kid_placeholder') }, ...data().kids().map((kid) => ({ value: String(kid.id), label: kid.display_name }))] }) })}
          ${ui.radioGroup({
            legend: tOpen('type_legend'),
            name: 'type',
            value: v.type,
            action: 'pickType',
            options: offeredTypes().map((type) => ({ value: String(type.id), label: html`<span class="stack stack--tight"><strong>${ui.userText(type.name)}</strong><span class="small muted">${typeLine(type)}</span></span>` })),
          })}
        </div>`,
      });
      const terms = ui.card({
        title: tOpen('section_terms'),
        body: html`<div class="stack stack--loose">
          <p class="secondary">${tOpen('terms_intro')}</p>
          ${ui.notice({ tone: 'info', body: tOpen('terms_locked_notice') })}
          ${termsFields(v, termErrors, 'open')}
        </div>`,
      });
      const details = ui.card({
        title: tOpen('section_details'),
        body: html`<div class="stack stack--loose">
          ${ui.field({ id: 'open-name', label: tOpen('name_label'), error: nameError, control: ui.textInput({ id: 'open-name', name: 'name', value: v.name, invalid: Boolean(nameError), autocomplete: 'off' }) })}
          ${
            v.kind === 'goal'
              ? html`${ui.field({ id: 'open-goal-name', label: tOpen('goal_name_label'), hint: tOpen('goal_name_hint'), control: ui.textInput({ id: 'open-goal-name', name: 'goal_name', value: v.goal_name, autocomplete: 'off' }) })}
                  ${ui.field({ id: 'open-goal-amount', label: tOpen('goal_amount_label'), hint: tOpen('goal_amount_hint'), error: goalError, control: ui.moneyInput({ id: 'open-goal-amount', name: 'goal_amount', value: v.goal_amount, invalid: Boolean(goalError) }) })}`
              : ''
          }
        </div>`,
      });
      const summary = ui.card({
        variant: 'raised',
        title: tOpen('section_summary'),
        body: lines
          ? html`<ul class="stack stack--tight">${lines.map((line) => html`<li>${line}</li>`)}</ul><p class="small muted">${tOpen('summary_dates_note')}</p>`
          : html`<p class="small muted">${tOpen('summary_incomplete')}</p>`,
      });
      return ui.page({
        title: tOpen('title'),
        back,
        body: html`<form class="form" novalidate data-action="submit">
            <div class="stack stack--loose">${who}${terms}${details}${summary}</div>
            <div class="cluster">${ui.button({ type: 'submit', label: tOpen('submit') })}${ui.linkButton({ to: paths.parentOverview(), variant: 'secondary', label: tCommon('cancel') })}</div>
          </form>
          ${ui.dialog({
            id: 'discard-terms',
            title: tOpen('discard_title'),
            closeLabel: tOpen('close'),
            open: ctx.state === 'discard-dialog',
            body: html`<p>${tOpen('discard_body', { name: ui.userText(pendingType.name) })}</p>`,
            footer: html`${ui.button({ variant: 'secondary', label: tOpen('discard_keep'), closeDialog: true })}${ui.button({ label: tOpen('discard_confirm'), action: 'confirmType', closeDialog: true })}`,
          })}`,
      });
    },
  });

  // ================================================================ Parent Plan Types
  const capLine = (label, noCap, agorot) => (agorot === null ? html`<div>${noCap}</div>` : html`<div>${label} ${ui.money(agorot)}</div>`);

  registerScreen({
    id: 'parent-plan-types',
    route: '/parent/plan-types',
    role: 'parent',
    title: { he: 'סוגי תוכניות', en: 'Plan types' },
    states: [
      { id: 'stop-dialog', label: { he: 'חלון הפסקת הצעה', en: 'Stop offering dialog' } },
      { id: 'offer-dialog', label: { he: 'חלון הצעה מחדש', en: 'Offer again dialog' } },
      { id: 'empty', label: { he: 'בלי סוגי תוכניות', en: 'No plan types' } },
      LOADING,
      ERROR,
    ],
    actions: {
      toggleOffer(ctx, element) {
        const id = element.getAttribute('data-arg');
        const offered = { ...(ctx.local.offered || {}) };
        const type = planTypeOf(id);
        offered[id] = !(offered[id] === undefined ? type.offered : offered[id]);
        ctx.set({ offered });
      },
    },
    render(ctx) {
      const newButton = ui.linkButton({ to: paths.parentPlanTypeNew(), label: tTypes('new_button') });
      const page = (body) => ui.page({ title: tTypes('title_list'), actions: newButton, body });
      if (ctx.state === 'loading') return page(ui.loadingState({ label: tCommon('loading') }));
      if (ctx.state === 'error') return page(ui.errorState({ title: tTypes('load_failed'), detail: tErrors('network') }));
      const isOffered = (type) => (ctx.local.offered && ctx.local.offered[type.id] !== undefined ? ctx.local.offered[type.id] : type.offered);
      const types = ctx.state === 'empty' ? [] : data().planTypes.map((type) => ({ ...type, offered: isOffered(type) }));
      const columns = [
        { key: 'name', header: tTypes('col_name'), primary: true, cell: (type) => html`<strong>${ui.userText(type.name)}</strong>` },
        {
          key: 'rates',
          header: tTypes('col_rates'),
          cell: (type) =>
            html`<div>${
              type.bonus_months > 0
                ? tTypes('rates_bonus', { rate: ui.num(f.percent(type.bonus_rate_bp)), base: ui.num(f.percent(type.base_rate_bp)), count: type.bonus_months })
                : tTypes('rates_flat', { rate: ui.num(f.percent(type.base_rate_bp)) })
            }</div><span class="cell-sub">${ui.num(f.months(type.term_months))}</span>`,
        },
        {
          key: 'caps',
          header: tTypes('col_limits'),
          cell: (type) => html`${capLine(tTypes('limit_monthly'), tTypes('no_monthly_cap_line'), type.monthly_cap_agorot)}${capLine(tTypes('limit_total'), tTypes('no_total_cap_line'), type.total_cap_agorot)}`,
        },
        {
          key: 'withdrawal',
          header: tTypes('col_withdrawal'),
          cell: (type) =>
            html`<div>${type.withdrawal_rule === 'penalty' ? tTypes('penalty_short', { count: type.penalty_months }) : tT(type.withdrawal_rule === 'locked' ? 'rule_locked' : 'rule_free')}</div>
              <span class="cell-sub">${type.tax_rate_bp > 0 ? tT('sentence_tax', { rate: ui.num(f.percent(type.tax_rate_bp)) }) : tT('sentence_no_tax')}</span>`,
        },
        {
          key: 'status',
          header: tTypes('col_status'),
          cell: (type) =>
            html`<span class="cluster">${ui.tag({ tone: 'accent', label: tTypes(type.is_goal ? 'kind_goal' : 'kind_long_term') })}${ui.tag({ tone: type.offered ? 'positive' : 'neutral', icon: type.offered ? 'check' : undefined, label: tTypes(type.offered ? 'offered' : 'not_offered') })}</span>`,
        },
      ];
      const dialogs = types.map((type) => {
        const offeredNow = type.offered;
        const wanted = ctx.state === 'stop-dialog' ? type.id === 1 : ctx.state === 'offer-dialog' ? type.id === 4 : false;
        return ui.dialog({
          id: `toggle-type-${type.id}`,
          title: tTypes(offeredNow ? 'stop_title' : 'offer_title', { name: ui.userText(type.name) }),
          closeLabel: tTypes('close'),
          open: wanted,
          body: html`<p>${tTypes(offeredNow ? 'stop_body' : 'offer_body')}</p>`,
          footer: html`${ui.button({ variant: 'secondary', label: tCommon('cancel'), closeDialog: true })}${ui.button({ variant: offeredNow ? 'danger' : 'primary', label: tTypes(offeredNow ? 'stop_offering' : 'offer_again'), action: 'toggleOffer', arg: type.id, closeDialog: true })}`,
        });
      });
      return page(html`<p class="muted">${tTypes('list_hint')}</p>
        ${ui.dataList({
          caption: tTypes('list_caption'),
          columns,
          rows: types,
          headingLevel: 2,
          actionsHeader: tTypes('actions_header'),
          rowAction: (type) =>
            html`${ui.linkButton({ to: paths.parentPlanType(type.id), variant: 'secondary', label: tTypes('edit'), ariaLabel: tTypes('edit_named', { name: type.name }) })}${ui.button({
              variant: 'secondary',
              label: tTypes(type.offered ? 'stop_offering' : 'offer_again'),
              ariaLabel: tTypes(type.offered ? 'stop_offering_named' : 'offer_again_named', { name: type.name }),
              openDialog: `toggle-type-${type.id}`,
            })}`,
          empty: ui.emptyState({ icon: 'plan-types', title: tTypes('empty_title'), body: tTypes('empty_hint') }),
        })}
        ${dialogs}`);
    },
  });

  // ================================================================ Parent Plan Type form (new and edit)
  const TYPE_FORM_STATES = [
    { id: 'name-error', label: { he: 'שם חסר', en: 'Name required' } },
    { id: 'penalty-error', label: { he: 'חודשי קנס חסרים', en: 'Penalty months required' } },
    { id: 'terms-errors', label: { he: 'שגיאות בתנאים', en: 'Errors in the terms' } },
    LOADING,
  ];
  const TYPE_FORM_ERRORS = {
    'name-error': { name: '', submitted: true },
    'penalty-error': { rule: 'penalty', penalty_months: '', submitted: true },
    'terms-errors': { name: '', accepts: [], base_rate: '', term: '300', bonus_months: '3', monthly_cap: '900', monthly_none: false, total_cap: '500', total_none: false, rule: 'penalty', penalty_months: '', submitted: true },
  };

  function planTypeForm(ctx, existing) {
    const isNew = existing === null;
    const back = { to: paths.parentPlanTypes(), label: tTypes('back_to_list') };
    const title = tTypes(isNew ? 'title_new' : 'title_edit');
    if (ctx.state === 'loading') return ui.page({ title, back, body: ui.loadingState({ label: tCommon('loading') }) });
    if (ctx.state === 'error' && !isNew) return ui.page({ title, back, body: ui.errorState({ title: tTypes('load_failed'), detail: tErrors('network') }) });
    const stateValues = TYPE_FORM_ERRORS[ctx.state] || {};
    const base = isNew ? { name: '', description: '', offered: true, ...EMPTY_DRAFT } : { name: existing.name, description: existing.description, offered: existing.offered, ...draftOf(existing) };
    const v = { ...base, ...stateValues, ...(ctx.local.v || {}) };
    const submitted = Boolean(stateValues.submitted || ctx.local.submitted);
    const termErrors = submitted ? validateTerms(v) : {};
    const nameLength = [...v.name.trim()].length;
    const nameError = submitted && (nameLength === 0 ? tTypes('name_required') : nameLength > 100 ? tTypes('name_too_long') : undefined);
    return ui.page({
      title,
      back,
      body: html`<form class="form" novalidate data-action="save">
        <div class="stack stack--loose">
          ${ui.notice({ tone: 'info', body: tTypes('edit_notice') })}
          ${ui.card({
            body: html`<div class="stack stack--loose">
              ${ui.field({ id: 'type-name', label: tTypes('name_label'), error: nameError, control: ui.textInput({ id: 'type-name', name: 'name', value: v.name, invalid: Boolean(nameError) }) })}
              ${ui.field({ id: 'type-description', label: tTypes('description_label'), control: ui.textArea({ id: 'type-description', name: 'description', value: v.description }) })}
              ${termsFields(v, termErrors, 'type')}
              ${ui.checkbox({ label: tTypes('offered_label'), name: 'offered', checked: v.offered })}
            </div>`,
          })}
        </div>
        <div>${ui.button({ type: 'submit', label: tTypes('save') })}</div>
      </form>`,
    });
  }
  const planTypeFormActions = (isNew) => ({
    refresh,
    save(ctx, form) {
      const values = { ...capture(form) };
      const nameLength = [...(values.name || '').trim()].length;
      if (nameLength === 0 || nameLength > 100 || Object.keys(validateTerms(values)).length > 0) return ctx.set({ v: { ...(ctx.local.v || {}), ...values }, submitted: true });
      return ctx.go(paths.parentPlanTypes(), { flash: tTypes(isNew ? 'created' : 'saved') });
    },
  });

  registerScreen({
    id: 'parent-plan-type-new',
    route: '/parent/plan-types/new',
    role: 'parent',
    title: { he: 'סוג תוכנית חדש', en: 'New plan type' },
    states: TYPE_FORM_STATES,
    actions: planTypeFormActions(true),
    render: (ctx) => planTypeForm(ctx, null),
  });

  registerScreen({
    id: 'parent-plan-type',
    route: '/parent/plan-types/:planTypeId',
    role: 'parent',
    title: { he: 'סוג תוכנית', en: 'Plan type' },
    states: [...TYPE_FORM_STATES, ERROR],
    actions: planTypeFormActions(false),
    render(ctx) {
      const existing = planTypeOf(ctx.params.planTypeId);
      if (!existing) return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      return planTypeForm(ctx, existing);
    },
  });
})();
