/*
  The five reference screens: Kid Home, Kid Plan, Parent Overview, Parent Plan and the Deposit form.
  They are the pattern for every other screen. Copy is verbatim from each feature's messages.ts.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const W = FB.widgets;
  const tCommon = FB.cat.common;
  const tEntries = FB.cat.entries;
  const tTerms = FB.cat.terms;
  const tErrors = FB.cat.errors;
  const data = () => FB.data;

  const LOADING = { id: 'loading', label: { he: 'טוען', en: 'Loading' } };
  const ERROR = { id: 'error', label: { he: 'שגיאת טעינה', en: 'Load error' } };

  // ================================================================ Kid Home
  const tHome = FB.messages({
    he: {
      title: 'החיסכון שלי',
      total_saved: 'סך הכול נחסך',
      interest_earned: 'הכסף שלי הרוויח לבד',
      plans_heading: 'התוכניות שלי',
      rate_a_year: '{rate} בשנה',
      until: 'עד {date}',
      ended: 'הסתיימה ב־{date}',
      left: 'נשאר',
      goal_progress: 'התקדמות ליעד',
      goal_reached: 'היעד הושג',
      ready_to_collect: 'הכסף מוכן לאיסוף',
      no_plans_title: 'אין עדיין תוכניות',
      no_plans_hint: 'כשהורה יפתח לך תוכנית, היא תופיע כאן.',
    },
    en: {
      title: 'My savings',
      total_saved: 'Total saved',
      interest_earned: 'Your money earned by itself',
      plans_heading: 'My plans',
      rate_a_year: '{rate} a year',
      until: 'until {date}',
      ended: 'ended {date}',
      left: 'Left',
      goal_progress: 'Goal progress',
      goal_reached: 'Goal reached',
      ready_to_collect: 'Ready to collect',
      no_plans_title: 'No plans yet',
      no_plans_hint: 'When a parent opens a plan for you, it appears here.',
    },
  });
  const tStrip = FB.messages({
    he: {
      strip_heading: 'פרסים',
      strip_all: 'כל הפרסים',
      strip_streak: 'הרצף הקרוב ביותר',
      strip_challenge: 'האתגר שנגמר הכי מוקדם',
      strip_achievement: 'ההישג האחרון',
      strip_interest: 'ריבית החודש',
    },
    en: {
      strip_heading: 'Rewards',
      strip_all: 'All rewards',
      strip_streak: 'Closest streak',
      strip_challenge: 'Challenge ending soonest',
      strip_achievement: 'Newest achievement',
      strip_interest: 'Interest this month',
    },
  });
  const tReminder = FB.messages({
    he: {
      ask_early: 'נשאר לחסוך {amount} החודש כדי להגיע לחיסכון החודשי שלך.',
      ask_soon: {
        one: 'נשאר יום אחד החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
        two: 'נשארו יומיים החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
        other: 'נשארו {days} ימים החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
      },
      ask_last: 'הזדמנות אחרונה החודש: אפשר לבקש {amount} היום.',
      waiting: 'מחכה להורה: {amount}. זה נספר אחרי שההפקדה נרשמת.',
      plain: 'רוצה לחסוך משהו החודש?',
      ask_button: 'לבקש הפקדה',
    },
    en: {
      ask_early: 'Save {amount} more this month to reach your monthly saving.',
      ask_soon: {
        one: '{days} day left this month — ask for {amount} to reach your monthly saving.',
        other: '{days} days left this month — ask for {amount} to reach your monthly saving.',
      },
      ask_last: 'Last chance this month: ask for {amount} today.',
      waiting: "Waiting for a parent: {amount}. It counts once it's deposited.",
      plain: 'Want to save something this month?',
      ask_button: 'Ask to deposit',
    },
  });

  /** The reminder of each viewer state; the default is the sample data's (ask, early in the month). */
  const REMINDERS = {
    'reminder-soon': { state: 'ask', urgency: 'soon', days_left: 3 },
    'reminder-last': { state: 'ask', urgency: 'last', days_left: 0 },
    'reminder-waiting': { state: 'waiting', amount_agorot: 3000 },
    'reminder-plain': { state: 'plain' },
  };

  function reminderCard(state) {
    const reminder = { ...data().reminder, ...(REMINDERS[state] || {}) };
    const key = reminder.state === 'waiting' ? 'waiting' : reminder.state === 'plain' ? 'plain' : reminder.urgency === 'last' ? 'ask_last' : reminder.urgency === 'soon' ? 'ask_soon' : 'ask_early';
    const text = tReminder(key, { amount: ui.money(reminder.amount_agorot), days: reminder.days_left, count: reminder.days_left });
    const canAsk = reminder.state === 'ask' || reminder.state === 'plain';
    const prefill = reminder.state === 'plain' ? { source: reminder.source } : { amount: reminder.amount_agorot, source: reminder.source };
    return ui.card({
      variant: key === 'ask_last' ? 'warning' : undefined,
      cls: 'reminder b-4',
      body: html`<p class="lead">${text}</p>
        ${canAsk ? html`<div>${ui.linkButton({ to: paths.kidAsk(reminder.plan_id, prefill), label: tReminder('ask_button') })}</div>` : ''}`,
    });
  }

  function rewardsStrip() {
    const rewards = data().rewards;
    const streak = rewards.streaks[0];
    const challenge = rewards.challenges.open[0];
    const achievement = rewards.achievements.find((item) => item.earned);
    return ui.card({
      cls: 'b-12',
      region: true,
      title: tStrip('strip_heading'),
      head: ui.link({ to: paths.kidRewards(), label: tStrip('strip_all') }),
      body: html`<div class="strip-items">
          <div class="strip-item"><span class="kicker">${tStrip('strip_streak')}</span>${W.streak(streak, { compact: true })}</div>
          <div class="strip-item"><span class="kicker">${tStrip('strip_challenge')}</span>${W.challenge(challenge, { bare: true })}</div>
          <div class="strip-item"><span class="kicker">${tStrip('strip_achievement')}</span>${W.achievement(achievement)}</div>
        </div>
        <p class="strip-foot">${tStrip('strip_interest')}: ${ui.money(data().earnings.interest_this_month)}</p>`,
    });
  }

  function planCard(plan) {
    const isGoal = plan.goal_amount !== undefined;
    const matured = plan.status === 'matured';
    return ui.card({
      to: paths.kidPlan(plan.plan_id),
      cls: 'plan-card b-4',
      body: html`<h3>${ui.userText(plan.name)}</h3>
        <p class="plan-balance">${ui.money(plan.balance)}${isGoal ? html` <span class="muted">${tCommon('of')} ${ui.money(plan.goal_amount)}</span>` : ''}</p>
        ${
          isGoal
            ? html`${ui.progress({ label: tHome('goal_progress'), value: plan.goal_reached ? plan.goal_amount : plan.balance, max: plan.goal_amount, goal: true, done: plan.goal_reached })}
                ${plan.goal_reached ? html`<p>${tHome('goal_reached')}</p>` : html`<p class="small"><span class="muted">${tHome('left')}</span> ${ui.money(plan.goal_remaining)}</p>`}`
            : ''
        }
        <p class="plan-foot"><span>${
          matured ? ui.tag({ tone: 'warning', icon: 'check', label: tHome('ready_to_collect') }) : tHome('rate_a_year', { rate: ui.num(f.percent(plan.current_rate_bp)) })
        }</span><span>${tHome(matured ? 'ended' : 'until', { date: ui.num(f.date(plan.matures_on, 'month')) })}</span></p>`,
    });
  }

  registerScreen({
    id: 'kid-home',
    route: '/',
    role: 'kid',
    title: { he: 'החיסכון שלי', en: 'My savings' },
    states: [
      { id: 'reminder-soon', label: { he: 'תזכורת: נשארו ימים', en: 'Reminder: days left' } },
      { id: 'reminder-last', label: { he: 'תזכורת: הזדמנות אחרונה', en: 'Reminder: last chance' } },
      { id: 'reminder-waiting', label: { he: 'תזכורת: מחכה להורה', en: 'Reminder: waiting' } },
      { id: 'reminder-plain', label: { he: 'תזכורת: בלי סכום', en: 'Reminder: plain' } },
      { id: 'no-plans', label: { he: 'בלי תוכניות', en: 'No plans' } },
      LOADING,
      ERROR,
    ],
    render(ctx) {
      if (ctx.state === 'loading') return ui.page({ title: tHome('title'), body: ui.loadingState() });
      if (ctx.state === 'error') return ui.page({ title: tHome('title'), body: ui.errorState({ title: tErrors('network') }) });
      const home = data().home();
      const empty = ctx.state === 'no-plans';
      const totals = ui.card({
        cls: 'b-8',
        body: html`<div class="stat-row">
          ${ui.stat({ label: tHome('total_saved'), value: ui.figure(empty ? 0 : home.total_saved) })}
          ${ui.stat({ label: tHome('interest_earned'), value: ui.money(empty ? 0 : home.total_interest_earned) })}
        </div>`,
      });
      const plans = ui.section({
        id: 'kid-home-plans',
        cls: 'b-12',
        title: tHome('plans_heading'),
        body: empty
          ? ui.emptyState({ title: tHome('no_plans_title'), body: tHome('no_plans_hint'), icon: 'sprout' })
          : html`<div class="bento">${home.plans.map(planCard)}</div>`,
      });
      return ui.page({
        title: tHome('title'),
        body: html`<div class="bento">${totals}${empty ? '' : html`${reminderCard(ctx.state)}${rewardsStrip()}`}${plans}</div>`,
      });
    },
  });

  // ================================================================ Kid Plan
  const tKidPlan = FB.messages({
    he: {
      title: 'התוכנית',
      back_home: 'חזרה לבית',
      load_failed: 'לא הצלחנו לטעון את התוכנית',
      tag_goal: 'תוכנית עם מטרה',
      status_active: 'פעילה',
      status_matured: 'מוכנה לאיסוף',
      status_closed: 'סגורה',
      matured_hint: 'התוכנית הסתיימה והכסף מוכן לאיסוף.',
      closed_hint: 'התוכנית סגורה. אפשר לראות כאן את ההיסטוריה שלה.',
      balance: 'יתרה',
      goal_progress: 'התקדמות למטרה',
      goal_progress_bar: 'ההתקדמות למטרה',
      goal_amounts: '{saved} מתוך {goal}',
      goal_left: 'נשאר',
      goal_reached: 'המטרה הושגה',
      deposits_total: 'מה שהפקדתי',
      chart_title: 'הצמיחה של הכסף שלי',
      terms_title: 'התנאים בקצרה',
      term_rate: 'ריבית',
      term_ends: 'תאריך סיום',
      term_accepts: 'סוגי הפקדה',
      term_tax: 'מס',
      rate_bonus: '{rate} בשנה עד {date}, ואחר כך {base} בשנה',
      ended_title: 'אם התוכנית הייתה מסתיימת היום',
      ended_balance: 'יתרה',
      ended_tax: 'מס על הרווח',
      ended_receive: 'הסכום שיגיע אליך',
      entries_title: 'כל הרשומות',
      entries_caption: 'הרשומות של התוכנית, מהחדשה לישנה',
      entries_empty: 'עדיין אין רשומות בתוכנית.',
      col_date: 'תאריך',
      col_kind: 'סוג',
      col_amount: 'סכום',
      col_note: 'הערה',
    },
    en: {
      title: 'Plan',
      back_home: 'Back to Home',
      load_failed: 'We could not load the plan',
      tag_goal: 'Goal plan',
      status_active: 'Active',
      status_matured: 'Ready to collect',
      status_closed: 'Closed',
      matured_hint: 'The plan has ended and the money is ready to collect.',
      closed_hint: 'The plan is closed. Its history is shown here.',
      balance: 'Balance',
      goal_progress: 'Progress to the goal',
      goal_progress_bar: 'Progress to the goal',
      goal_amounts: '{saved} of {goal}',
      goal_left: 'Left',
      goal_reached: 'Goal reached',
      deposits_total: 'What you put in',
      chart_title: 'How my money grows',
      terms_title: 'The terms in plain words',
      term_rate: 'Rate',
      term_ends: 'Ends',
      term_accepts: 'Money you can add',
      term_tax: 'Tax',
      rate_bonus: '{rate} a year until {date}, then {base} a year',
      ended_title: 'If the plan ended today',
      ended_balance: 'Balance',
      ended_tax: 'Tax on the profit',
      ended_receive: 'You would receive',
      entries_title: 'All entries',
      entries_caption: 'Plan entries, newest first',
      entries_empty: 'There are no entries in this plan yet.',
      col_date: 'Date',
      col_kind: 'Kind',
      col_amount: 'Amount',
      col_note: 'Note',
    },
  });
  const tExtras = FB.messages({
    he: {
      earnings_title: 'הכסף שלי עבד בשבילי',
      earnings_intro: 'כסף שהתוכנית הזאת הרוויחה בלי שעשיתי כלום.',
      earnings_month: 'ריבית החודש',
      earnings_total: 'ריבית בסך הכול',
      earnings_on_interest: 'מזה ריבית על ריבית קודמת',
      earnings_bonuses: 'בונוסים',
      forecast_title: 'תחזית ליעד',
      forecast_estimate: 'הערכה',
      forecast_pace: 'בקצב של בערך {average} בחודש, היעד של {goal} יושג בסביבות {date}.',
      forecast_sooner: 'עוד {extra} בחודש יקדימו את זה בערך {time}.',
      sooner_weeks: { one: 'בשבוע', two: 'בשבועיים', other: 'ב־{count} שבועות' },
      sooner_days: { one: 'ביום', two: 'ביומיים', other: 'ב־{count} ימים' },
      forecast_window: {
        one: 'הקצב הוא ההפקדה בחודש האחרון. התוכנית מסתיימת ב־{date}.',
        two: 'הקצב הוא ממוצע ההפקדות בחודשיים האחרונים. התוכנית מסתיימת ב־{date}.',
        other: 'הקצב הוא ממוצע ההפקדות ב־{count} החודשים האחרונים. התוכנית מסתיימת ב־{date}.',
      },
      sim_title: 'מה אם?',
      sim_intro: 'זה רק ניסוי. שום דבר לא נשמר ושום כסף לא זז.',
      sim_deposit_label: 'הפקדה חודשית',
      sim_deposit_value: '{amount} בחודש',
      sim_deposit_exact: 'הפקדה חודשית, סכום מדויק',
      sim_months_label: 'זמן',
      sim_months_value: '{months}, עד {date}',
      sim_months_exact: 'זמן בחודשים, מספר מדויק',
      sim_legend: 'היתרה עם ההפקדה שנבחרה',
      sim_chart_description: 'קו מקווקו הוא התחזית עם ההפקדה והזמן שנבחרו, עד תאריך הסיום',
      sim_result_final: 'בסוף יהיו לך {amount}',
      sim_result_parts: '{deposits} שהפקדת ועוד {interest} שהבנק הוסיף.',
      sim_result_tax: 'אחרי מס של {rate}: {amount}.',
      sim_capped: 'תקרת ההפקדה של התוכנית עוצרת את ההפקדות כאן.',
    },
    en: {
      earnings_title: 'Your money worked for you',
      earnings_intro: 'Money this plan earned without you doing anything.',
      earnings_month: 'Interest this month',
      earnings_total: 'Interest in total',
      earnings_on_interest: 'Of which interest on earlier interest',
      earnings_bonuses: 'Bonuses',
      forecast_title: 'Goal forecast',
      forecast_estimate: 'Estimate',
      forecast_pace: 'At about {average} a month you reach {goal} around {date}.',
      forecast_sooner: '{extra} more a month gets you there about {time} sooner.',
      sooner_weeks: { one: '{count} week', other: '{count} weeks' },
      sooner_days: { one: '{count} day', other: '{count} days' },
      forecast_window: {
        one: 'The pace is your deposit over the last month. The plan ends on {date}.',
        other: 'The pace is your average deposit over the last {count} months. The plan ends on {date}.',
      },
      sim_title: 'What if?',
      sim_intro: 'This is only a what-if. Nothing is saved and no money moves.',
      sim_deposit_label: 'Monthly deposit',
      sim_deposit_value: '{amount} a month',
      sim_deposit_exact: 'Monthly deposit, exact amount',
      sim_months_label: 'Time',
      sim_months_value: '{months}, until {date}',
      sim_months_exact: 'Time in months, exact number',
      sim_legend: 'The balance with the chosen deposit',
      sim_chart_description: 'The dashed line is the projection with the chosen deposit and time, to the end date',
      sim_result_final: 'You would have {amount}',
      sim_result_parts: '{deposits} you put in and {interest} the bank added.',
      sim_result_tax: 'After {rate} tax: {amount}.',
      sim_capped: "The plan's deposit limit stops deposits here.",
    },
  });
  const tKidRequests = FB.messages({
    he: {
      source_pocket_money: 'דמי כיס',
      source_external: 'כסף מתנה',
      ask_button: 'לבקש הפקדה',
      waiting_heading: 'מחכה להורה',
      waiting_caption: 'בקשות להפקדה שמחכות להורה',
      cancel_request: 'ביטול הבקשה',
      cancel_title: 'לבטל את הבקשה?',
      cancel_body: 'הבקשה על {amount} תבוטל, וההורה לא יראה אותה יותר.',
      cancel_keep: 'להשאיר',
      cancel_confirm: 'כן, לבטל',
      cancel_close: 'סגירה',
      answered: 'הורה כבר ענה על הבקשה הזו.',
    },
    en: {
      source_pocket_money: 'Pocket money',
      source_external: 'Gift money',
      ask_button: 'Ask to deposit',
      waiting_heading: 'Waiting for a parent',
      waiting_caption: 'Deposit requests waiting for a parent',
      cancel_request: 'Cancel request',
      cancel_title: 'Cancel this request?',
      cancel_body: 'The request for {amount} will be cancelled and a parent will not see it any more.',
      cancel_keep: 'Keep it',
      cancel_confirm: 'Yes, cancel it',
      cancel_close: 'Close',
      answered: 'A parent has already answered this request.',
    },
  });

  const STATUS_TONE = { active: 'positive', matured: 'warning', closed: 'neutral' };

  function kidPlanRequests(ctx, plan) {
    const cancelled = ctx.local.cancelled || [];
    const waiting = data().pendingRequests(plan.id).filter((request) => !cancelled.includes(request.id));
    const canAsk = plan.status === 'active';
    if (!canAsk && waiting.length === 0) return '';
    const items = waiting.map(
      (request) => html`<li class="item">
        <div class="item-body">
          <div class="item-line"><strong>${ui.money(request.amount_agorot)}</strong><span class="small muted">${tKidRequests(`source_${request.source}`)} · ${ui.num(f.date(request.created_on))}</span></div>
          ${request.note ? html`<p class="small">${ui.userText(request.note)}</p>` : ''}
        </div>
        ${ui.button({ variant: 'secondary', label: tKidRequests('cancel_request'), openDialog: `cancel-${request.id}` })}
        ${ui.dialog({
          id: `cancel-${request.id}`,
          title: tKidRequests('cancel_title'),
          closeLabel: tKidRequests('cancel_close'),
          open: ctx.state === 'cancel-dialog',
          body: html`<p>${tKidRequests('cancel_body', { amount: ui.money(request.amount_agorot) })}</p>`,
          footer: html`${ui.button({ variant: 'secondary', label: tKidRequests('cancel_keep'), closeDialog: true })}${ui.button({ variant: 'danger', label: tKidRequests('cancel_confirm'), action: 'cancelRequest', arg: request.id, closeDialog: true })}`,
        })}
      </li>`,
    );
    return html`<section class="section b-12" ${waiting.length > 0 ? html`aria-labelledby="kid-plan-requests-heading"` : ''}>
      ${canAsk ? html`<div>${ui.linkButton({ to: paths.kidAsk(plan.id), label: tKidRequests('ask_button') })}</div>` : ''}
      ${ctx.state === 'answered' ? ui.notice({ tone: 'info', body: tKidRequests('answered') }) : ''}
      ${waiting.length > 0 ? html`<h2 id="kid-plan-requests-heading">${tKidRequests('waiting_heading')}</h2><ul class="item-list" aria-label="${tKidRequests('waiting_caption')}">${items}</ul>` : ''}
    </section>`;
  }

  function earningsCard(plan) {
    const row = data().earnings.plans.find((item) => item.plan_id === plan.id);
    if (!row) return '';
    return ui.card({
      region: true,
      title: tExtras('earnings_title'),
      sub: tExtras('earnings_intro'),
      body: ui.defList({
        items: [
          { term: tExtras('earnings_month'), description: ui.money(row.interest_this_month) },
          { term: tExtras('earnings_total'), description: ui.money(row.interest_total) },
          { term: tExtras('earnings_on_interest'), description: ui.money(row.interest_on_interest_total) },
          ...(row.bonuses_total > 0 ? [{ term: tExtras('earnings_bonuses'), description: ui.money(row.bonuses_total) }] : []),
        ],
      }),
    });
  }

  function forecastCard(plan) {
    const forecast = data().forecast[plan.id];
    if (!forecast || plan.status !== 'active') return '';
    const sooner = forecast.days_sooner >= 14 ? tExtras('sooner_weeks', { count: Math.round(forecast.days_sooner / 7) }) : tExtras('sooner_days', { count: forecast.days_sooner });
    return ui.card({
      cls: 'b-12',
      region: true,
      title: tExtras('forecast_title'),
      head: ui.tag({ label: tExtras('forecast_estimate') }),
      body: html`<p class="lead">${tExtras('forecast_pace', { average: ui.money(forecast.average_monthly_deposit), goal: ui.money(forecast.goal_amount), date: ui.num(f.date(forecast.reach_date)) })}</p>
        <p>${tExtras('forecast_sooner', { extra: ui.money(forecast.extra), time: sooner })}</p>
        <p class="small muted">${tExtras('forecast_window', { count: forecast.window_months, date: ui.num(f.date(forecast.matures_on)) })}</p>`,
    });
  }

  const SIM_STEP = 5;
  function simulatorLimits(plan) {
    const forecast = data().forecast[plan.id];
    const average = forecast ? forecast.average_monthly_deposit : 0;
    const depositMax = plan.monthly_cap_agorot !== null ? plan.monthly_cap_agorot : Math.max(50000, average * 10);
    return { average: Math.min(average, depositMax), depositMax, monthsMax: data().monthsLeft(plan.id) };
  }
  function simulatorTexts(deposit, months) {
    return {
      deposit: tExtras('sim_deposit_value', { amount: ui.money(deposit) }),
      months: tExtras('sim_months_value', { months: f.months(months), date: ui.num(f.date(data().addMonths(data().today, months), 'month')) }),
    };
  }
  function simulatorResult(plan, deposit, months) {
    const result = data().simulate(plan.id, deposit, months);
    return html`${ui.chart({
        history: [],
        projection: result.points,
        goal: plan.goal_amount_agorot === null ? undefined : plan.goal_amount_agorot,
        maturesOn: plan.matures_on,
        legend: { projection: tExtras('sim_legend') },
        description: tExtras('sim_chart_description').s,
      })}
      <div class="result">
        <p class="result-main">${tExtras('sim_result_final', { amount: ui.money(result.final_balance) })}</p>
        <p>${tExtras('sim_result_parts', { deposits: ui.money(result.deposits_added), interest: ui.money(result.interest_earned) })}</p>
        ${result.tax_rate_bp > 0 ? html`<p class="small muted">${tExtras('sim_result_tax', { rate: ui.num(f.percent(result.tax_rate_bp)), amount: ui.money(result.final_after_tax) })}</p>` : ''}
      </div>
      ${result.limited_by_cap ? ui.notice({ tone: 'info', body: tExtras('sim_capped') }) : ''}`;
  }
  function simulatorCard(plan) {
    if (plan.status !== 'active') return '';
    const limits = simulatorLimits(plan);
    const deposit = limits.average;
    const months = limits.monthsMax;
    const texts = simulatorTexts(deposit, months);
    return ui.card({
      cls: 'b-12',
      region: true,
      title: tExtras('sim_title'),
      sub: tExtras('sim_intro'),
      body: html`<div class="controls">
          <div class="control">
            <div class="control-head"><label class="label" for="sim-deposit">${tExtras('sim_deposit_label')}</label><output class="control-value" id="sim-deposit-value" for="sim-deposit">${texts.deposit}</output></div>
            <div class="range-row">
              <input id="sim-deposit" class="range" type="range" min="0" max="${limits.depositMax / 100}" step="${SIM_STEP}" value="${Math.round(deposit / 100)}" data-input="simulate">
              ${ui.moneyInput({ id: 'sim-deposit-exact', cls: 'input--short', ariaLabel: tExtras('sim_deposit_exact'), value: (deposit / 100).toFixed(2), action: 'simulate' })}
            </div>
            <div class="range-ends"><span>${ui.money(0)}</span><span>${ui.money(limits.depositMax)}</span></div>
          </div>
          <div class="control">
            <div class="control-head"><label class="label" for="sim-months">${tExtras('sim_months_label')}</label><output class="control-value" id="sim-months-value" for="sim-months">${texts.months}</output></div>
            <div class="range-row">
              <input id="sim-months" class="range" type="range" min="1" max="${limits.monthsMax}" step="1" value="${months}" data-input="simulate">
              ${ui.numberInput({ id: 'sim-months-exact', cls: 'input--short', ariaLabel: tExtras('sim_months_exact'), min: 1, max: limits.monthsMax, step: 1, value: months, action: 'simulate' })}
            </div>
            <div class="range-ends"><span>${f.months(1)}</span><span>${f.months(limits.monthsMax)}</span></div>
          </div>
        </div>
        <div id="sim-result" class="stack">${simulatorResult(plan, deposit, months)}</div>`,
    });
  }

  function goalProgress(plan, summary) {
    const reached = summary.goal_reached === true;
    return html`<div class="progress">
      <div class="progress-line"><span>${tKidPlan('goal_progress')}${plan.goal_name ? html`: ${ui.userText(plan.goal_name)}` : ''}</span><span>${tKidPlan('goal_amounts', { saved: ui.money(summary.balance_agorot), goal: ui.money(plan.goal_amount_agorot) })}</span></div>
      ${ui.progress({ value: summary.balance_agorot, max: plan.goal_amount_agorot, label: tKidPlan('goal_progress_bar'), goal: true, done: reached })}
      <div class="progress-line">${reached ? ui.tag({ tone: 'positive', icon: 'check', label: tKidPlan('goal_reached') }) : html`<span>${tKidPlan('goal_left')}: ${ui.money(summary.goal_remaining_agorot)}</span>`}</div>
    </div>`;
  }

  registerScreen({
    id: 'kid-plan',
    route: '/plans/:planId',
    role: 'kid',
    path: '/plans/3',
    title: { he: 'התוכנית', en: 'Plan' },
    entries: [
      { path: '/plans/3', label: { he: 'תוכנית עם מטרה', en: 'Plan (goal plan)' } },
      { path: '/plans/2', label: { he: 'תוכנית רגילה', en: 'Plan (plain plan)' } },
      { path: '/plans/4', label: { he: 'תוכנית שמוכנה לאיסוף', en: 'Plan (ready to collect, long name)' } },
    ],
    states: [
      { id: 'cancel-dialog', label: { he: 'חלון ביטול בקשה', en: 'Cancel request dialog' } },
      { id: 'answered', label: { he: 'הורה כבר ענה', en: 'Parent already answered' } },
      LOADING,
      ERROR,
    ],
    actions: {
      cancelRequest(ctx, element) {
        ctx.set({ cancelled: [...(ctx.local.cancelled || []), Number(element.getAttribute('data-arg'))] });
      },
      simulate(ctx, element) {
        const plan = data().plan(ctx.params.planId);
        const limits = simulatorLimits(plan);
        const get = (id) => document.getElementById(id);
        if (element.id === 'sim-deposit') get('sim-deposit-exact').value = Number(element.value).toFixed(2);
        if (element.id === 'sim-deposit-exact') get('sim-deposit').value = String((W.parseMoney(element.value) || 0) / 100);
        if (element.id === 'sim-months') get('sim-months-exact').value = element.value;
        if (element.id === 'sim-months-exact' && element.value !== '') get('sim-months').value = element.value;
        const deposit = Math.min(limits.depositMax, Math.max(0, W.parseMoney(get('sim-deposit-exact').value) || 0));
        const months = Math.min(limits.monthsMax, Math.max(1, Number(get('sim-months').value) || 1));
        const texts = simulatorTexts(deposit, months);
        ctx.patch('#sim-deposit-value', texts.deposit);
        ctx.patch('#sim-months-value', texts.months);
        ctx.patch('#sim-result', simulatorResult(plan, deposit, months));
      },
    },
    render(ctx) {
      const back = { to: paths.kidHome(), label: tKidPlan('back_home') };
      if (ctx.state === 'loading') return ui.page({ title: tKidPlan('title'), back, body: ui.loadingState() });
      if (ctx.state === 'error') return ui.page({ title: tKidPlan('title'), back, body: ui.errorState({ title: tKidPlan('load_failed'), detail: tErrors('network') }) });
      const plan = data().plan(ctx.params.planId);
      if (!plan || plan.kid_id !== data().me.kid.id) return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      const summary = data().summary(plan.id);
      const series = data().series(plan.id);
      const hasGoal = plan.goal_amount_agorot !== null;
      const terms = W.planTerms(plan, tKidPlan('rate_bonus', { rate: ui.num(f.percent(plan.bonus_rate_bp)), date: ui.num(f.date(plan.bonus_until || '')), base: ui.num(f.percent(plan.base_rate_bp)) }));
      const taxPaid = summary.balance_agorot - summary.net_if_ended_today_agorot;

      const meta = html`<div class="page-meta">${hasGoal ? ui.tag({ tone: 'accent', label: tKidPlan('tag_goal') }) : ''}${ui.tag({ tone: STATUS_TONE[plan.status], label: tKidPlan(`status_${plan.status}`) })}</div>
        ${plan.status === 'matured' ? html`<p class="page-context">${tKidPlan('matured_hint')}</p>` : ''}${plan.status === 'closed' ? html`<p class="page-context">${tKidPlan('closed_hint')}</p>` : ''}`;
      const summaryCard = ui.card({
        body: html`${ui.stat({ label: tKidPlan('balance'), value: ui.figure(summary.balance_agorot) })}
          ${ui.stat({ label: tKidPlan('deposits_total'), value: ui.money(summary.deposits_total_agorot) })}
          ${hasGoal ? goalProgress(plan, summary) : ''}`,
      });
      const chartCard = ui.card({
        cls: 'b-8',
        title: tKidPlan('chart_title'),
        body: ui.chart({ history: series.history, projection: series.projection, goal: hasGoal ? plan.goal_amount_agorot : undefined, maturesOn: plan.matures_on }),
      });
      const termsCard = ui.card({
        cls: 'b-7',
        title: tKidPlan('terms_title'),
        body: ui.defList({
          items: [
            { term: tKidPlan('term_rate'), description: terms.rate },
            { term: tKidPlan('term_ends'), description: ui.num(f.date(plan.matures_on)) },
            { term: tKidPlan('term_accepts'), description: terms.accepts },
            ...terms.caps,
            { term: tTerms('label_withdrawal_rule'), description: terms.withdrawal },
            { term: tKidPlan('term_tax'), description: terms.tax },
          ],
        }),
      });
      const endedCard =
        plan.status === 'closed'
          ? ''
          : ui.card({
              cls: 'b-5',
              title: tKidPlan('ended_title'),
              body: ui.defList({
                items: [
                  { term: tKidPlan('ended_balance'), description: ui.money(summary.balance_agorot) },
                  ...(plan.tax_rate_bp > 0 ? [{ term: tKidPlan('ended_tax'), description: ui.money(-taxPaid, { signed: true }) }] : []),
                  { term: tKidPlan('ended_receive'), description: ui.money(summary.net_if_ended_today_agorot), total: true },
                ],
              }),
            });
      const entries = ui.section({
        cls: 'b-12',
        title: tKidPlan('entries_title'),
        body: ui.dataList({
          caption: tKidPlan('entries_caption'),
          columns: W.entryColumns(tKidPlan),
          rows: data().entriesOf(plan.id),
          empty: html`<p class="muted">${tKidPlan('entries_empty')}</p>`,
        }),
      });
      return ui.page({
        title: plan.name,
        titleIsUserText: true,
        back,
        body: html`${meta}<div class="bento"><div class="stack b-4">${summaryCard}${earningsCard(plan)}</div>${chartCard}${kidPlanRequests(ctx, plan)}${forecastCard(plan)}${simulatorCard(plan)}${termsCard}${endedCard}${entries}</div>`,
      });
    },
  });

  // ================================================================ Parent Overview
  const tOverview = FB.messages({
    he: {
      title: 'סקירה',
      open_plan: 'פתיחת תוכנית',
      kids_heading: 'הילדים',
      kids_caption: 'הילדים והחיסכון שלהם',
      col_name: 'שם',
      col_total: 'סך החיסכון',
      col_month: 'דמי כיס החודש',
      col_status: 'מצב',
      col_ready: 'מוכנות לגבייה',
      status_below: 'מתחת למינימום',
      status_met: 'המינימום הושג',
      ready_heading: 'תוכניות שמוכנות לגבייה',
      ready_caption: 'תוכניות שמוכנות לגבייה, לפי ילד',
      col_plan: 'תוכנית',
      col_balance: 'יתרה',
      col_matured: 'הבשילה ב־',
      empty_title: 'עדיין אין ילדים',
      empty_body: 'כדי להתחיל, מוסיפים ילדים בעמוד האנשים.',
      people_action: 'מעבר לאנשים',
    },
    en: {
      title: 'Overview',
      open_plan: 'Open a plan',
      kids_heading: 'Kids',
      kids_caption: 'Kids and their savings',
      col_name: 'Name',
      col_total: 'Total saved',
      col_month: 'Pocket money this month',
      col_status: 'Status',
      col_ready: 'Ready to collect',
      status_below: 'Below the minimum',
      status_met: 'Minimum met',
      ready_heading: 'Plans ready to collect',
      ready_caption: 'Plans ready to collect, by kid',
      col_plan: 'Plan',
      col_balance: 'Balance',
      col_matured: 'Matured on',
      empty_title: 'No kids yet',
      empty_body: 'To start, add kids on the People screen.',
      people_action: 'Go to People',
    },
  });
  const tOverviewRequests = FB.messages({
    he: {
      waiting_heading: 'בקשות שממתינות ({count})',
      waiting_caption: 'בקשות להפקדה שממתינות לאישור, מהישנה לחדשה',
      plan_waiting_heading: 'בקשות שממתינות בתוכנית ({count})',
      plan_waiting_caption: 'בקשות להפקדה בתוכנית הזו שממתינות לאישור',
      hasnt_asked_heading: 'עוד לא ביקשו החודש',
      hasnt_asked_caption: 'ילדים שעוד לא ביקשו הפקדה החודש',
    },
    en: {
      waiting_heading: 'Requests waiting ({count})',
      waiting_caption: 'Deposit requests waiting for approval, oldest first',
      plan_waiting_heading: 'Requests waiting in this plan ({count})',
      plan_waiting_caption: "This plan's deposit requests waiting for approval",
      hasnt_asked_heading: "Hasn't asked yet this month",
      hasnt_asked_caption: "Kids who haven't asked for a deposit this month",
    },
  });
  const tSlots = FB.messages({
    he: {
      action_bonus: 'בונוס',
      action_bonus_reason: 'רק בתוכנית פעילה',
      overview_heading: 'בונוסים שמחכים להחלטה',
      overview_link: 'להחלטה במסך הפרסים',
      overview_caption: 'בונוסים שמחכים להחלטה',
      col_kid: 'ילד',
      col_what_for: 'על מה',
      col_bonus: 'בונוס',
      col_why: 'למה זה מחכה',
      reason_monthly_limit: 'מעל המגבלה של החודש',
      reason_no_plan: 'אין תוכנית לשלם אליה',
      reason_other: 'מחכה להחלטה',
    },
    en: {
      action_bonus: 'Bonus',
      action_bonus_reason: 'Only on an active plan',
      overview_heading: 'Bonuses waiting for you',
      overview_link: 'Decide in Rewards',
      overview_caption: 'Bonuses waiting for you',
      col_kid: 'Kid',
      col_what_for: 'What for',
      col_bonus: 'Bonus',
      col_why: 'Why it waits',
      reason_monthly_limit: "Over this month's limit",
      reason_no_plan: 'No plan to pay it into',
      reason_other: 'Waiting for a decision',
    },
  });

  /** The waiting requests of the overview or of one plan, with the notice a decline leaves behind. */
  function waitingRequests(ctx, { planId, heading, caption, showWho, backTo, cls }) {
    const all = data().pendingRequests(planId).filter((request) => !(ctx.state === 'hasnt-asked' && request.kid_id === 3));
    const declined = [...(ctx.local.declined || []), ...(ctx.state === 'declined' && all.length > 0 ? [all[0].id] : [])];
    const requests = all.filter((request) => !declined.includes(request.id));
    const notice = all.length !== requests.length ? ui.notice({ tone: 'info', body: W.tRequests('declined_notice') }) : '';
    if (requests.length === 0) return notice ? html`<div class="${cls}">${notice}</div>` : '';
    return ui.section({
      cls,
      title: heading(requests.length),
      body: html`${notice}${W.requestRows({ requests, showWho, caption, backTo, declineAction: 'decline', openDecline: ctx.state === 'decline-dialog' ? requests[0].id : undefined })}`,
    });
  }
  const declineAction = (ctx, element) => ctx.set({ declined: [...(ctx.local.declined || []), Number(element.getAttribute('data-arg'))] });

  registerScreen({
    id: 'parent-overview',
    route: '/parent',
    role: 'parent',
    title: { he: 'סקירה', en: 'Overview' },
    states: [
      { id: 'decline-dialog', label: { he: 'חלון דחיית בקשה', en: 'Decline dialog' } },
      { id: 'declined', label: { he: 'אחרי דחייה', en: 'After a decline' } },
      { id: 'hasnt-asked', label: { he: 'ילדה שעוד לא ביקשה', en: "A kid hasn't asked" } },
      { id: 'empty', label: { he: 'בלי ילדים', en: 'No kids' } },
      LOADING,
      ERROR,
    ],
    actions: { decline: declineAction },
    render(ctx) {
      const actions = ui.linkButton({ to: paths.parentOpenPlan(), label: tOverview('open_plan') });
      const page = (body) => ui.page({ title: tOverview('title'), actions, body });
      if (ctx.state === 'loading') return page(ui.loadingState());
      if (ctx.state === 'error') return page(ui.errorState({ title: tErrors('network') }));
      if (ctx.state === 'empty') {
        return page(ui.emptyState({ icon: 'people', title: tOverview('empty_title'), body: tOverview('empty_body'), action: ui.linkButton({ to: paths.parentPeople(), variant: 'secondary', label: tOverview('people_action') }) }));
      }
      const kids = data().overview.kids;
      const kidLink = (id, name) => ui.link({ to: paths.parentKid(id), cls: 'cell-link', label: ui.userText(name) });
      const planLink = (plan) => ui.link({ to: paths.parentPlan(plan.plan_id), cls: 'cell-link', label: ui.userText(plan.name) });

      const requests = waitingRequests(ctx, {
        cls: 'b-12',
        showWho: true,
        heading: (count) => tOverviewRequests('waiting_heading', { count }),
        caption: tOverviewRequests('waiting_caption'),
      });
      const silent = ctx.state === 'hasnt-asked' ? kids.filter((kid) => kid.kid_id === 3) : kids.filter((kid) => kid.hasnt_asked);
      const hasntAsked =
        silent.length > 0
          ? ui.section({
              cls: 'b-12',
              title: tOverviewRequests('hasnt_asked_heading'),
              body: html`<ul class="names" aria-label="${tOverviewRequests('hasnt_asked_caption')}">${silent.map((kid) => html`<li>${ui.tag({ label: ui.userText(kid.display_name) })}</li>`)}</ul>`,
            })
          : '';
      const kidsTable = ui.section({
        cls: 'b-12',
        title: tOverview('kids_heading'),
        body: ui.dataList({
          caption: tOverview('kids_caption'),
          rows: kids,
          columns: [
            { key: 'kid', header: tOverview('col_name'), primary: true, cell: (kid) => kidLink(kid.kid_id, kid.display_name) },
            { key: 'total', header: tOverview('col_total'), cell: (kid) => ui.money(kid.total_saved) },
            { key: 'month', header: tOverview('col_month'), cell: (kid) => html`${ui.money(kid.pocket_money_deposited)} ${tCommon('of')} ${ui.money(kid.min_saving)}` },
            {
              key: 'status',
              header: tOverview('col_status'),
              cell: (kid) => (kid.shortfall ? ui.tag({ tone: 'warning', icon: 'warning', label: tOverview('status_below') }) : ui.tag({ tone: 'positive', icon: 'check', label: tOverview('status_met') })),
            },
            {
              key: 'ready',
              header: tOverview('col_ready'),
              cell: (kid) =>
                kid.matured.length === 0
                  ? tCommon('none')
                  : html`<ul class="stack stack--tight">${kid.matured.map((plan) => html`<li>${planLink(plan)}<span class="cell-sub">${ui.money(plan.balance)} · ${ui.num(f.date(plan.matures_on))}</span></li>`)}</ul>`,
            },
          ],
        }),
      });
      const readyPlans = kids.flatMap((kid) => kid.matured.map((plan) => ({ ...plan, kid })));
      const ready =
        readyPlans.length > 0
          ? ui.section({
              cls: 'b-7',
              title: tOverview('ready_heading'),
              body: ui.dataList({
                caption: tOverview('ready_caption'),
                rows: readyPlans,
                columns: [
                  { key: 'kid', header: tOverview('col_name'), primary: true, cell: (plan) => kidLink(plan.kid.kid_id, plan.kid.display_name) },
                  { key: 'plan', header: tOverview('col_plan'), cell: planLink },
                  { key: 'balance', header: tOverview('col_balance'), cell: (plan) => ui.money(plan.balance) },
                  { key: 'matured', header: tOverview('col_matured'), cell: (plan) => ui.num(f.date(plan.matures_on)) },
                ],
              }),
            })
          : '';
      const waitingAwards = kids.flatMap((kid) => kid.awards_waiting.map((award) => ({ ...award, kid_name: kid.display_name })));
      const reason = (award) => tSlots(award.reason === 'monthly_limit' ? 'reason_monthly_limit' : award.reason === 'no_plan' ? 'reason_no_plan' : 'reason_other');
      const bonuses =
        waitingAwards.length > 0
          ? ui.section({
              cls: 'b-5',
              title: tSlots('overview_heading'),
              link: ui.link({ to: paths.parentRewards('awards'), label: tSlots('overview_link') }),
              body: ui.dataList({
                caption: tSlots('overview_caption'),
                rows: waitingAwards,
                columns: [
                  { key: 'kid', header: tSlots('col_kid'), primary: true, cell: (award) => ui.userText(award.kid_name) },
                  { key: 'what_for', header: tSlots('col_what_for'), cell: (award) => ui.userText(award.title) },
                  { key: 'bonus', header: tSlots('col_bonus'), align: 'end', cell: (award) => ui.money(award.bonus_agorot) },
                  { key: 'why', header: tSlots('col_why'), cell: reason },
                ],
              }),
            })
          : '';
      return page(html`<div class="bento">${requests}${hasntAsked}${kidsTable}${ready}${bonuses}</div>`);
    },
  });

  // ================================================================ Parent Plan
  const tParentPlan = FB.messages({
    he: {
      title: 'התוכנית',
      back_kid: 'חזרה אל {name}',
      back_overview: 'חזרה לסקירה',
      load_failed: 'לא הצלחנו לטעון את התוכנית',
      kid_link: '{name}',
      status_active: 'פעילה',
      status_matured: 'הבשילה, מוכנה לגבייה',
      status_closed: 'סגורה',
      summary_title: 'סיכום',
      balance: 'יתרה',
      deposits_total: 'סך ההפקדות',
      profit: 'רווח',
      interest_earned: 'ריבית שהצטברה',
      bonuses_earned: 'בונוסים שהתקבלו',
      net_if_ended: 'סכום אחרי מס אם התוכנית תסתיים היום',
      monthly_cap_left: 'נותר בתקרה החודשית',
      total_cap_left: 'נותר בתקרה הכוללת',
      terms_title: 'תנאים',
      term_opened: 'נפתחה',
      term_ends: 'תאריך סיום',
      term_rate: 'ריבית',
      term_accepts: 'סוגי הפקדה',
      term_tax: 'מס',
      term_goal: 'יעד',
      rate_bonus: '{rate} בשנה עד {date}, ואחר כך {base} בשנה',
      chart_title: 'הצמיחה של הכסף',
      actions_title: 'פעולות',
      action_deposit: 'הפקדה',
      action_withdraw: 'משיכה מוקדמת',
      action_pay_out: 'פדיון',
      action_roll_over: 'העברה לתוכנית אחרת',
      action_rename: 'שינוי שם ויעד',
      reason_matured: 'התוכנית הבשילה. אפשר לפדות או להעביר.',
      reason_active: 'זמין כשהתוכנית תבשיל ב־{date}.',
      reason_closed: 'התוכנית סגורה.',
      entries_title: 'רשומות',
      entries_caption: 'הרשומות של התוכנית, מהחדשה לישנה',
      entries_empty: 'עדיין אין רשומות בתוכנית.',
      entries_actions: 'פעולות',
      col_date: 'תאריך',
      col_kind: 'סוג',
      col_amount: 'סכום',
      col_note: 'הערה',
      col_recorded: 'נרשם',
      by_bank: 'הבנק',
      by_unknown: 'לא ידוע',
      reverse: 'ביטול הרשומה',
      reverse_label: 'ביטול {kind} מתאריך {date}',
      rename_title: 'שינוי שם ויעד',
      rename_hint: 'רק השם והיעד ניתנים לשינוי אחרי פתיחה.',
      field_name: 'שם התוכנית',
      field_goal_name: 'שם היעד',
      field_goal_amount: 'סכום היעד',
      name_required: 'צריך להזין שם.',
      goal_name_required: 'צריך להזין שם יעד.',
      goal_amount_required: 'צריך להזין סכום יעד גדול מאפס.',
      saved: 'התוכנית עודכנה.',
      close: 'סגירה',
    },
    en: {
      title: 'Plan',
      back_kid: 'Back to {name}',
      back_overview: 'Back to Overview',
      load_failed: 'We could not load the plan',
      kid_link: 'Belongs to {name}',
      status_active: 'Active',
      status_matured: 'Matured, ready to collect',
      status_closed: 'Closed',
      summary_title: 'Summary',
      balance: 'Balance',
      deposits_total: 'Total deposits',
      profit: 'Profit',
      interest_earned: 'Interest earned',
      bonuses_earned: 'Bonuses earned',
      net_if_ended: 'After tax if the plan ended today',
      monthly_cap_left: 'Monthly cap remaining',
      total_cap_left: 'Total cap remaining',
      terms_title: 'Terms',
      term_opened: 'Opened',
      term_ends: 'Ends',
      term_rate: 'Rate',
      term_accepts: 'Money accepted',
      term_tax: 'Tax',
      term_goal: 'Goal',
      rate_bonus: '{rate} a year until {date}, then {base} a year',
      chart_title: 'How the money grows',
      actions_title: 'Actions',
      action_deposit: 'Record a deposit',
      action_withdraw: 'Withdraw early',
      action_pay_out: 'Pay out',
      action_roll_over: 'Move to another plan',
      action_rename: 'Rename / edit goal',
      reason_matured: 'The plan has matured. You can pay it out or move it.',
      reason_active: 'Available once the plan matures on {date}.',
      reason_closed: 'The plan is closed.',
      entries_title: 'Entries',
      entries_caption: 'Plan entries, newest first',
      entries_empty: 'There are no entries in this plan yet.',
      entries_actions: 'Actions',
      col_date: 'Date',
      col_kind: 'Kind',
      col_amount: 'Amount',
      col_note: 'Note',
      col_recorded: 'Recorded by',
      by_bank: 'The bank',
      by_unknown: 'Unknown',
      reverse: 'Reverse',
      reverse_label: 'Reverse the {kind} of {date}',
      rename_title: 'Rename / edit goal',
      rename_hint: 'Only the name and the goal can change after opening.',
      field_name: 'Plan name',
      field_goal_name: 'Goal name',
      field_goal_amount: 'Goal amount',
      name_required: 'Enter a name.',
      goal_name_required: 'Enter a goal name.',
      goal_amount_required: 'Enter a goal amount above zero.',
      saved: 'The plan was updated.',
      close: 'Close',
    },
  });

  const canReverse = (entry) => !entry.reversed && ((entry.kind === 'deposit' && entry.source !== 'rollover') || ['bonus', 'withdrawal', 'payout'].includes(entry.kind));

  function planActions(plan) {
    const date = ui.num(f.date(plan.matures_on));
    const notActive = plan.status === 'matured' ? tParentPlan('reason_matured') : tParentPlan('reason_closed');
    const notMatured = plan.status === 'active' ? tParentPlan('reason_active', { date }) : tParentPlan('reason_closed');
    const active = plan.status === 'active';
    const items = [
      { label: tParentPlan('action_deposit'), to: paths.parentDeposit(plan.id), primary: true, reason: active ? null : notActive },
      {
        label: tParentPlan('action_withdraw'),
        to: paths.parentWithdraw(plan.id),
        reason: !active ? notActive : plan.withdrawal_rule === 'locked' ? tTerms('sentence_locked_until', { date }) : null,
      },
      { label: tParentPlan('action_pay_out'), to: paths.parentPayOut(plan.id), primary: true, reason: plan.status === 'matured' ? null : notMatured },
      { label: tParentPlan('action_roll_over'), to: paths.parentRollOver(plan.id), reason: plan.status === 'matured' ? null : notMatured },
    ];
    return html`<ul class="actions" role="list">
      ${items.map((item) => html`<li>${item.reason ? ui.unavailable({ label: item.label, reason: item.reason }) : ui.linkButton({ to: item.to, label: item.label, variant: item.primary ? 'primary' : 'secondary' })}</li>`)}
      <li>${ui.button({ variant: 'quiet', label: tParentPlan('action_rename'), openDialog: 'rename-plan' })}</li>
      <li>${active ? ui.linkButton({ to: paths.parentPlanBonus(plan.id), variant: 'secondary', icon: 'star', label: tSlots('action_bonus') }) : ui.unavailable({ label: tSlots('action_bonus'), icon: 'star', reason: tSlots('action_bonus_reason') })}</li>
    </ul>`;
  }

  function renameDialog(ctx, plan) {
    return ui.dialog({
      id: 'rename-plan',
      title: tParentPlan('rename_title'),
      closeLabel: tParentPlan('close'),
      open: ctx.state === 'rename-dialog',
      body: html`<form id="rename-plan-form" class="form" novalidate data-action="rename">
        <p class="muted">${tParentPlan('rename_hint')}</p>
        ${ui.field({ id: 'rename-name', label: tParentPlan('field_name'), control: ui.textInput({ id: 'rename-name', value: plan.name, maxLength: 100 }) })}
        ${
          plan.is_goal
            ? html`${ui.field({ id: 'rename-goal', label: tParentPlan('field_goal_name'), control: ui.textInput({ id: 'rename-goal', value: plan.goal_name || '', maxLength: 100 }) })}
                ${ui.field({ id: 'rename-amount', label: tParentPlan('field_goal_amount'), control: ui.moneyInput({ id: 'rename-amount', value: (plan.goal_amount_agorot / 100).toFixed(2) }) })}`
            : ''
        }
      </form>`,
      footer: html`${ui.button({ variant: 'secondary', label: tCommon('cancel'), closeDialog: true })}${ui.button({ type: 'submit', form: 'rename-plan-form', label: tCommon('save') })}`,
    });
  }

  registerScreen({
    id: 'parent-plan',
    route: '/parent/plans/:planId',
    role: 'parent',
    path: '/parent/plans/1',
    title: { he: 'התוכנית', en: 'Plan' },
    entries: [
      { path: '/parent/plans/1', label: { he: 'תוכנית פעילה', en: 'Plan (active)' } },
      { path: '/parent/plans/3', label: { he: 'תוכנית עם מטרה', en: 'Plan (goal plan, locked)' } },
      { path: '/parent/plans/4', label: { he: 'תוכנית שהבשילה', en: 'Plan (matured, long name)' } },
    ],
    states: [
      { id: 'rename-dialog', label: { he: 'חלון שינוי שם ויעד', en: 'Rename dialog' } },
      { id: 'decline-dialog', label: { he: 'חלון דחיית בקשה', en: 'Decline dialog' } },
      { id: 'declined', label: { he: 'אחרי דחייה', en: 'After a decline' } },
      LOADING,
      ERROR,
    ],
    actions: {
      decline: declineAction,
      rename: (ctx) => ctx.go(ctx.path, { flash: tParentPlan('saved') }),
    },
    render(ctx) {
      const overviewBack = { to: paths.parentOverview(), label: tParentPlan('back_overview') };
      if (ctx.state === 'loading') return ui.page({ title: tParentPlan('title'), back: overviewBack, body: ui.loadingState() });
      if (ctx.state === 'error') return ui.page({ title: tParentPlan('title'), back: overviewBack, body: ui.errorState({ title: tParentPlan('load_failed'), detail: tErrors('network') }) });
      const plan = data().plan(ctx.params.planId);
      if (!plan) return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      const summary = data().summary(plan.id);
      const series = data().series(plan.id);
      const kid = data().user(plan.kid_id);
      const terms = W.planTerms(plan, tParentPlan('rate_bonus', { rate: ui.num(f.percent(plan.bonus_rate_bp)), date: ui.num(f.date(plan.bonus_until || '')), base: ui.num(f.percent(plan.base_rate_bp)) }));
      const hasCaps = summary.monthly_cap_remaining_agorot !== null || summary.total_cap_remaining_agorot !== null;

      const meta = html`<div class="page-meta">${ui.link({ to: paths.parentKid(kid.id), label: tParentPlan('kid_link', { name: ui.userText(kid.display_name) }) })}${ui.tag({ tone: STATUS_TONE[plan.status], label: tParentPlan(`status_${plan.status}`) })}</div>`;
      const summaryCard = ui.card({
        cls: 'b-7',
        title: tParentPlan('summary_title'),
        body: html`<div class="stat-grid">
            ${ui.stat({ label: tParentPlan('balance'), value: ui.figure(summary.balance_agorot), wide: true })}
            ${ui.stat({ label: tParentPlan('deposits_total'), value: ui.money(summary.deposits_total_agorot) })}
            ${ui.stat({ label: tParentPlan('profit'), value: ui.money(summary.profit_agorot) })}
            ${ui.stat({ label: tParentPlan('interest_earned'), value: ui.money(summary.interest_earned_agorot) })}
            ${summary.bonuses_earned_agorot > 0 ? ui.stat({ label: tParentPlan('bonuses_earned'), value: ui.money(summary.bonuses_earned_agorot) }) : ''}
            ${plan.status !== 'closed' ? ui.stat({ label: tParentPlan('net_if_ended'), value: ui.money(summary.net_if_ended_today_agorot) }) : ''}
          </div>
          ${
            hasCaps
              ? ui.defList({
                  items: [
                    ...(summary.monthly_cap_remaining_agorot !== null ? [{ term: tParentPlan('monthly_cap_left'), description: ui.money(summary.monthly_cap_remaining_agorot) }] : []),
                    ...(summary.total_cap_remaining_agorot !== null ? [{ term: tParentPlan('total_cap_left'), description: ui.money(summary.total_cap_remaining_agorot) }] : []),
                  ],
                })
              : ''
          }`,
      });
      const termsCard = ui.card({
        cls: 'b-5',
        title: tParentPlan('terms_title'),
        body: ui.defList({
          items: [
            { term: tParentPlan('term_opened'), description: ui.num(f.date(plan.opened_on)) },
            { term: tParentPlan('term_ends'), description: ui.num(f.date(plan.matures_on)) },
            { term: tParentPlan('term_rate'), description: terms.rate },
            { term: tParentPlan('term_accepts'), description: terms.accepts },
            ...terms.caps,
            { term: tTerms('label_withdrawal_rule'), description: terms.withdrawal },
            { term: tParentPlan('term_tax'), description: terms.tax },
            ...(plan.goal_amount_agorot !== null ? [{ term: tParentPlan('term_goal'), description: html`${plan.goal_name ? html`${ui.userText(plan.goal_name)}, ` : ''}${ui.money(plan.goal_amount_agorot)}` }] : []),
          ],
        }),
      });
      const chartCard = ui.card({
        cls: 'b-8',
        title: tParentPlan('chart_title'),
        body: ui.chart({ history: series.history, projection: series.projection, goal: plan.goal_amount_agorot === null ? undefined : plan.goal_amount_agorot, maturesOn: plan.matures_on }),
      });
      const actionsCard = ui.card({ cls: 'b-4', title: tParentPlan('actions_title'), body: planActions(plan) });
      const requests = waitingRequests(ctx, {
        cls: 'b-12',
        planId: plan.id,
        showWho: false,
        backTo: paths.parentPlan(plan.id),
        heading: (count) => tOverviewRequests('plan_waiting_heading', { count }),
        caption: tOverviewRequests('plan_waiting_caption'),
      });
      const author = (entry) => {
        if (entry.created_by === null) return tParentPlan('by_bank');
        const user = data().user(entry.created_by);
        return user ? ui.userText(user.display_name) : tParentPlan('by_unknown');
      };
      const entries = ui.section({
        cls: 'b-12',
        title: tParentPlan('entries_title'),
        body: ui.dataList({
          caption: tParentPlan('entries_caption'),
          rows: data().entriesOf(plan.id),
          columns: [
            ...W.entryColumns(tParentPlan),
            { key: 'recorded', header: tParentPlan('col_recorded'), cell: (entry) => html`${author(entry)}<span class="cell-sub">${ui.num(f.dateTime(entry.created_at))}</span>` },
          ],
          actionsHeader: tParentPlan('entries_actions'),
          rowAction: (entry) =>
            canReverse(entry)
              ? ui.linkButton({
                  variant: 'secondary',
                  to: paths.parentReverse(entry.plan_id, entry.id),
                  label: tParentPlan('reverse'),
                  ariaLabel: tParentPlan('reverse_label', { kind: tEntries(`kind_${entry.kind}`), date: f.date(entry.effective_date) }),
                })
              : '',
          empty: html`<p class="muted">${tParentPlan('entries_empty')}</p>`,
        }),
      });
      return ui.page({
        title: plan.name,
        titleIsUserText: true,
        back: { to: paths.parentKid(kid.id), label: tParentPlan('back_kid', { name: ui.userText(kid.display_name) }) },
        body: html`${meta}<div class="bento">${summaryCard}${termsCard}${chartCard}${actionsCard}${requests}${entries}</div>${renameDialog(ctx, plan)}`,
      });
    },
  });

  // ================================================================ Deposit form
  const tDeposit = FB.messages({
    he: {
      deposit_amount: 'סכום (₪)',
      deposit_source: 'מקור',
      deposit_date: 'תאריך אפקטיבי',
      deposit_date_hint: 'אפשר לחזור אחורה עד {date}',
      deposit_date_invalid: 'התאריך צריך להיות בין {earliest} להיום',
      deposit_no_sources_title: 'אי אפשר להפקיד בתוכנית הזו',
      deposit_no_sources: 'התוכנית מקבלת רק כסף שמועבר מתוכנית אחרת, ולכן אין בה הפקדה רגילה.',
      deposit_preview_empty: 'אחרי שמקלידים סכום ובוחרים מקור תופיע כאן ההשפעה של ההפקדה.',
      deposit_new_balance: 'יתרה חדשה',
      deposit_monthly_cap_left: 'נותר בתקרה החודשית',
      deposit_total_cap_left: 'נותר בתקרה הכוללת',
      deposit_confirm: 'אישור הפקדה',
      deposit_done: 'נרשמה הפקדה של {amount}.',
    },
    en: {
      deposit_amount: 'Amount (₪)',
      deposit_source: 'Source',
      deposit_date: 'Effective date',
      deposit_date_hint: 'Can go back as far as {date}',
      deposit_date_invalid: 'The date must be between {earliest} and today',
      deposit_no_sources_title: 'Deposits are not possible in this plan',
      deposit_no_sources: 'This plan only receives money moved from another plan, so it has no ordinary deposit.',
      deposit_preview_empty: 'Once you type an amount and choose a source, the effect of the deposit shows here.',
      deposit_new_balance: 'New balance',
      deposit_monthly_cap_left: 'Monthly cap remaining',
      deposit_total_cap_left: 'Total cap remaining',
      deposit_confirm: 'Confirm deposit',
      deposit_done: 'Recorded a deposit of {amount}.',
    },
  });

  const depositSources = (plan) => [...(plan.accepts_pocket_money ? ['pocket_money'] : []), ...(plan.accepts_external ? ['external'] : [])];

  /** The preview of a deposit: the figures, the refusal, or the sentence shown before anything is typed. */
  function depositPreview(plan, amount, source) {
    const summary = data().summary(plan.id);
    if (!amount || amount <= 0 || !source) return { ok: false, html: W.previewPanel({ rows: [], status: 'idle', emptyText: tDeposit('deposit_preview_empty') }) };
    const overMonthly = summary.monthly_cap_remaining_agorot !== null && amount > summary.monthly_cap_remaining_agorot;
    const overTotal = summary.total_cap_remaining_agorot !== null && amount > summary.total_cap_remaining_agorot;
    if (overMonthly || overTotal) {
      return { ok: false, html: W.previewPanel({ rows: [], status: 'error', emptyText: '', error: { message: tErrors('cap_exceeded') } }) };
    }
    const rows = [
      ...(summary.monthly_cap_remaining_agorot !== null ? [{ label: tDeposit('deposit_monthly_cap_left'), value: ui.money(summary.monthly_cap_remaining_agorot - amount) }] : []),
      ...(summary.total_cap_remaining_agorot !== null ? [{ label: tDeposit('deposit_total_cap_left'), value: ui.money(summary.total_cap_remaining_agorot - amount) }] : []),
      { label: tDeposit('deposit_new_balance'), value: ui.money(summary.balance_agorot + amount), emphasis: true },
    ];
    return { ok: true, html: W.previewPanel({ rows, status: 'ready', emptyText: '' }) };
  }

  /** What each viewer state has typed into the form. */
  const DEPOSIT_STATES = {
    preview: { amount: '40.00', source: 'pocket_money' },
    refused: { amount: '75.00', source: 'pocket_money' },
    'amount-invalid': { amount: '12,5x', source: 'pocket_money' },
  };

  registerScreen({
    id: 'parent-deposit',
    route: '/parent/plans/:planId/deposit',
    role: 'parent',
    formPage: true,
    path: '/parent/plans/1/deposit',
    title: { he: 'הפקדה', en: 'Deposit' },
    states: [
      { id: 'preview', label: { he: 'עם תצוגה מקדימה', en: 'With a preview' } },
      { id: 'refused', label: { he: 'הפקדה מעל התקרה', en: 'Refused: over the cap' } },
      { id: 'amount-invalid', label: { he: 'סכום לא תקין', en: 'Invalid amount' } },
      LOADING,
    ],
    actions: {
      preview(ctx) {
        const plan = data().plan(ctx.params.planId);
        const amount = W.parseMoney(document.getElementById('amount').value);
        const chosen = document.querySelector('input[name="source"]:checked');
        const preview = depositPreview(plan, amount, chosen ? chosen.value : '');
        ctx.patch('#form-preview', preview.html);
        document.getElementById('form-confirm').disabled = !preview.ok;
      },
      confirm(ctx) {
        const amount = W.parseMoney(document.getElementById('amount').value) || 0;
        ctx.go(paths.parentPlan(ctx.params.planId), { flash: tDeposit('deposit_done', { amount: ui.money(amount) }) });
      },
    },
    render(ctx) {
      const title = tEntries('kind_deposit');
      if (ctx.state === 'loading') return ui.page({ title, body: ui.loadingState({ label: W.tForm('loading') }) });
      const plan = data().plan(ctx.params.planId);
      if (!plan) return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      const sources = depositSources(plan);
      if (sources.length === 0) {
        return ui.page({ title, back: { to: paths.parentPlan(plan.id), label: W.tForm('back_to_plan') }, body: ui.notice({ tone: 'info', title: tDeposit('deposit_no_sources_title'), body: tDeposit('deposit_no_sources') }) });
      }
      const typed = DEPOSIT_STATES[ctx.state] || { amount: '', source: sources.length === 1 ? sources[0] : '' };
      const amount = W.parseMoney(typed.amount);
      const preview = depositPreview(plan, amount, typed.source);
      const earliest = data().earliestDepositDate;
      return W.moneyForm({
        title,
        plan,
        cancelTo: paths.parentPlan(plan.id),
        confirm: { label: tDeposit('deposit_confirm'), action: 'confirm', disabled: !preview.ok },
        preview: preview.html,
        inputs: html`${W.amountField({ label: tDeposit('deposit_amount'), value: typed.amount, action: 'preview', error: typed.amount && amount === null ? W.tForm('amount_invalid') : undefined })}
          ${ui.radioGroup({ legend: tDeposit('deposit_source'), name: 'source', value: typed.source, action: 'preview', options: sources.map((source) => ({ value: source, label: tEntries(`source_${source}`) })) })}
          ${ui.field({ id: 'date', label: tDeposit('deposit_date'), hint: tDeposit('deposit_date_hint', { date: ui.num(f.date(earliest)) }), control: ui.dateInput({ id: 'date', value: data().today, min: earliest, max: data().today }) })}
          ${W.noteField()}`,
      });
    },
  });
})();
