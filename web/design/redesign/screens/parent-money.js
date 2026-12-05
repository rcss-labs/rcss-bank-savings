/*
  Parent money forms: parent-withdraw, parent-pay-out, parent-roll-over, parent-bonus, parent-reverse, parent-request-approve.
  Each FB.registerScreen call with one of these ids replaces the placeholder. Rules: DIRECTION.md, "Rules for screen builders".
  The pattern is parent-deposit in reference.js. Copy is verbatim from money-forms, bonus-form and parent-requests messages.ts.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const W = FB.widgets;
  const data = () => FB.data;
  const tEntries = FB.cat.entries;
  const tCommon = FB.cat.common;
  const tErrors = FB.cat.errors;

  // ---------------------------------------------------------------- copy
  const tMoney = FB.messages({
    he: {
      withdraw_amount: 'סכום להוצאה מהתוכנית (₪)',
      withdraw_amount_hint: 'הקנס והמס יורדים מהסכום הזה',
      withdraw_whole_balance: 'כל היתרה',
      withdraw_over_balance: 'הסכום גדול מהיתרה בתוכנית ({balance})',
      withdraw_recorded_today: 'יירשם היום, {date}',
      withdraw_preview_empty: 'אחרי שמקלידים סכום תופיע כאן ההשפעה של המשיכה.',
      withdraw_taken_out: 'יוצא מהתוכנית',
      withdraw_penalty: 'קנס',
      withdraw_penalty_hint: 'ריבית שהתוכנית מאבדת על משיכה מוקדמת',
      withdraw_tax: 'מס',
      withdraw_tax_hint: 'על חלק הרווח: {profit}',
      withdraw_new_balance: 'יתרה חדשה',
      withdraw_cash: 'מזומן למסירה',
      withdraw_confirm: 'אישור משיכה',
      withdraw_done: 'נרשמה משיכה של {amount}. למסור {cash} במזומן.',
      payout_title: 'פדיון תוכנית',
      payout_amount: 'סכום לפדיון (₪)',
      payout_amount_hint: 'ברירת המחדל היא כל היתרה. אפשר להקליד סכום קטן יותר',
      payout_preview_empty: 'אחרי שמקלידים סכום תופיע כאן ההשפעה של הפדיון.',
      payout_paid_out: 'סכום שנפדה',
      payout_closes: 'היתרה תגיע לאפס, ולכן התוכנית תיסגר.',
      payout_confirm: 'אישור פדיון',
      payout_done: 'נרשם פדיון של {amount}. למסור {cash} במזומן.',
      payout_not_matured: 'אפשר לפדות רק תוכנית שהבשילה ועדיין יש בה כסף. התוכנית הזו עדיין לא הבשילה, או שאין בה יתרה.',
      rollover_title: 'העברה לתוכנית חדשה',
      rollover_amount: 'סכום להעברה (₪)',
      rollover_amount_hint: 'ברירת המחדל היא כל היתרה. אם מקלידים פחות, השאר נשאר בתוכנית הזו',
      rollover_target: 'לתוכנית',
      rollover_target_hint: 'התקרות והמקורות של התוכנית החדשה חלים',
      rollover_target_placeholder: 'בחירת תוכנית',
      rollover_no_target_title: 'אין תוכנית שאפשר להעביר אליה',
      rollover_no_target: 'העברה נכנסת לתוכנית פעילה אחרת שמקבלת כסף מתוכנית אחרת. צריך לפתוח תוכנית כזו, ואז לחזור לכאן.',
      rollover_open_plan: 'פתיחת תוכנית',
      rollover_tax_legend: 'מה עושים עם המס',
      rollover_charge: 'לגבות מס',
      rollover_waive: 'לוותר על המס',
      rollover_charge_detail: 'מס {tax}. התוכנית החדשה מקבלת {cash}. נשארים כאן {balance}.',
      rollover_waive_detail: 'המס נמחל לתמיד ({tax}). התוכנית החדשה מקבלת {cash}. נשארים כאן {balance}.',
      rollover_waive_detail_no_tax: 'לא היה מס בכל מקרה. התוכנית החדשה מקבלת {cash}. נשארים כאן {balance}.',
      rollover_outcome_loading: 'בחישוב…',
      rollover_preview_empty: 'אחרי שבוחרים תוכנית, מקלידים סכום ובוחרים מה לעשות עם המס, תופיע כאן התוצאה.',
      rollover_title_charge: 'התוצאה לפי הבחירה: לגבות מס',
      rollover_title_waive: 'התוצאה לפי הבחירה: לוותר על המס',
      rollover_leaves: 'סכום שיוצא מהתוכנית',
      rollover_tax_waived: 'מס שנמחל לתמיד',
      rollover_stays: 'נשאר בתוכנית הזו',
      rollover_arrives: 'התוכנית החדשה מקבלת',
      rollover_confirm: 'אישור העברה',
      rollover_done: 'נרשמה העברה של {cash} אל {name}.',
      rollover_not_active: 'התוכנית הזו עדיין לא הבשילה, או שהתוכנית שנבחרה כבר לא פעילה.',
      rollover_pay_out_instead: 'פדיון התוכנית במקום זאת',
      rollover_cap_exceeded: 'התוכנית {name} לא יכולה לקבל את הסכום הזה: הוא גדול ממה שמותר בה.',
      reverse_title: 'ביטול רשומה',
      reverse_entry_heading: 'הרשומה לביטול',
      reverse_note: 'סיבה (לא חובה)',
      reverse_row: 'ביטול {kind}',
      reverse_rollover_deposit: 'אי אפשר לבטל לבדה הפקדה שהגיעה מהעברה. צריך לבטל את הפדיון שממנו היא הגיעה.',
      reverse_not_recalculated: 'ריבית שכבר נרשמה לא מחושבת מחדש. אפשר לבטל רשומה פעם אחת בלבד.',
      reverse_confirm: 'אישור ביטול',
      reverse_done: 'הרשומה בוטלה.',
      reverse_negative_balance: 'הכסף מהרשומה הזו כבר שימש, ולכן ביטולה יוריד את היתרה מתחת לאפס.',
    },
    en: {
      withdraw_amount: 'Amount to take out of the plan (₪)',
      withdraw_amount_hint: 'The penalty and tax come out of this amount',
      withdraw_whole_balance: 'Whole balance',
      withdraw_over_balance: 'The amount is more than the plan’s balance ({balance})',
      withdraw_recorded_today: 'Will be recorded today, {date}',
      withdraw_preview_empty: 'Once you type an amount, the effect of the withdrawal shows here.',
      withdraw_taken_out: 'Taken out of the plan',
      withdraw_penalty: 'Penalty',
      withdraw_penalty_hint: 'Interest the plan forfeits for leaving early',
      withdraw_tax: 'Tax',
      withdraw_tax_hint: 'Charged on a profit part of {profit}',
      withdraw_new_balance: 'New balance',
      withdraw_cash: 'Cash to hand over',
      withdraw_confirm: 'Confirm withdrawal',
      withdraw_done: 'Recorded a withdrawal of {amount}. Hand over {cash} in cash.',
      payout_title: 'Pay out a plan',
      payout_amount: 'Amount to pay out (₪)',
      payout_amount_hint: 'Starts as the whole balance. Type less to pay out only part of it',
      payout_preview_empty: 'Once you type an amount, the effect of the payout shows here.',
      payout_paid_out: 'Paid out',
      payout_closes: 'This closes the plan.',
      payout_confirm: 'Confirm payout',
      payout_done: 'Recorded a payout of {amount}. Hand over {cash} in cash.',
      payout_not_matured: 'Only a matured plan can be paid out. This plan has not matured yet, or has no money left.',
      rollover_title: 'Roll a plan over',
      rollover_amount: 'Amount to move (₪)',
      rollover_amount_hint: 'Starts as the whole balance. If you type less, the rest stays in this plan',
      rollover_target: 'Into plan',
      rollover_target_hint: 'The new plan’s caps and accepted sources apply',
      rollover_target_placeholder: 'Choose a plan',
      rollover_no_target_title: 'There is no plan to move the money into',
      rollover_no_target: 'A rollover goes into another active plan that accepts moved money. Open one first, then come back.',
      rollover_open_plan: 'Open a plan',
      rollover_tax_legend: 'What to do about the tax',
      rollover_charge: 'Charge tax',
      rollover_waive: 'Waive the tax',
      rollover_charge_detail: 'Tax {tax}. The new plan receives {cash}. This plan keeps {balance}.',
      rollover_waive_detail: 'The tax is forgiven for good ({tax}). The new plan receives {cash}. This plan keeps {balance}.',
      rollover_waive_detail_no_tax: 'No tax would have applied anyway. The new plan receives {cash}. This plan keeps {balance}.',
      rollover_outcome_loading: 'Calculating…',
      rollover_preview_empty: 'Once you choose a plan, type an amount and choose what to do about the tax, the outcome shows here.',
      rollover_title_charge: 'Outcome for the selection: charge tax',
      rollover_title_waive: 'Outcome for the selection: waive the tax',
      rollover_leaves: 'Leaves this plan',
      rollover_tax_waived: 'Tax waived for good',
      rollover_stays: 'Stays in this plan',
      rollover_arrives: 'The new plan receives',
      rollover_confirm: 'Confirm rollover',
      rollover_done: 'Moved {cash} into {name}.',
      rollover_not_active: 'This plan has not matured yet, or the chosen plan is no longer active.',
      rollover_pay_out_instead: 'Pay out the plan instead',
      rollover_cap_exceeded: 'The plan {name} cannot take this amount: it is more than the plan allows.',
      reverse_title: 'Reverse an entry',
      reverse_entry_heading: 'The entry to reverse',
      reverse_note: 'Reason (optional)',
      reverse_row: '{kind} cancelled',
      reverse_rollover_deposit: 'A deposit that came from a rollover cannot be reversed on its own. Reverse the payout it came from.',
      reverse_not_recalculated: 'Interest already credited is not recalculated. An entry can be reversed only once.',
      reverse_confirm: 'Confirm reversal',
      reverse_done: 'The entry was reversed.',
      reverse_negative_balance: 'The money from this entry has already been used, so reversing it would take the balance below zero.',
    },
  });
  // lib/i18n/errors.ts: the one code these forms show that FB.cat.errors does not carry.
  const tMoreErrors = FB.messages({
    he: { nothing_to_roll_over: 'אין מה להעביר מהתוכנית הזו.' },
    en: { nothing_to_roll_over: 'There is nothing to move out of this plan.' },
  });
  const tBonus = FB.messages({
    he: {
      title: 'רישום בונוס',
      amount: 'סכום (₪)',
      note_label: 'הערה (לא חובה)',
      note_hint: 'הילד רואה את ההערה ליד התנועה. עד 500 תווים.',
      recorded_today: 'נרשם היום, {date}',
      notice:
        'בונוס הוא כסף מהבנק. הוא נחשב רווח וחייב במס כשמוציאים אותו, ולא נספר במינימום החודשי, ברצפים, באתגרים או בתקרות ההפקדה. בונוס שנרשם ביד משולם מיד ונספר במגבלת הבונוס החודשית של {kid}.',
      notice_unnamed_kid: 'הילד',
      preview_empty: 'אחרי שמקלידים סכום תופיע כאן היתרה החדשה.',
      balance_today: 'יתרה היום',
      bonus: 'בונוס',
      new_balance: 'יתרה חדשה',
      confirm: 'אישור הבונוס',
      done: 'נרשם בונוס של {amount}.',
      plan_not_active: 'אפשר לרשום בונוס רק לתוכנית פעילה.',
    },
    en: {
      title: 'Record a bonus',
      amount: 'Amount (₪)',
      note_label: 'Note (optional)',
      note_hint: 'The kid sees this on the entry. Up to 500 characters.',
      recorded_today: 'Recorded today, {date}',
      notice:
        'A bonus is money from the bank. It counts as profit and is taxed when taken out, and it does not count toward the monthly minimum, streaks, challenges or deposit limits. A bonus recorded by hand is paid at once and counts toward the monthly bonus limit of {kid}.',
      notice_unnamed_kid: 'the kid',
      preview_empty: 'Type an amount to see the new balance here.',
      balance_today: 'Balance today',
      bonus: 'Bonus',
      new_balance: 'New balance',
      confirm: 'Confirm bonus',
      done: 'Recorded a bonus of {amount}.',
      plan_not_active: 'A bonus can be recorded only on an active plan.',
    },
  });
  const tApprove = FB.messages({
    he: {
      decline: 'דחייה',
      approve_title: 'אישור בקשה',
      approve_back_overview: 'חזרה לסקירה',
      approve_back_plan: 'חזרה לתוכנית',
      request_heading: 'הבקשה',
      request_kid: 'ילד',
      request_plan: 'תוכנית',
      request_amount: 'סכום',
      request_source: 'מקור',
      request_note: 'הערה',
      request_date: 'תאריך הבקשה',
      request_none: 'אין הערה',
      approve_fixed: 'מאשרים אותה בדיוק כפי שהתבקשה. אם משהו לא נכון, דוחים אותה ואומרים למה.',
      approve_preview_empty: 'התצוגה המקדימה תופיע בעוד רגע.',
      approve_confirm: 'אישור הבקשה',
      declined_done: 'הבקשה נדחתה.',
      approve_done: 'הבקשה אושרה. נרשמה הפקדה של {amount}.',
      approve_new_balance: 'יתרה חדשה',
      approve_monthly_cap_left: 'נותר בתקרה החודשית',
      approve_total_cap_left: 'נותר בתקרה הכוללת',
      approve_already_handled: 'הבקשה כבר טופלה.',
      approve_cap_exceeded: 'ההפקדה גדולה מהתקרה של התוכנית. הבקשה נשארת, אפשר לדחות אותה ולהסביר.',
      approve_source_not_accepted: 'התוכנית לא מקבלת הפקדות מהמקור הזה. הבקשה נשארת, אפשר לדחות אותה ולהסביר.',
      approve_plan_not_active: 'התוכנית הסתיימה, ולכן הבקשה פגה.',
    },
    en: {
      decline: 'Decline',
      approve_title: 'Approve a request',
      approve_back_overview: 'Back to the overview',
      approve_back_plan: 'Back to the plan',
      request_heading: 'The request',
      request_kid: 'Kid',
      request_plan: 'Plan',
      request_amount: 'Amount',
      request_source: 'Source',
      request_note: 'Note',
      request_date: 'Asked on',
      request_none: 'No note',
      approve_fixed: 'You approve it exactly as asked. If something is wrong, decline it and say why.',
      approve_preview_empty: 'The preview shows in a moment.',
      approve_confirm: 'Approve',
      declined_done: 'The request is declined.',
      approve_done: 'The request is approved. A deposit of {amount} was recorded.',
      approve_new_balance: 'New balance',
      approve_monthly_cap_left: 'Monthly cap remaining',
      approve_total_cap_left: 'Total cap remaining',
      approve_already_handled: 'This request was already handled.',
      approve_cap_exceeded: 'The deposit is more than the plan allows. The request stays; you can decline it and explain.',
      approve_source_not_accepted: 'The plan does not accept deposits from this source. The request stays; you can decline it and explain.',
      approve_plan_not_active: 'This plan has ended, so the request has expired.',
    },
  });

  // ---------------------------------------------------------------- shared pieces
  const LOADING = { id: 'loading', label: { he: 'טוען', en: 'Loading' } };
  const ERROR = { id: 'error', label: { he: 'שגיאת טעינה', en: 'Load error' } };
  const REFRESHING = { id: 'refreshing', label: { he: 'התצוגה מתרעננת', en: 'Preview refreshing' } };
  const COMMIT_ERROR = { id: 'commit-error', label: { he: 'שגיאה באישור', en: 'Confirm failed' } };
  const FORM_STATES = [REFRESHING, COMMIT_ERROR, LOADING, ERROR];

  const amountText = (agorot) => (agorot / 100).toFixed(2);
  const byId = (id) => document.getElementById(id);
  const notFound = (ctx) => FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
  const recordedToday = (text) => html`<p class="small muted">${text}</p>`;
  const todayText = () => ui.num(f.date(data().today));
  const commitText = () => W.tForm('check_entries');

  /** The page shown while the plan loads, or when it could not load. */
  function loadingOrError(ctx, title) {
    if (ctx.state === 'loading') return ui.page({ title, body: ui.loadingState({ label: W.tForm('loading') }) });
    if (ctx.state === 'error') return ui.page({ title, body: ui.errorState({ title: tErrors('network') }) });
    return null;
  }

  /** The error under an amount field for what is typed; undefined when it is fine or empty. */
  function amountError(text, max) {
    if (text === '') return undefined;
    const amount = W.parseMoney(text);
    if (amount === null) return W.tForm('amount_invalid');
    if (amount === 0) return W.tForm('amount_zero');
    if (max !== undefined && amount > max) return tMoney('withdraw_over_balance', { balance: ui.money(max) });
    return undefined;
  }

  /** Puts the error text of a live-typed amount into its field (the field was rendered without one). */
  function showAmountError(input, message) {
    const field = input.closest('.field');
    if (!field) return;
    field.classList.toggle('field--invalid', Boolean(message));
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    const old = field.querySelector('.error');
    if (old) old.remove();
    if (message) field.insertAdjacentHTML('beforeend', html`<span class="error">${ui.icon('error')}${message}</span>`.s);
  }

  /** The panel for a refusal. */
  const refusedPanel = (message) => W.previewPanel({ rows: [], status: 'error', emptyText: '', error: { message } });
  const idlePanel = (text) => W.previewPanel({ rows: [], status: 'idle', emptyText: text });

  /** What taking `amount` out of a plan costs: penalty (an early-leave rule), tax on the profit part, and the cash left. */
  function takeOut(plan, summary, amount, taxRateBp) {
    const penalty = plan.withdrawal_rule === 'penalty' ? Math.round((amount * plan.base_rate_bp * plan.penalty_months) / 12 / 10000) : 0;
    const profitPart = summary.balance_agorot > 0 ? Math.round((amount * summary.profit_agorot) / summary.balance_agorot) : 0;
    const tax = Math.round((profitPart * taxRateBp) / 10000);
    return { penalty, profitPart, tax, cash: amount - penalty - tax, balanceAfter: summary.balance_agorot - amount };
  }

  // ================================================================ Withdrawal
  const WITHDRAW_TYPED = {
    preview: '100.00',
    whole: 'whole',
    'over-balance': '250.00',
    'amount-invalid': '12,5x',
    refreshing: '100.00',
    'commit-error': '100.00',
  };

  function withdrawView(plan, summary, text, loading) {
    const error = amountError(text, summary.balance_agorot);
    const amount = W.parseMoney(text);
    if (error || !amount) return { ok: false, error, amount, html: idlePanel(tMoney('withdraw_preview_empty')) };
    const cost = takeOut(plan, summary, amount, plan.tax_rate_bp);
    const money = (agorot) => ui.money(agorot);
    const rows = [
      { label: tMoney('withdraw_taken_out'), value: money(amount) },
      ...(plan.withdrawal_rule === 'penalty' ? [{ label: tMoney('withdraw_penalty'), hint: tMoney('withdraw_penalty_hint'), value: money(cost.penalty) }] : []),
      ...(plan.tax_rate_bp > 0 ? [{ label: tMoney('withdraw_tax'), hint: tMoney('withdraw_tax_hint', { profit: money(cost.profitPart) }), value: money(cost.tax) }] : []),
      { label: tMoney('withdraw_new_balance'), value: money(cost.balanceAfter) },
      { label: tMoney('withdraw_cash'), value: money(cost.cash), emphasis: true },
    ];
    return { ok: !loading, amount, cost, html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: '' }) };
  }

  function withdrawPreview(ctx) {
    const plan = data().plan(ctx.params.planId);
    const summary = data().summary(plan.id);
    const input = byId('amount');
    const view = withdrawView(plan, summary, input.value);
    showAmountError(input, view.error);
    ctx.patch('#form-preview', view.html);
    byId('form-confirm').disabled = !view.ok;
  }

  registerScreen({
    id: 'parent-withdraw',
    route: '/parent/plans/:planId/withdraw',
    role: 'parent',
    formPage: true,
    title: { he: 'משיכה', en: 'Withdrawal' },
    states: [
      { id: 'preview', label: { he: 'עם תצוגה מקדימה', en: 'With a preview' } },
      { id: 'whole', label: { he: 'כל היתרה', en: 'Whole balance' } },
      { id: 'over-balance', label: { he: 'סכום מעל היתרה', en: 'Over the balance' } },
      { id: 'amount-invalid', label: { he: 'סכום לא תקין', en: 'Invalid amount' } },
      ...FORM_STATES,
    ],
    actions: {
      preview: withdrawPreview,
      whole(ctx) {
        const plan = data().plan(ctx.params.planId);
        byId('amount').value = amountText(data().summary(plan.id).balance_agorot);
        withdrawPreview(ctx);
      },
      confirm(ctx) {
        const plan = data().plan(ctx.params.planId);
        const view = withdrawView(plan, data().summary(plan.id), byId('amount').value);
        if (!view.ok) return;
        ctx.go(paths.parentPlan(plan.id), { flash: tMoney('withdraw_done', { amount: ui.money(view.amount), cash: ui.money(view.cost.cash) }) });
      },
    },
    render(ctx) {
      const title = tEntries('kind_withdrawal');
      const early = loadingOrError(ctx, title);
      if (early) return early;
      const plan = data().plan(ctx.params.planId);
      if (!plan) return notFound(ctx);
      const summary = data().summary(plan.id);
      const typed = WITHDRAW_TYPED[ctx.state];
      const text = typed === 'whole' ? amountText(summary.balance_agorot) : typed || '';
      const view = withdrawView(plan, summary, text, ctx.state === 'refreshing');
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tMoney('withdraw_confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`<div class="stack stack--tight">
            ${W.amountField({ label: tMoney('withdraw_amount'), hint: tMoney('withdraw_amount_hint'), value: text, action: 'preview', error: view.error })}
            <div>${ui.button({ variant: 'secondary', label: tMoney('withdraw_whole_balance'), action: 'whole', disabled: summary.balance_agorot <= 0 })}</div>
          </div>
          ${recordedToday(tMoney('withdraw_recorded_today', { date: todayText() }))}
          ${W.noteField()}`,
      });
    },
  });

  // ================================================================ Payout
  const PAYOUT_TYPED = {
    partial: '100.00',
    'over-balance': '500.00',
    'amount-invalid': '12,5x',
    'commit-error': 'whole',
    refreshing: 'whole',
  };

  function payoutView(plan, summary, text, { loading, refuse } = {}) {
    const error = amountError(text, summary.balance_agorot);
    const amount = W.parseMoney(text);
    if (error || !amount) return { ok: false, error, amount, html: idlePanel(tMoney('payout_preview_empty')) };
    // Only a matured plan can be paid out: the server refuses any other.
    if (refuse || plan.status !== 'matured') return { ok: false, amount, html: refusedPanel(tMoney('payout_not_matured')) };
    const cost = takeOut(plan, summary, amount, plan.tax_rate_bp);
    const rows = [
      { label: tMoney('payout_paid_out'), value: ui.money(amount) },
      ...(plan.tax_rate_bp > 0 ? [{ label: tMoney('withdraw_tax'), hint: tMoney('withdraw_tax_hint', { profit: ui.money(cost.profitPart) }), value: ui.money(cost.tax) }] : []),
      { label: tMoney('withdraw_new_balance'), value: ui.money(cost.balanceAfter) },
      { label: tMoney('withdraw_cash'), value: ui.money(cost.cash), emphasis: true },
    ];
    return {
      ok: !loading,
      amount,
      cost,
      html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: '', extraNote: cost.balanceAfter === 0 ? tMoney('payout_closes') : undefined }),
    };
  }

  function payoutPreview(ctx) {
    const plan = data().plan(ctx.params.planId);
    const input = byId('amount');
    const view = payoutView(plan, data().summary(plan.id), input.value, { refuse: ctx.state === 'not-matured' });
    showAmountError(input, view.error);
    ctx.patch('#form-preview', view.html);
    byId('form-confirm').disabled = !view.ok;
  }

  registerScreen({
    id: 'parent-pay-out',
    route: '/parent/plans/:planId/pay-out',
    role: 'parent',
    path: '/parent/plans/4/pay-out',
    formPage: true,
    title: { he: 'פדיון', en: 'Payout' },
    states: [
      { id: 'partial', label: { he: 'פדיון חלקי', en: 'Partial payout' } },
      { id: 'over-balance', label: { he: 'סכום מעל היתרה', en: 'Over the balance' } },
      { id: 'amount-invalid', label: { he: 'סכום לא תקין', en: 'Invalid amount' } },
      { id: 'not-matured', label: { he: 'הפדיון נדחה: לא הבשילה', en: 'Refused: not matured' } },
      ...FORM_STATES,
    ],
    actions: {
      preview: payoutPreview,
      confirm(ctx) {
        const plan = data().plan(ctx.params.planId);
        const view = payoutView(plan, data().summary(plan.id), byId('amount').value);
        if (!view.ok) return;
        ctx.go(paths.parentPlan(plan.id), { flash: tMoney('payout_done', { amount: ui.money(view.amount), cash: ui.money(view.cost.cash) }) });
      },
    },
    render(ctx) {
      const title = tMoney('payout_title');
      const early = loadingOrError(ctx, title);
      if (early) return early;
      const plan = data().plan(ctx.params.planId);
      if (!plan) return notFound(ctx);
      const summary = data().summary(plan.id);
      // A payout starts as the whole balance.
      const typed = PAYOUT_TYPED[ctx.state];
      const text = typed && typed !== 'whole' ? typed : amountText(summary.balance_agorot);
      const view = payoutView(plan, summary, text, { loading: ctx.state === 'refreshing', refuse: ctx.state === 'not-matured' });
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tMoney('payout_confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`${W.amountField({ label: tMoney('payout_amount'), hint: tMoney('payout_amount_hint'), value: text, action: 'preview', error: view.error })}
          ${recordedToday(tMoney('withdraw_recorded_today', { date: todayText() }))}
          ${W.noteField()}`,
      });
    },
  });

  // ================================================================ Roll over
  // The sample plan that can be rolled over (plan 4) has no tax, so the tax states below pretend it carries 15%.
  const SAMPLE_TAX_BP = 1500;
  const ROLLOVER_TYPED = {
    preview: { target: '3' },
    'tax-choose': { target: '3', tax: true },
    'tax-charge': { target: '3', tax: true, choice: 'charge' },
    'tax-waive': { target: '3', tax: true, choice: 'waive' },
    refused: { target: '3', refuse: 'cap' },
    'nothing-to-roll': { target: '3', refuse: 'nothing' },
    'amount-invalid': { target: '3', amount: '12,5x' },
    'over-balance': { target: '3', amount: '500.00' },
    refreshing: { target: '3', loading: true },
    'commit-error': { target: '3' },
  };

  const rolloverTargets = (plan) => data().plansOf(plan.kid_id).filter((other) => other.id !== plan.id && other.status === 'active' && other.accepts_rollover);

  /** Everything the preview and the two tax cards show for what is chosen. */
  function rolloverView(plan, summary, targets, input) {
    const { text, targetId, choice, hasTax, loading, refuse } = input;
    const balance = summary.balance_agorot;
    const error = amountError(text, balance);
    const amount = W.parseMoney(text);
    const target = targets.find((item) => String(item.id) === targetId);
    const valid = Boolean(target) && !error && amount > 0;
    const taxBp = plan.tax_rate_bp > 0 ? plan.tax_rate_bp : SAMPLE_TAX_BP;
    const cost = valid ? takeOut(plan, summary, amount, hasTax ? taxBp : 0) : null;
    const money = (agorot) => ui.money(agorot);
    const view = { error, amount, target, valid, cost, taxChoices: undefined, title: undefined };

    if (valid && !refuse && hasTax) {
      view.details = {
        charge: tMoney('rollover_charge_detail', { tax: money(cost.tax), cash: money(amount - cost.tax), balance: money(cost.balanceAfter) }),
        waive:
          cost.tax === 0
            ? tMoney('rollover_waive_detail_no_tax', { cash: money(amount), balance: money(cost.balanceAfter) })
            : tMoney('rollover_waive_detail', { tax: money(cost.tax), cash: money(amount), balance: money(cost.balanceAfter) }),
      };
    }
    if (!valid) return { ...view, ok: false, html: idlePanel(tMoney('rollover_preview_empty')) };
    if (refuse) {
      const message = refuse === 'cap' ? tMoney('rollover_cap_exceeded', { name: ui.userText(target.name) }) : tMoneyOrErrors('nothing_to_roll_over');
      return { ...view, ok: false, refuse, html: refusedPanel(message) };
    }
    if (hasTax && !choice) return { ...view, ok: false, html: idlePanel(tMoney('rollover_preview_empty')) };
    const waived = hasTax && choice === 'waive';
    const arrives = waived || !hasTax ? amount : amount - cost.tax;
    const taxRow = !hasTax
      ? []
      : waived
        ? [{ label: tMoney('rollover_tax_waived'), value: money(cost.tax) }]
        : [{ label: tMoney('withdraw_tax'), hint: tMoney('withdraw_tax_hint', { profit: money(cost.profitPart) }), value: money(cost.tax) }];
    const rows = [
      { label: tMoney('rollover_leaves'), value: money(amount) },
      ...taxRow,
      { label: tMoney('rollover_stays'), value: money(cost.balanceAfter) },
      { label: tMoney('rollover_arrives'), value: money(arrives), emphasis: true },
    ];
    return {
      ...view,
      ok: !loading,
      arrives,
      html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: '', title: hasTax && choice ? tMoney(choice === 'charge' ? 'rollover_title_charge' : 'rollover_title_waive') : undefined }),
    };
  }
  const tMoneyOrErrors = (key) => tMoreErrors(key);

  /** The two outcome cards: each is a radio with its own figures once the form is valid. They sit side by side from 720 px. */
  function taxChoices(choice, details) {
    return html`<fieldset class="field">
      <legend>${tMoney('rollover_tax_legend')}</legend>
      <div class="bento">${['charge', 'waive'].map(
        (value) => html`<label class="choice b-6"><input${FB.attrs({ type: 'radio', name: 'tax', value, checked: choice === value, 'data-input': 'preview' })}>
          <span class="stack stack--tight"><strong>${tMoney(`rollover_${value}`)}</strong><span class="small muted" id="tax-${value}-detail">${details ? details[value] : ''}</span></span></label>`,
      )}</div>
    </fieldset>`;
  }

  function rolloverInput(ctx, plan) {
    const chosen = document.querySelector('input[name="tax"]:checked');
    return {
      text: byId('amount').value,
      targetId: byId('target').value,
      choice: chosen ? chosen.value : '',
      hasTax: plan.tax_rate_bp > 0 || String(ctx.state).startsWith('tax-'),
      refuse: ctx.state === 'refused' ? 'cap' : ctx.state === 'nothing-to-roll' ? 'nothing' : undefined,
    };
  }

  registerScreen({
    id: 'parent-roll-over',
    route: '/parent/plans/:planId/roll-over',
    role: 'parent',
    path: '/parent/plans/4/roll-over',
    formPage: true,
    title: { he: 'העברה לתוכנית חדשה', en: 'Roll over' },
    states: [
      { id: 'preview', label: { he: 'בלי מס, עם תצוגה מקדימה', en: 'No tax, with a preview' } },
      { id: 'tax-choose', label: { he: 'עם מס: עוד לא נבחר', en: 'With tax: nothing chosen' } },
      { id: 'tax-charge', label: { he: 'עם מס: לגבות', en: 'With tax: charge' } },
      { id: 'tax-waive', label: { he: 'עם מס: לוותר', en: 'With tax: waive' } },
      { id: 'refused', label: { he: 'העברה נדחתה: מעל התקרה', en: 'Refused: over the cap' } },
      { id: 'nothing-to-roll', label: { he: 'אין מה להעביר', en: 'Nothing to move' } },
      { id: 'amount-invalid', label: { he: 'סכום לא תקין', en: 'Invalid amount' } },
      { id: 'over-balance', label: { he: 'סכום מעל היתרה', en: 'Over the balance' } },
      { id: 'no-target', label: { he: 'אין תוכנית יעד', en: 'No target plan' } },
      ...FORM_STATES,
    ],
    actions: {
      preview(ctx) {
        const plan = data().plan(ctx.params.planId);
        const summary = data().summary(plan.id);
        const input = rolloverInput(ctx, plan);
        const view = rolloverView(plan, summary, rolloverTargets(plan), input);
        showAmountError(byId('amount'), view.error);
        ctx.patch('#form-preview', view.html);
        if (view.details) {
          ctx.patch('#tax-charge-detail', view.details.charge);
          ctx.patch('#tax-waive-detail', view.details.waive);
        } else if (input.hasTax) {
          ctx.patch('#tax-charge-detail', '');
          ctx.patch('#tax-waive-detail', '');
        }
        byId('form-confirm').disabled = !view.ok;
      },
      confirm(ctx) {
        const plan = data().plan(ctx.params.planId);
        const view = rolloverView(plan, data().summary(plan.id), rolloverTargets(plan), rolloverInput(ctx, plan));
        if (!view.ok) return;
        ctx.go(paths.parentPlan(plan.id), { flash: tMoney('rollover_done', { cash: ui.money(view.arrives), name: ui.userText(view.target.name) }) });
      },
    },
    render(ctx) {
      const title = tMoney('rollover_title');
      const early = loadingOrError(ctx, title);
      if (early) return early;
      const plan = data().plan(ctx.params.planId);
      if (!plan) return notFound(ctx);
      const summary = data().summary(plan.id);
      const targets = ctx.state === 'no-target' ? [] : rolloverTargets(plan);
      const back = { to: paths.parentPlan(plan.id), label: W.tForm('back_to_plan') };
      if (targets.length === 0) {
        return ui.page({
          title,
          back,
          body: ui.notice({
            tone: 'info',
            title: tMoney('rollover_no_target_title'),
            body: html`<div class="stack"><span>${tMoney('rollover_no_target')}</span><div>${ui.linkButton({ to: paths.parentOpenPlan(plan.kid_id), variant: 'secondary', label: tMoney('rollover_open_plan') })}</div></div>`,
          }),
        });
      }
      const typed = ROLLOVER_TYPED[ctx.state] || {};
      const input = {
        text: typed.amount || amountText(summary.balance_agorot),
        targetId: typed.target || '',
        choice: typed.choice || '',
        hasTax: plan.tax_rate_bp > 0 || Boolean(typed.tax),
        loading: typed.loading,
        refuse: typed.refuse,
      };
      const view = rolloverView(plan, summary, targets, input);
      const options = [{ value: '', label: tMoney('rollover_target_placeholder') }, ...targets.map((target) => ({ value: String(target.id), label: target.name }))];
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tMoney('rollover_confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`${W.amountField({ label: tMoney('rollover_amount'), hint: tMoney('rollover_amount_hint'), value: input.text, action: 'preview', error: view.error })}
          ${ui.field({
            id: 'target',
            label: tMoney('rollover_target'),
            hint: tMoney('rollover_target_hint'),
            control: ui.select({ id: 'target', name: 'target', value: input.targetId, options, action: 'preview' }),
          })}
          ${recordedToday(tMoney('withdraw_recorded_today', { date: todayText() }))}
          ${input.hasTax ? taxChoices(input.choice, view.details) : ''}
          ${W.noteField()}
          ${view.refuse === 'nothing' ? html`<div>${ui.linkButton({ to: paths.parentPayOut(plan.id), variant: 'secondary', label: tMoney('rollover_pay_out_instead') })}</div>` : ''}`,
      });
    },
  });

  // ================================================================ Bonus
  const BONUS_TYPED = { preview: '15.00', 'amount-invalid': '12,5x', 'not-active': '15.00', refreshing: '15.00', 'commit-error': '15.00' };

  function bonusView(plan, summary, text, { loading, refuse } = {}) {
    const error = amountError(text);
    const amount = W.parseMoney(text);
    if (error || !amount) return { ok: false, error, amount, html: idlePanel(tBonus('preview_empty')) };
    if (refuse || plan.status !== 'active') return { ok: false, amount, html: refusedPanel(tBonus('plan_not_active')) };
    const rows = [
      { label: tBonus('balance_today'), value: ui.money(summary.balance_agorot) },
      { label: tBonus('bonus'), value: ui.money(amount, { signed: true }) },
      { label: tBonus('new_balance'), value: ui.money(summary.balance_agorot + amount), emphasis: true },
    ];
    return { ok: !loading, amount, html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: '' }) };
  }

  registerScreen({
    id: 'parent-bonus',
    route: '/parent/plans/:planId/bonus',
    role: 'parent',
    formPage: true,
    title: { he: 'בונוס', en: 'Bonus' },
    states: [
      { id: 'preview', label: { he: 'עם תצוגה מקדימה', en: 'With a preview' } },
      { id: 'amount-invalid', label: { he: 'סכום לא תקין', en: 'Invalid amount' } },
      { id: 'not-active', label: { he: 'התוכנית לא פעילה', en: 'Refused: plan not active' } },
      ...FORM_STATES,
    ],
    actions: {
      preview(ctx) {
        const plan = data().plan(ctx.params.planId);
        const input = byId('amount');
        const view = bonusView(plan, data().summary(plan.id), input.value, { refuse: ctx.state === 'not-active' });
        showAmountError(input, view.error);
        ctx.patch('#form-preview', view.html);
        byId('form-confirm').disabled = !view.ok;
      },
      confirm(ctx) {
        const plan = data().plan(ctx.params.planId);
        const view = bonusView(plan, data().summary(plan.id), byId('amount').value);
        if (!view.ok) return;
        ctx.go(paths.parentPlan(plan.id), { flash: tBonus('done', { amount: ui.money(view.amount) }) });
      },
    },
    render(ctx) {
      const title = tBonus('title');
      const early = loadingOrError(ctx, title);
      if (early) return early;
      const plan = data().plan(ctx.params.planId);
      if (!plan) return notFound(ctx);
      const summary = data().summary(plan.id);
      const kid = data().user(plan.kid_id);
      const text = BONUS_TYPED[ctx.state] || '';
      const view = bonusView(plan, summary, text, { loading: ctx.state === 'refreshing', refuse: ctx.state === 'not-active' });
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tBonus('confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`${W.amountField({ label: tBonus('amount'), value: text, action: 'preview', error: view.error })}
          ${ui.field({ id: 'note', label: tBonus('note_label'), hint: tBonus('note_hint'), control: ui.textInput({ id: 'note', name: 'note', maxLength: 500 }) })}
          ${recordedToday(tBonus('recorded_today', { date: todayText() }))}
          ${ui.notice({ tone: 'info', body: tBonus('notice', { kid: kid ? ui.userText(kid.display_name) : tBonus('notice_unnamed_kid') }) })}`,
      });
    },
  });

  // ================================================================ Reverse an entry
  /** Why a viewer state refuses the reversal; the rollover state also swaps the entry for a rolled-over deposit. */
  const REVERSE_REFUSALS = { 'negative-balance': 'reverse_negative_balance', 'rollover-entry': 'reverse_rollover_deposit' };

  function reverseView(plan, summary, entry, { loading, refusal }) {
    if (refusal) return { ok: false, html: refusedPanel(tMoney(refusal)) };
    const rows = [
      { label: tMoney('reverse_row', { kind: tEntries(`kind_${entry.kind}`) }), hint: ui.num(f.date(entry.effective_date)), value: ui.money(-entry.amount_agorot, { signed: true }) },
      { label: tMoney('withdraw_new_balance'), value: ui.money(summary.balance_agorot - entry.amount_agorot), emphasis: true },
    ];
    return { ok: !loading, html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: '', extraNote: tMoney('reverse_not_recalculated') }) };
  }

  registerScreen({
    id: 'parent-reverse',
    route: '/parent/plans/:planId/entries/:entryId/reverse',
    role: 'parent',
    path: '/parent/plans/1/entries/17/reverse',
    formPage: true,
    title: { he: 'ביטול פעולה', en: 'Reverse an entry' },
    states: [
      { id: 'negative-balance', label: { he: 'הכסף כבר שימש', en: 'Refused: money already used' } },
      { id: 'rollover-entry', label: { he: 'הפקדה מהעברה', en: 'Refused: rolled-over deposit' } },
      ...FORM_STATES,
    ],
    actions: {
      confirm(ctx) {
        ctx.go(paths.parentPlan(ctx.params.planId), { flash: tMoney('reverse_done') });
      },
    },
    render(ctx) {
      const title = tMoney('reverse_title');
      const early = loadingOrError(ctx, title);
      if (early) return early;
      const plan = data().plan(ctx.params.planId);
      const original = data().entry(ctx.params.entryId);
      if (!plan || !original || original.plan_id !== plan.id) return notFound(ctx);
      const summary = data().summary(plan.id);
      const entry = ctx.state === 'rollover-entry' ? { ...original, kind: 'deposit', source: 'rollover' } : original;
      const view = reverseView(plan, summary, entry, { loading: ctx.state === 'refreshing', refusal: REVERSE_REFUSALS[ctx.state] });
      const details = html`${ui.num(f.date(entry.effective_date))}${entry.source ? html` · ${tEntries(`source_${entry.source}`)}` : ''}${entry.note ? html` · ${ui.userText(entry.note)}` : ''}`;
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tMoney('reverse_confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`${ui.card({
            variant: 'raised',
            title: tMoney('reverse_entry_heading'),
            region: true,
            body: html`<div class="cluster cluster--between"><strong>${tEntries(`kind_${entry.kind}`)}</strong>${ui.money(entry.amount_agorot, { signed: true })}</div>
              <p class="small muted">${details}</p>`,
          })}
          ${W.noteField({ label: tMoney('reverse_note') })}`,
      });
    },
  });

  // ================================================================ Approve a deposit request
  /** Only a path inside the parent area is a safe place to return to. */
  const safeBack = (raw) => (raw === '/parent' || (raw && raw.startsWith('/parent/')) ? raw : paths.parentOverview());
  const backLabelOf = (back) => (back === paths.parentOverview() ? tApprove('approve_back_overview') : tApprove('approve_back_plan'));

  const APPROVE_REFUSALS = {
    'refused-cap': 'approve_cap_exceeded',
    'decline-dialog': 'approve_cap_exceeded',
    'refused-source': 'approve_source_not_accepted',
    'plan-ended': 'approve_plan_not_active',
    'handled-meanwhile': 'approve_already_handled',
  };
  const KEEPS_REQUEST = ['refused-cap', 'decline-dialog', 'refused-source'];

  function approveView(plan, summary, request, state) {
    const refusal = APPROVE_REFUSALS[state];
    if (refusal) return { ok: false, html: refusedPanel(tApprove(refusal)) };
    const amount = request.amount_agorot;
    const loading = state === 'refreshing';
    const rows = [
      ...(plan.monthly_cap_agorot !== null && summary.monthly_cap_remaining_agorot !== null ? [{ label: tApprove('approve_monthly_cap_left'), value: ui.money(summary.monthly_cap_remaining_agorot - amount) }] : []),
      ...(plan.total_cap_agorot !== null && summary.total_cap_remaining_agorot !== null ? [{ label: tApprove('approve_total_cap_left'), value: ui.money(summary.total_cap_remaining_agorot - amount) }] : []),
      { label: tApprove('approve_new_balance'), value: ui.money(summary.balance_agorot + amount), emphasis: true },
    ];
    return { ok: !loading, html: W.previewPanel({ rows, status: loading ? 'loading' : 'ready', emptyText: tApprove('approve_preview_empty') }) };
  }

  registerScreen({
    id: 'parent-request-approve',
    route: '/parent/requests/:requestId/approve',
    role: 'parent',
    formPage: true,
    title: { he: 'אישור בקשת הפקדה', en: 'Approve a deposit request' },
    states: [
      { id: 'refused-cap', label: { he: 'נדחה: מעל התקרה', en: 'Refused: over the cap' } },
      { id: 'refused-source', label: { he: 'נדחה: מקור לא מתקבל', en: 'Refused: source not accepted' } },
      { id: 'plan-ended', label: { he: 'התוכנית הסתיימה', en: 'Plan has ended' } },
      { id: 'handled-meanwhile', label: { he: 'טופלה בינתיים', en: 'Handled meanwhile' } },
      { id: 'already-handled', label: { he: 'הבקשה כבר טופלה', en: 'Request already handled' } },
      { id: 'decline-dialog', label: { he: 'חלון דחיית בקשה', en: 'Decline dialog' } },
      ...FORM_STATES,
    ],
    actions: {
      confirm(ctx) {
        const request = data().request(ctx.params.requestId);
        ctx.go(safeBack(ctx.query.back), { flash: tApprove('approve_done', { amount: ui.money(request.amount_agorot) }) });
      },
      decline(ctx) {
        ctx.go(safeBack(ctx.query.back), { flash: tApprove('declined_done') });
      },
    },
    render(ctx) {
      const title = tApprove('approve_title');
      if (ctx.state === 'loading') return ui.page({ title, body: ui.loadingState({ label: tCommon('loading') }) });
      if (ctx.state === 'error') return ui.page({ title, body: ui.errorState({ title: tErrors('network') }) });
      const request = data().request(ctx.params.requestId);
      if (!request) return notFound(ctx);
      const back = safeBack(ctx.query.back);
      const backButton = ui.linkButton({ to: back, variant: 'secondary', label: backLabelOf(back) });
      if (request.status !== 'pending' || ctx.state === 'already-handled') {
        return ui.page({ title, body: html`<div class="stack">${ui.notice({ tone: 'info', body: tApprove('approve_already_handled') })}<div>${backButton}</div></div>` });
      }
      const plan = data().plan(request.plan_id);
      const summary = data().summary(plan.id);
      const view = approveView(plan, summary, request, ctx.state);
      const keepsRequest = KEEPS_REQUEST.includes(ctx.state);
      const decline = keepsRequest
        ? html`<div>${ui.button({ variant: 'danger', label: tApprove('decline'), openDialog: 'decline-request' })}</div>
          ${ui.dialog({
            id: 'decline-request',
            title: W.tRequests('decline_title'),
            closeLabel: W.tRequests('decline_close'),
            open: ctx.state === 'decline-dialog',
            body: html`<p>${W.tRequests('decline_summary', { kid: ui.userText(request.kid_name), amount: ui.money(request.amount_agorot), plan: ui.userText(request.plan_name) })}</p>
              ${ui.field({ id: 'decline-reason', label: W.tRequests('decline_reason'), hint: W.tRequests('decline_reason_hint'), control: ui.textArea({ id: 'decline-reason', maxLength: 200 }) })}`,
            footer: html`${ui.button({ variant: 'secondary', label: tCommon('cancel'), closeDialog: true })}${ui.button({ variant: 'danger', label: W.tRequests('decline_confirm'), action: 'decline', closeDialog: true })}`,
          })}`
        : '';
      return W.moneyForm({
        title,
        plan,
        cancelTo: back,
        backLabel: backLabelOf(back),
        confirm: { label: tApprove('approve_confirm'), action: 'confirm', disabled: !view.ok },
        preview: view.html,
        commitError: ctx.state === 'commit-error' ? commitText() : undefined,
        inputs: html`<section aria-label="${tApprove('request_heading')}" class="stack">
            ${ui.defList({
              items: [
                { term: tApprove('request_kid'), description: ui.userText(request.kid_name) },
                { term: tApprove('request_plan'), description: ui.userText(request.plan_name) },
                { term: tApprove('request_amount'), description: ui.money(request.amount_agorot) },
                { term: tApprove('request_source'), description: tEntries(`source_${request.source}`) },
                { term: tApprove('request_note'), description: request.note ? ui.userText(request.note) : tApprove('request_none') },
                { term: tApprove('request_date'), description: ui.num(f.date(request.created_on)) },
              ],
            })}
            <p class="small muted">${tApprove('approve_fixed')}</p>
          </section>
          ${ctx.state === 'handled-meanwhile' ? html`<div>${backButton}</div>` : ''}
          ${decline}`,
      });
    },
  });
})();
