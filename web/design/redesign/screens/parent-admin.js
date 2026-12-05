/*
  Parent admin: parent-liability, parent-people, parent-security.
  Each FB.registerScreen call with one of these ids replaces the placeholder. Rules: DIRECTION.md, "Rules for screen builders".
  Copy is verbatim from web/src/features/parent-liability, parent-reward-slots (the Bonuses block), parent-people and parent-security.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const W = FB.widgets;
  const data = () => FB.data;
  const tCommon = FB.cat.common;
  const tErrors = FB.cat.errors;

  const LOADING = { id: 'loading', label: { he: 'טוען', en: 'Loading' } };
  const ERROR = { id: 'error', label: { he: 'שגיאת טעינה', en: 'Load error' } };

  // ---------------------------------------------------------------- sample data of these screens
  /** Per plan: [today, end without deposits, end with deposits] as [before tax, after tax] in agorot. Plan ids are those of data.js. */
  FB.data.liability = {
    plans: [
      { plan_id: 1, kid_id: 3, owed_now: [19000, 19000], end_none: [19600, 19600], end_with: [79600, 79600], no_monthly_cap: false },
      { plan_id: 2, kid_id: 4, owed_now: [2000, 2000], end_none: [2100, 2100], end_with: [14100, 14100], no_monthly_cap: true },
      { plan_id: 3, kid_id: 4, owed_now: [26150, 26052], end_none: [28400, 27640], end_with: [60000, 55000], no_monthly_cap: false },
      { plan_id: 4, kid_id: 4, owed_now: [52000, 52000], end_none: [52000, 52000], end_with: [52000, 52000], no_monthly_cap: true },
    ],
    bonuses: {
      paid_total: 12500,
      paid_this_month: 5000,
      waiting: 2500,
      next_month_possible: 20000,
      next_month_automatic_max: 17500,
      kids: [
        { kid_id: 3, monthly_limit: 10000, paid_total: 7500, paid_this_month: 0, waiting: 0, next_month_possible: 7500, next_month_automatic_max: 7500 },
        { kid_id: 4, monthly_limit: 15000, paid_total: 5000, paid_this_month: 5000, waiting: 2500, next_month_possible: 12500, next_month_automatic_max: 10000 },
      ],
    },
  };
  /** The people list: language, active and must-change flags on top of data.js users, plus one deactivated kid. */
  FB.data.people = [
    { id: 1, role: 'parent', username: 'admin', display_name: 'Admin', language: 'en', active: true, must_change_password: false },
    { id: 2, role: 'parent', username: 'dana', display_name: 'Dana', language: 'he', active: true, must_change_password: true },
    { id: 3, role: 'kid', username: 'noa', display_name: 'נועה', language: 'he', active: true, must_change_password: false },
    { id: 4, role: 'kid', username: 'omer', display_name: 'עומר', language: 'he', active: true, must_change_password: false },
    { id: 5, role: 'kid', username: 'yael', display_name: 'יעל', language: 'he', active: false, must_change_password: false },
  ];
  FB.data.policies = {
    parent: { min_length: 10, require_lower: true, require_upper: true, require_digit: true, require_symbol: false, allow_username: false, expiry_days: 180, max_failed_attempts: 5, lock_minutes: 15 },
    kid: { min_length: 6, require_lower: true, require_upper: false, require_digit: true, require_symbol: false, allow_username: false, expiry_days: 0, max_failed_attempts: 5, lock_minutes: 10 },
  };

  // The password-rule sentences and the username error (web/src/lib/i18n/errors.ts).
  const tRules = FB.messages({
    he: {
      username_taken: 'שם המשתמש הזה כבר תפוס.',
      rule_min_length: 'לפחות {count} תווים',
      rule_lower: 'לפחות אות קטנה אחת באנגלית (a–z). אותיות בעברית לא נחשבות לכלל הזה.',
      rule_upper: 'לפחות אות גדולה אחת באנגלית (A–Z). לאותיות בעברית אין גדולות וקטנות, ולכן הן לא נחשבות.',
      rule_digit: 'לפחות ספרה אחת',
      rule_symbol: 'לפחות סימן אחד, כמו ! או ?',
      rule_contains_username: 'הסיסמה לא יכולה לכלול את שם המשתמש',
    },
    en: {
      username_taken: 'That username is already taken.',
      rule_min_length: 'At least {count} characters',
      rule_lower: 'At least one lowercase English letter (a–z). Hebrew letters do not count for this rule.',
      rule_upper: 'At least one uppercase English letter (A–Z). Hebrew has no capitals, so Hebrew letters do not count.',
      rule_digit: 'At least one digit',
      rule_symbol: 'At least one symbol, such as ! or ?',
      rule_contains_username: 'The password cannot contain the username',
    },
  });
  /** The rules that apply under a policy, in the order the app shows them (change-password/rules.ts). */
  function applicableRules(policy) {
    const rules = ['min_length'];
    if (policy.require_lower) rules.push('lower');
    if (policy.require_upper) rules.push('upper');
    if (policy.require_digit) rules.push('digit');
    if (policy.require_symbol) rules.push('symbol');
    if (!policy.allow_username) rules.push('contains_username');
    return rules;
  }
  const ruleText = (rule, policy) => tRules(`rule_${rule}`, { count: policy.min_length });

  // ================================================================ Parent Liability
  const tLiab = FB.messages({
    he: {
      title: 'התחייבויות',
      subtitle: 'מה הבנק חייב היום ומה יהיה חייב בסוף כל תוכנית',
      owed_today: 'חוב היום',
      at_end_no_deposits: 'בסוף כל התוכניות, בלי הפקדות נוספות',
      at_end_with_deposits: 'בסוף כל התוכניות, עם הפקדות חודשיות',
      before_tax: 'לפני מס',
      after_tax: 'אחרי מס',
      explain:
        'המקרה הראשון מניח שלא תהיינה הפקדות נוספות. המקרה השני מניח הפקדה עד התקרה החודשית של כל תוכנית בכל חודש, מוגבלת בתקרה הכוללת שלה. המס נשאר בבנק, לכן הסכומים אחרי מס הם מה שהבנק היה משלם.',
      no_cap_warning:
        'לפחות לתוכנית אחת אין תקרה חודשית, ולכן הסכום "עם הפקדות חודשיות" הוא הנחה ולא מגבלה. בלי תקרה חודשית מניחים את דמי הכיס של הילד, אם התוכנית מקבלת דמי כיס, ואחרת לא מניחים הפקדה.',
      by_plan: 'לפי תוכנית',
      kid: 'ילד',
      plan: 'תוכנית',
      owed_today_col: 'היום',
      end_no_deposits_col: 'בסוף בלי הפקדות',
      end_with_deposits_col: 'בסוף עם הפקדות',
      note: 'הערה',
      no_monthly_cap: 'ללא תקרה חודשית',
      empty_title: 'אין תוכניות עדיין',
      empty_hint: 'כשייפתחו תוכניות לילדים, הן יופיעו כאן.',
    },
    en: {
      title: 'Liability',
      subtitle: 'What the bank owes today and will owe when each plan ends',
      owed_today: 'Owed today',
      at_end_no_deposits: 'When every plan ends, no more deposits',
      at_end_with_deposits: 'When every plan ends, monthly deposits continue',
      before_tax: 'Before tax',
      after_tax: 'After tax',
      explain:
        "The first case assumes no more deposits. The second case assumes a deposit up to each plan's monthly cap every month, limited by its total cap. Tax stays with the bank, so the after-tax figures are what it would pay out.",
      no_cap_warning:
        'At least one plan has no monthly cap, so the "monthly deposits continue" figure is an assumption, not a limit. Without a monthly cap, the kid\'s pocket money is assumed if the plan accepts it; otherwise no deposit is assumed.',
      by_plan: 'By plan',
      kid: 'Kid',
      plan: 'Plan',
      owed_today_col: 'Today',
      end_no_deposits_col: 'End without deposits',
      end_with_deposits_col: 'End with deposits',
      note: 'Note',
      no_monthly_cap: 'No monthly cap',
      empty_title: 'No plans yet',
      empty_hint: 'Plans opened for kids appear here.',
    },
  });
  const tBonus = FB.messages({
    he: {
      liability_heading: 'בונוסים',
      paid_total: 'שולמו עד היום',
      paid_this_month: 'שולמו החודש',
      waiting: 'מחכים לאישור',
      next_month_possible: 'המקסימום שהכללים הפעילים יכולים לשלם בחודש הבא',
      next_month_automatic_max: 'מזה בלי אישור שלך',
      limits_sentence: 'המגבלות החודשיות הן מה שמגביל את הסכום האחרון: כל מה שמעליהן מחכה לאישור.',
      kids_caption: 'בונוסים לפי ילד',
      col_kid: 'ילד',
      col_limit: 'מגבלה חודשית',
      col_paid: 'שולמו',
      col_waiting: 'מחכים לאישור',
      col_next: 'החודש הבא',
      paid_so_far_short: 'עד היום',
      this_month_short: 'החודש',
      at_most_short: 'לכל היותר',
      without_approval_short: 'בלי אישור',
    },
    en: {
      liability_heading: 'Bonuses',
      paid_total: 'Paid so far',
      paid_this_month: 'Paid this month',
      waiting: 'Waiting for approval',
      next_month_possible: 'The most the active rules could pay next month',
      next_month_automatic_max: 'Of which without your approval',
      limits_sentence: 'The monthly limits are what bound the last figure: anything above them waits for your approval.',
      kids_caption: 'Bonuses by kid',
      col_kid: 'Kid',
      col_limit: 'Monthly limit',
      col_paid: 'Paid',
      col_waiting: 'Waiting',
      col_next: 'Next month',
      paid_so_far_short: 'So far',
      this_month_short: 'This month',
      at_most_short: 'At most',
      without_approval_short: 'Without approval',
    },
  });

  const sum = (rows, key, index) => rows.reduce((total, row) => total + row[key][index], 0);

  /** A liability total: the before-tax figure, and the after-tax figure on the total line of the ledger. */
  function totalCard({ title, before, after, big, cls }) {
    return ui.card({
      cls,
      region: true,
      title,
      body: html`${ui.stat({ label: tLiab('before_tax'), value: big ? ui.figure(before) : ui.money(before) })}
        ${ui.defList({ items: [{ term: tLiab('after_tax'), description: ui.money(after), total: true }] })}`,
    });
  }

  /** A projection cell: the before-tax figure over the after-tax one. */
  const figures = (pair) => html`${ui.money(pair[0])}<span class="cell-sub">${tLiab('after_tax')} ${ui.money(pair[1])}</span>`;

  function bonusesBlock() {
    const bonuses = data().liability.bonuses;
    const stats = [
      ['paid_total', bonuses.paid_total],
      ['paid_this_month', bonuses.paid_this_month],
      ['waiting', bonuses.waiting],
      ['next_month_possible', bonuses.next_month_possible],
      ['next_month_automatic_max', bonuses.next_month_automatic_max],
    ];
    const pair = (label, agorot) => html`<span class="cell-sub">${label}</span>${ui.money(agorot)}`;
    const kidName = (kid) => ui.userText(data().user(kid.kid_id).display_name);
    return ui.section({
      id: 'liability-bonuses-heading',
      cls: 'b-12',
      title: tBonus('liability_heading'),
      body: html`<div class="stack">
        ${ui.card({
          body: html`<div class="stat-grid">
              ${stats.map(([key, value], index) => ui.stat({ label: tBonus(key), value: ui.money(value), wide: index >= 3 }))}
            </div>
            <p class="small secondary">${tBonus('limits_sentence')}</p>`,
        })}
        <div>${ui.dataList({
          caption: tBonus('kids_caption'),
          rows: bonuses.kids,
          columns: [
            { key: 'kid', header: tBonus('col_kid'), primary: true, cell: kidName },
            { key: 'limit', header: tBonus('col_limit'), align: 'end', cell: (kid) => ui.money(kid.monthly_limit) },
            { key: 'paid', header: tBonus('col_paid'), align: 'end', cell: (kid) => html`${pair(tBonus('paid_so_far_short'), kid.paid_total)}${pair(tBonus('this_month_short'), kid.paid_this_month)}` },
            { key: 'waiting', header: tBonus('col_waiting'), align: 'end', cell: (kid) => ui.money(kid.waiting) },
            { key: 'next', header: tBonus('col_next'), align: 'end', cell: (kid) => html`${pair(tBonus('at_most_short'), kid.next_month_possible)}${pair(tBonus('without_approval_short'), kid.next_month_automatic_max)}` },
          ],
        })}</div>
      </div>`,
    });
  }

  registerScreen({
    id: 'parent-liability',
    route: '/parent/liability',
    role: 'parent',
    title: { he: 'התחייבויות', en: 'Liability' },
    states: [{ id: 'empty', label: { he: 'אין תוכניות', en: 'No plans' } }, { id: 'no-cap-free', label: { he: 'לכל התוכניות יש תקרה', en: 'Every plan has a cap' } }, LOADING, ERROR],
    render(ctx) {
      const page = (body) => ui.page({ title: tLiab('title'), body });
      if (ctx.state === 'loading') return page(ui.loadingState());
      if (ctx.state === 'error') return page(ui.errorState({ title: tErrors('network') }));
      const subtitle = html`<p class="page-context">${tLiab('subtitle')}</p>`;
      if (ctx.state === 'empty') {
        return page(html`${subtitle}${ui.section({ title: tLiab('by_plan'), body: ui.emptyState({ title: tLiab('empty_title'), body: tLiab('empty_hint'), icon: 'coins' }) })}`);
      }
      const capFree = ctx.state === 'no-cap-free';
      const plans = data().liability.plans.map((plan) => (capFree ? { ...plan, no_monthly_cap: false } : plan));
      const anyUncapped = plans.some((plan) => plan.no_monthly_cap);
      const planLink = (plan) => ui.link({ to: paths.parentPlan(plan.plan_id), cls: 'cell-link', label: ui.userText(data().plan(plan.plan_id).name) });
      const kidLink = (plan) => ui.link({ to: paths.parentKid(plan.kid_id), cls: 'cell-link', label: ui.userText(data().user(plan.kid_id).display_name) });
      const table = ui.section({
        cls: 'b-12',
        title: tLiab('by_plan'),
        body: ui.dataList({
          caption: tLiab('by_plan'),
          rows: plans,
          columns: [
            { key: 'kid', header: tLiab('kid'), cell: kidLink },
            { key: 'plan', header: tLiab('plan'), primary: true, cell: planLink },
            { key: 'owed_now', header: tLiab('owed_today_col'), align: 'end', cell: (plan) => figures(plan.owed_now) },
            { key: 'end_none', header: tLiab('end_no_deposits_col'), align: 'end', cell: (plan) => figures(plan.end_none) },
            { key: 'end_with', header: tLiab('end_with_deposits_col'), align: 'end', cell: (plan) => figures(plan.end_with) },
            { key: 'note', header: tLiab('note'), cell: (plan) => (plan.no_monthly_cap ? ui.tag({ tone: 'warning', icon: 'warning', label: tLiab('no_monthly_cap') }) : '') },
          ],
        }),
      });
      return page(html`${subtitle}<div class="bento">
        ${totalCard({ cls: 'b-5', title: tLiab('owed_today'), before: sum(plans, 'owed_now', 0), after: sum(plans, 'owed_now', 1), big: true })}
        ${totalCard({ cls: 'b-4', title: tLiab('at_end_no_deposits'), before: sum(plans, 'end_none', 0), after: sum(plans, 'end_none', 1) })}
        ${totalCard({ cls: 'b-3', title: tLiab('at_end_with_deposits'), before: sum(plans, 'end_with', 0), after: sum(plans, 'end_with', 1) })}
        ${ui.card({ cls: 'b-7', variant: 'raised', body: html`<p>${tLiab('explain')}</p>` })}
        ${anyUncapped ? html`<div class="b-5">${ui.notice({ tone: 'warning', body: tLiab('no_cap_warning') })}</div>` : ''}
        ${bonusesBlock()}
        ${table}
      </div>`);
    },
  });

  // ================================================================ Parent People
  const tPeople = FB.messages({
    he: {
      title: 'אנשים',
      parents: 'הורים',
      kids: 'ילדים',
      no_kids: 'עדיין אין חשבונות ילדים.',
      col_name: 'שם',
      col_username: 'שם משתמש',
      col_language: 'שפה',
      col_status: 'מצב',
      actions: 'פעולות',
      status_active: 'פעיל',
      status_deactivated: 'מושבת',
      must_choose: 'צריך לבחור סיסמה חדשה',
      add_person: 'הוספת אדם',
      add_submit: 'הוספה',
      role: 'תפקיד',
      role_parent: 'הורה',
      role_kid: 'ילד',
      display_name: 'שם תצוגה',
      username: 'שם משתמש',
      username_hint: 'הכי קל להקליד: אותיות באנגלית ללא רווחים',
      temporary_password: 'סיסמה זמנית',
      temporary_password_note: 'האדם יבחר סיסמה משלו בכניסה הראשונה',
      rules_title: 'מה הסיסמה צריכה להכיל',
      rule_not_met: '(לא מתקיים)',
      added: 'החשבון נוסף. האדם יבחר סיסמה משלו בכניסה הראשונה.',
      edit: 'עריכה',
      edit_title: 'עריכת פרטים',
      reset: 'איפוס סיסמה',
      reset_title: 'איפוס סיסמה עבור {name}',
      reset_submit: 'איפוס סיסמה',
      reset_note: 'בכניסה הבאה האדם יבחר סיסמה משלו.',
      reset_done: 'הסיסמה של {name} אופסה. בכניסה הבאה צריך לבחור סיסמה חדשה.',
      deactivate: 'השבתה',
      reactivate: 'הפעלה',
      deactivate_title: 'השבתת {name}',
      reactivate_title: 'הפעלת {name}',
      deactivate_body: 'אחרי ההשבתה אי אפשר להיכנס לחשבון הזה.',
      reactivate_body: 'אחרי ההפעלה אפשר להיכנס לחשבון הזה שוב.',
      self_deactivate: 'אי אפשר להשבית את החשבון שלך.',
      reset_unavailable: 'חוקי הסיסמה לא נטענו',
      field_required: 'צריך למלא את השדה',
      field_too_long: 'אפשר עד {max} תווים',
      change_password: 'החלפת סיסמה',
      close: 'סגירה',
    },
    en: {
      title: 'People',
      parents: 'Parents',
      kids: 'Kids',
      no_kids: 'There are no kid accounts yet.',
      col_name: 'Name',
      col_username: 'Username',
      col_language: 'Language',
      col_status: 'Status',
      actions: 'Actions',
      status_active: 'Active',
      status_deactivated: 'Deactivated',
      must_choose: 'Must choose a new password',
      add_person: 'Add a person',
      add_submit: 'Add person',
      role: 'Role',
      role_parent: 'Parent',
      role_kid: 'Kid',
      display_name: 'Display name',
      username: 'Username',
      username_hint: 'Easiest to type: English letters, no spaces',
      temporary_password: 'Temporary password',
      temporary_password_note: 'They choose their own at first sign-in',
      rules_title: 'What the password needs',
      rule_not_met: '(not met)',
      added: 'The account was added. They choose their own password at first sign-in.',
      edit: 'Edit',
      edit_title: 'Edit details',
      reset: 'Reset password',
      reset_title: 'Reset password for {name}',
      reset_submit: 'Reset password',
      reset_note: 'At the next sign-in they choose their own password.',
      reset_done: "{name}'s password was reset. At the next sign-in they must choose a new password.",
      deactivate: 'Deactivate',
      reactivate: 'Activate',
      deactivate_title: 'Deactivate {name}?',
      reactivate_title: 'Activate {name}?',
      deactivate_body: 'After deactivation this account cannot sign in.',
      reactivate_body: 'After activation this account can sign in again.',
      self_deactivate: 'You cannot deactivate your own account.',
      reset_unavailable: 'The password rules did not load',
      field_required: 'This field is required',
      field_too_long: 'Up to {max} characters',
      change_password: 'Change password',
      close: 'Close',
    },
  });

  /** Which dialog each viewer state opens, and for whom (ids from FB.data.people). */
  const PEOPLE_DIALOG_STATES = {
    'add-dialog': { kind: 'add', role: 'kid' },
    'add-parent': { kind: 'add', role: 'parent' },
    'add-taken': { kind: 'add', role: 'kid', error: 'taken' },
    'add-required': { kind: 'add', role: 'kid', error: 'required' },
    'add-rules-failed': { kind: 'add', role: 'kid', error: 'rules' },
    'edit-dialog': { kind: 'edit', target: 2 },
    'reset-dialog': { kind: 'reset', target: 3 },
    'reset-rules-failed': { kind: 'reset', target: 3, error: 'rules' },
    'deactivate-dialog': { kind: 'status', target: 4 },
    'activate-dialog': { kind: 'status', target: 5 },
  };

  const peopleName = (user) => ui.userText(user.display_name);
  const peopleById = (id) => data().people.find((user) => user.id === Number(id));

  /** The rules of one policy; the ones the server refused carry "(not met)". */
  function rulesList(policy, failed) {
    return html`<div class="preview">
      <p class="label">${tPeople('rules_title')}</p>
      <ul class="stack stack--tight">${applicableRules(policy).map(
        (rule) => html`<li class="small">${ruleText(rule, policy)}${failed.includes(rule) ? html` ${ui.tag({ tone: 'negative', icon: 'error', label: tPeople('rule_not_met') })}` : ''}</li>`,
      )}</ul>
    </div>`;
  }

  registerScreen({
    id: 'parent-people',
    route: '/parent/people',
    role: 'parent',
    title: { he: 'אנשים', en: 'People' },
    states: [
      { id: 'add-dialog', label: { he: 'חלון הוספה (ילד)', en: 'Add dialog (kid)' } },
      { id: 'add-parent', label: { he: 'חלון הוספה (הורה)', en: 'Add dialog (parent)' } },
      { id: 'add-taken', label: { he: 'הוספה: שם משתמש תפוס', en: 'Add: username taken' } },
      { id: 'add-required', label: { he: 'הוספה: שדות חסרים', en: 'Add: required fields' } },
      { id: 'add-rules-failed', label: { he: 'הוספה: הסיסמה לא עומדת בכללים', en: 'Add: password rules not met' } },
      { id: 'edit-dialog', label: { he: 'חלון עריכה', en: 'Edit dialog' } },
      { id: 'reset-dialog', label: { he: 'חלון איפוס סיסמה', en: 'Reset password dialog' } },
      { id: 'reset-rules-failed', label: { he: 'איפוס: הסיסמה לא עומדת בכללים', en: 'Reset: password rules not met' } },
      { id: 'deactivate-dialog', label: { he: 'חלון השבתה', en: 'Deactivate dialog' } },
      { id: 'activate-dialog', label: { he: 'חלון הפעלה', en: 'Activate dialog' } },
      { id: 'reset-unavailable', label: { he: 'חוקי הסיסמה של הילדים לא נטענו', en: "Kids' password rules did not load" } },
      { id: 'no-kids', label: { he: 'בלי חשבונות ילדים', en: 'No kid accounts' } },
      LOADING,
      ERROR,
    ],
    actions: {
      open(ctx, element) {
        const [kind, id] = element.getAttribute('data-arg').split(':');
        ctx.set({ dialog: kind, target: id ? Number(id) : undefined, form: { role: 'kid', username: '', display_name: '', password: '' }, errors: undefined });
      },
      closeDialog(ctx) {
        ctx.set({ dialog: null });
      },
      field(ctx, element) {
        const form = ctx.local.form || (ctx.local.form = { role: 'kid', username: '', display_name: '', password: '' });
        form[element.name] = element.value;
        if (element.name === 'role') ctx.patch('#add-rules', rulesList(data().policies[element.value], []));
      },
      addPerson(ctx) {
        const form = ctx.local.form || {};
        const username = (form.username || '').trim();
        const errors = {};
        if (!username) errors.username = tPeople('field_required');
        else if (data().people.some((user) => user.username === username.toLowerCase())) errors.username = tRules('username_taken');
        if (!(form.display_name || '').trim()) errors.display_name = tPeople('field_required');
        if (errors.username || errors.display_name) return ctx.set({ dialog: 'add', errors });
        return ctx.go(paths.parentPeople(), { flash: tPeople('added') });
      },
      saveEdit(ctx) {
        ctx.set({ dialog: null });
      },
      resetPassword(ctx, element) {
        const user = peopleById(element.getAttribute('data-arg'));
        ctx.go(paths.parentPeople(), { flash: tPeople('reset_done', { name: peopleName(user) }) });
      },
      changeStatus(ctx, element) {
        const id = Number(element.getAttribute('data-arg'));
        const active = { ...(ctx.local.active || {}) };
        const user = peopleById(id);
        active[id] = !(id in active ? active[id] : user.active);
        ctx.set({ dialog: null, active });
      },
    },
    render(ctx) {
      const addButton = ui.button({ label: tPeople('add_person'), action: 'open', arg: 'add' });
      if (ctx.state === 'loading') return ui.page({ title: tPeople('title'), body: ui.loadingState() });
      if (ctx.state === 'error') return ui.page({ title: tPeople('title'), body: ui.errorState({ title: tPeople('title'), detail: tErrors('network') }) });

      const people = data().people.map((user) => {
        const override = ctx.local.active && user.id in ctx.local.active ? ctx.local.active[user.id] : user.active;
        return { ...user, active: override };
      });
      const parents = people.filter((user) => user.role === 'parent');
      const kids = ctx.state === 'no-kids' ? [] : people.filter((user) => user.role === 'kid');
      const me = data().me.parent;
      const kidsPolicyMissing = ctx.state === 'reset-unavailable';

      const tags = (user) =>
        html`<span class="cell-tags">${ui.tag({ tone: user.active ? 'positive' : 'neutral', icon: user.active ? 'check' : undefined, label: tPeople(user.active ? 'status_active' : 'status_deactivated') })}${user.must_change_password ? ui.tag({ tone: 'warning', icon: 'warning', label: tPeople('must_choose') }) : ''}</span>`;
      const shared = [
        { key: 'username', header: tPeople('col_username'), cell: (user) => html`<bdi dir="ltr">${user.username}</bdi>` },
        { key: 'language', header: tPeople('col_language'), cell: (user) => tCommon(user.language === 'he' ? 'language_he' : 'language_en') },
        { key: 'status', header: tPeople('col_status'), cell: tags },
      ];
      const parentColumns = [{ key: 'name', header: tPeople('col_name'), primary: true, cell: peopleName }, ...shared];
      const kidColumns = [
        { key: 'name', header: tPeople('col_name'), primary: true, cell: (user) => ui.link({ to: paths.parentKid(user.id), cls: 'cell-link', label: peopleName(user) }) },
        ...shared,
      ];

      const resetControl = (user) =>
        user.role === 'kid' && kidsPolicyMissing
          ? ui.unavailable({ label: tPeople('reset'), reason: tPeople('reset_unavailable') })
          : ui.button({ variant: 'secondary', label: tPeople('reset'), action: 'open', arg: `reset:${user.id}` });
      const statusControl = (user, isSelf) =>
        isSelf
          ? ui.unavailable({ label: tPeople(user.active ? 'deactivate' : 'reactivate'), reason: tPeople('self_deactivate') })
          : ui.button({ variant: user.active ? 'danger' : 'secondary', label: tPeople(user.active ? 'deactivate' : 'reactivate'), action: 'open', arg: `status:${user.id}` });
      const parentActions = (user) => {
        const isSelf = user.id === me.id;
        return html`${ui.button({ variant: 'secondary', label: tPeople('edit'), action: 'open', arg: `edit:${user.id}` })}${
          isSelf ? ui.linkButton({ to: paths.changePassword(), variant: 'secondary', label: tPeople('change_password') }) : resetControl(user)
        }${statusControl(user, isSelf)}`;
      };
      const kidActions = (user) => html`${resetControl(user)}${statusControl(user, false)}`;

      // The dialog to show: the one the person opened, else the one of the viewer state.
      const fromState = PEOPLE_DIALOG_STATES[ctx.state];
      const kind = ctx.local.dialog !== undefined ? ctx.local.dialog : fromState && fromState.kind;
      const targetId = ctx.local.dialog !== undefined ? ctx.local.target : fromState && fromState.target;
      const target = targetId ? people.find((user) => user.id === targetId) : undefined;
      const stateError = ctx.local.dialog !== undefined ? undefined : fromState && fromState.error;
      const form = ctx.local.form || { role: (fromState && fromState.role) || 'kid', username: '', display_name: '', password: '' };
      if (ctx.local.dialog === undefined && fromState && fromState.kind === 'add') {
        if (stateError === 'taken') Object.assign(form, { username: 'noa', display_name: 'Noam' });
        if (stateError === 'rules') Object.assign(form, { username: 'noam', display_name: 'Noam', password: 'abc' });
      }
      const fieldErrors = ctx.local.errors || (stateError === 'taken' ? { username: tRules('username_taken') } : stateError === 'required' ? { username: tPeople('field_required'), display_name: tPeople('field_required') } : {});
      const closeLabel = tPeople('close');
      const cancel = ui.button({ variant: 'secondary', label: tCommon('cancel'), action: 'closeDialog', closeDialog: true });
      const name = target ? peopleName(target) : '';

      const addDialog = ui.dialog({
        id: 'people-add',
        title: tPeople('add_person'),
        closeLabel,
        open: kind === 'add',
        body: html`<div class="form">
          ${ui.field({ id: 'add-role', label: tPeople('role'), control: ui.select({ id: 'add-role', name: 'role', action: 'field', value: form.role, options: [{ value: 'kid', label: tPeople('role_kid') }, { value: 'parent', label: tPeople('role_parent') }] }) })}
          ${ui.field({ id: 'add-username', label: tPeople('username'), hint: tPeople('username_hint'), error: fieldErrors.username, control: ui.textInput({ id: 'add-username', name: 'username', value: form.username, action: 'field', autocomplete: 'off', invalid: Boolean(fieldErrors.username) }) })}
          ${ui.field({ id: 'add-display-name', label: tPeople('display_name'), error: fieldErrors.display_name, control: ui.textInput({ id: 'add-display-name', name: 'display_name', value: form.display_name, action: 'field', invalid: Boolean(fieldErrors.display_name) }) })}
          ${ui.field({ id: 'add-password', label: tPeople('temporary_password'), hint: tPeople('temporary_password_note'), control: ui.textInput({ id: 'add-password', name: 'password', value: form.password, action: 'field', autocomplete: 'off' }) })}
          <div id="add-rules">${rulesList(data().policies[form.role], stateError === 'rules' ? ['min_length', 'upper', 'digit'] : [])}</div>
        </div>`,
        footer: html`${cancel}${ui.button({ label: tPeople('add_submit'), action: 'addPerson' })}`,
      });
      const editDialog = ui.dialog({
        id: 'people-edit',
        title: tPeople('edit_title'),
        closeLabel,
        open: kind === 'edit',
        body: html`<div class="form">
          ${ui.field({ id: 'edit-display-name', label: tPeople('display_name'), control: ui.textInput({ id: 'edit-display-name', value: target ? target.display_name : '' }) })}
          ${ui.field({ id: 'edit-language', label: tPeople('col_language'), control: ui.select({ id: 'edit-language', value: target ? target.language : 'he', options: [{ value: 'he', label: tCommon('language_he') }, { value: 'en', label: tCommon('language_en') }] }) })}
        </div>`,
        footer: html`${cancel}${ui.button({ label: tCommon('save'), action: 'saveEdit' })}`,
      });
      const resetPolicy = target && data().policies[target.role];
      const resetDialog = ui.dialog({
        id: 'people-reset',
        title: tPeople('reset_title', { name }),
        closeLabel,
        open: kind === 'reset',
        body: html`<div class="form">
          ${ui.field({ id: 'reset-password', label: tPeople('temporary_password'), hint: tPeople('reset_note'), control: ui.textInput({ id: 'reset-password', autocomplete: 'off', value: stateError === 'rules' ? 'abc' : '' }) })}
          ${resetPolicy ? rulesList(resetPolicy, stateError === 'rules' ? ['min_length', 'digit'] : []) : ''}
        </div>`,
        footer: html`${cancel}${ui.button({ label: tPeople('reset_submit'), action: 'resetPassword', arg: target ? target.id : '' })}`,
      });
      const statusDialog = ui.dialog({
        id: 'people-status',
        title: tPeople(target && target.active ? 'deactivate_title' : 'reactivate_title', { name }),
        closeLabel,
        open: kind === 'status',
        body: html`<p>${tPeople(target && target.active ? 'deactivate_body' : 'reactivate_body')}</p>`,
        footer: html`${cancel}${ui.button({ variant: target && target.active ? 'danger' : 'primary', label: tPeople(target && target.active ? 'deactivate' : 'reactivate'), action: 'changeStatus', arg: target ? target.id : '' })}`,
      });

      return ui.page({
        title: tPeople('title'),
        actions: addButton,
        body: html`<div class="bento">
          ${ui.section({ id: 'people-parents', cls: 'b-12', title: tPeople('parents'), body: ui.dataList({ caption: tPeople('parents'), columns: parentColumns, rows: parents, rowAction: parentActions, actionsHeader: tPeople('actions') }) })}
          ${ui.section({
            id: 'people-kids',
            cls: 'b-12',
            title: tPeople('kids'),
            body: ui.dataList({ caption: tPeople('kids'), columns: kidColumns, rows: kids, rowAction: kidActions, actionsHeader: tPeople('actions'), empty: html`<p class="muted">${tPeople('no_kids')}</p>` }),
          })}
        </div>${addDialog}${editDialog}${resetDialog}${statusDialog}`,
      });
    },
  });

  // ================================================================ Parent Security
  const tSec = FB.messages({
    he: {
      title: 'אבטחה',
      subtitle: 'מדיניות סיסמאות נפרדת להורים ולילדים',
      tighten_title: 'הידוק המדיניות',
      tighten_body: 'אם סיסמה כבר לא עומדת בכללים, בכניסה הבאה צריך יהיה לבחור סיסמה חדשה.',
      parents: 'הורים',
      kids: 'ילדים',
      min_length: 'אורך מינימלי',
      types_legend: 'סוגי תווים נדרשים',
      lower: 'אות קטנה באנגלית (a–z)',
      upper: 'אות גדולה באנגלית (A–Z)',
      digit: 'ספרה',
      symbol: 'סימן',
      allow_username: 'הסיסמה יכולה לכלול את שם המשתמש',
      expiry_days: 'תוקף בימים',
      expiry_hint: '0 פירושו ללא תפוגה',
      max_failed_attempts: 'ניסיונות כושלים עד נעילה',
      lock_minutes: 'משך הנעילה בדקות',
      rules_title: 'הכללים לסיסמה',
      save: 'שמירת מדיניות',
      saving: 'שומרים…',
      saved: 'המדיניות נשמרה.',
      out_of_range: 'יש להזין מספר שלם מ־{min} עד {max}.',
      policy_missing: 'לא הצלחנו לטעון את המדיניות הזו.',
    },
    en: {
      title: 'Security',
      subtitle: 'One password policy for parents and one for kids',
      tighten_title: 'Tightening a policy',
      tighten_body: 'A user whose password no longer meets the rules must choose a new one at the next sign-in.',
      parents: 'Parents',
      kids: 'Kids',
      min_length: 'Minimum length',
      types_legend: 'Required character types',
      lower: 'Lowercase English letter (a–z)',
      upper: 'Uppercase English letter (A–Z)',
      digit: 'Digit',
      symbol: 'Symbol',
      allow_username: 'The password may contain the username',
      expiry_days: 'Expiry in days',
      expiry_hint: '0 means the password never expires',
      max_failed_attempts: 'Failed attempts before the lock',
      lock_minutes: 'Lock time in minutes',
      rules_title: 'Password rules',
      save: 'Save policy',
      saving: 'Saving…',
      saved: 'Policy saved.',
      out_of_range: 'Enter a whole number from {min} to {max}.',
      policy_missing: 'This policy could not be loaded.',
    },
  });
  const LIMITS = { min_length: [4, 128], expiry_days: [0, 3650], max_failed_attempts: [1, 100], lock_minutes: [1, 1440] };
  const NUMERIC = Object.keys(LIMITS);
  const BOXES = ['require_lower', 'require_upper', 'require_digit', 'require_symbol'];
  const BOX_LABEL = { require_lower: 'lower', require_upper: 'upper', require_digit: 'digit', require_symbol: 'symbol' };
  const draftOf = (policy) => ({ ...policy, ...Object.fromEntries(NUMERIC.map((key) => [key, String(policy[key])])) });
  const parseWhole = (text) => (/^\d+$/.test(String(text).trim()) ? Number(String(text).trim()) : null);
  const outOfRange = (draft) => NUMERIC.filter((key) => { const n = parseWhole(draft[key]); return n === null || n < LIMITS[key][0] || n > LIMITS[key][1]; });

  /** The draft state of both roles, created on first render; a viewer state starts from a different point. */
  function securityState(ctx) {
    if (!ctx.local.drafts) {
      const policies = data().policies;
      ctx.local.saved = { parent: { ...policies.parent }, kid: { ...policies.kid } };
      ctx.local.drafts = { parent: draftOf(policies.parent), kid: draftOf(policies.kid) };
      ctx.local.attempted = {};
      ctx.local.justSaved = {};
      if (ctx.state === 'invalid') {
        ctx.local.drafts.parent.expiry_days = '4000';
        ctx.local.drafts.parent.lock_minutes = '';
        ctx.local.attempted.parent = true;
      }
      if (ctx.state === 'saved') ctx.local.justSaved.kid = true;
      if (ctx.state === 'changed') {
        ctx.local.drafts.parent.min_length = '12';
        ctx.local.drafts.parent.require_symbol = true;
      }
    }
    return ctx.local;
  }
  /** The policy the rules preview shows: the typed values, with the last valid length kept while the number is not valid. */
  function rulePolicy(saved, draft) {
    const typed = parseWhole(draft.min_length);
    const valid = typed !== null && typed >= LIMITS.min_length[0] && typed <= LIMITS.min_length[1];
    return { ...saved, min_length: valid ? typed : saved.min_length, ...Object.fromEntries(BOXES.map((key) => [key, draft[key]])), allow_username: draft.allow_username };
  }
  const securityRules = (saved, draft) => html`<ul class="stack stack--tight" aria-label="${tSec('rules_title')}">${applicableRules(rulePolicy(saved, draft)).map((rule) => html`<li class="small">${ruleText(rule, rulePolicy(saved, draft))}</li>`)}</ul>`;
  const securitySave = (state, role) => {
    const changed = JSON.stringify(state.drafts[role]) !== JSON.stringify(draftOf(state.saved[role]));
    return ui.button({ label: tSec('save'), action: 'save', arg: role, disabled: !changed });
  };

  function policyCard(ctx, role, title) {
    const state = securityState(ctx);
    const draft = state.drafts[role];
    const invalid = state.attempted[role] ? outOfRange(draft) : [];
    const number = (key, label, hint) =>
      ui.field({
        id: `${role}-${key}`,
        label,
        hint,
        error: invalid.includes(key) ? tSec('out_of_range', { min: LIMITS[key][0], max: LIMITS[key][1] }) : undefined,
        control: ui.numberInput({ id: `${role}-${key}`, name: `${role}.${key}`, value: draft[key], action: 'edit', cls: 'input--short', invalid: invalid.includes(key) }),
      });
    const box = (key, label) => ui.checkbox({ label, name: `${role}.${key}`, checked: draft[key], action: 'edit' });
    return ui.card({
      cls: 'b-6',
      region: true,
      title,
      body: html`<div class="form">
        ${number('min_length', tSec('min_length'))}
        <fieldset class="field"><legend>${tSec('types_legend')}</legend><div class="choices">${BOXES.map((key) => box(key, tSec(BOX_LABEL[key])))}</div></fieldset>
        ${box('allow_username', tSec('allow_username'))}
        ${number('expiry_days', tSec('expiry_days'), tSec('expiry_hint'))}
        ${number('max_failed_attempts', tSec('max_failed_attempts'))}
        ${number('lock_minutes', tSec('lock_minutes'))}
        <div class="preview"><p class="label">${tSec('rules_title')}</p><div id="rules-${role}">${securityRules(state.saved[role], draft)}</div></div>
        ${state.justSaved[role] ? ui.notice({ tone: 'success', body: tSec('saved') }) : ''}
        <div id="save-${role}">${securitySave(state, role)}</div>
      </div>`,
    });
  }

  registerScreen({
    id: 'parent-security',
    route: '/parent/security',
    role: 'parent',
    title: { he: 'אבטחה', en: 'Security' },
    states: [
      { id: 'changed', label: { he: 'שינויים שלא נשמרו', en: 'Unsaved changes' } },
      { id: 'invalid', label: { he: 'מספרים מחוץ לטווח', en: 'Numbers out of range' } },
      { id: 'saved', label: { he: 'המדיניות נשמרה', en: 'Policy saved' } },
      { id: 'policy-missing', label: { he: 'מדיניות הילדים לא נטענה', en: "Kids' policy did not load" } },
      LOADING,
      ERROR,
    ],
    actions: {
      edit(ctx, element) {
        const [role, key] = element.name.split('.');
        const state = securityState(ctx);
        state.drafts[role][key] = element.type === 'checkbox' ? element.checked : element.value;
        state.justSaved[role] = false;
        ctx.patch(`#rules-${role}`, securityRules(state.saved[role], state.drafts[role]));
        ctx.patch(`#save-${role}`, securitySave(state, role));
      },
      save(ctx, element) {
        const role = element.getAttribute('data-arg');
        const state = securityState(ctx);
        state.attempted[role] = true;
        if (outOfRange(state.drafts[role]).length === 0) {
          const draft = state.drafts[role];
          state.saved[role] = { ...draft, ...Object.fromEntries(NUMERIC.map((key) => [key, Number(draft[key])])) };
          state.attempted[role] = false;
          state.justSaved[role] = true;
        }
        ctx.set({});
      },
    },
    render(ctx) {
      const page = (body) => ui.page({ title: tSec('title'), body });
      if (ctx.state === 'loading') return page(ui.loadingState());
      if (ctx.state === 'error') return page(ui.errorState({ title: tErrors('network') }));
      const kidCard = ctx.state === 'policy-missing' ? ui.card({ cls: 'b-6', body: ui.errorState({ title: tSec('policy_missing') }) }) : policyCard(ctx, 'kid', tSec('kids'));
      return page(html`<p class="page-context">${tSec('subtitle')}</p>
        <div class="bento bento--top">
          <div class="b-12">${ui.notice({ tone: 'warning', title: tSec('tighten_title'), body: tSec('tighten_body') })}</div>
          ${policyCard(ctx, 'parent', tSec('parents'))}${kidCard}
        </div>`);
    },
  });
})();
