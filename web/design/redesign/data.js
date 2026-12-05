/*
  Sample data: one family, used by every screen so the numbers agree from screen to screen.
  Amounts are in agorot and dates are YYYY-MM-DD, as in the app's API. "Today" is 5 December 2026.
  Field names follow web/src/lib/api so a screen reads here what the real screen reads from the server.
*/
(function () {
  'use strict';
  const FB = window.FB;
  const TODAY = '2026-12-05';

  const users = [
    { id: 1, role: 'parent', username: 'admin', display_name: 'Admin' },
    { id: 2, role: 'parent', username: 'dana', display_name: 'Dana' },
    { id: 3, role: 'kid', username: 'noa', display_name: 'נועה' },
    { id: 4, role: 'kid', username: 'omer', display_name: 'עומר' },
    // The one deactivated account of the family: every screen that shows an inactive kid shows her.
    { id: 5, role: 'kid', username: 'yael', display_name: 'יעל', active: false },
  ];
  // The password policies as the bank ships them (the defaults of the API).
  const policies = {
    parent: { min_length: 12, require_lower: true, require_upper: true, require_digit: true, require_symbol: true, allow_username: false, expiry_days: 0, max_failed_attempts: 5, lock_minutes: 5 },
    kid: { min_length: 8, require_lower: true, require_upper: false, require_digit: true, require_symbol: false, allow_username: false, expiry_days: 0, max_failed_attempts: 5, lock_minutes: 5 },
  };

  // The 70-character name shows how a long name wraps in headings, cards, tables and lists.
  const LONG_NAME = "Omer's summer camp fund for the robotics week in Haifa and pocket money";

  const plans = [
    {
      id: 1, kid_id: 3, name: 'חיסכון דמי כיס', status: 'active',
      is_goal: false, goal_name: null, goal_amount_agorot: null,
      base_rate_bp: 300, bonus_rate_bp: 300, bonus_months: 0, bonus_until: null,
      opened_on: '2026-06-01', matures_on: '2027-06-01',
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: false,
      monthly_cap_agorot: 10000, total_cap_agorot: null,
      withdrawal_rule: 'penalty', penalty_months: 1, tax_rate_bp: 0,
    },
    {
      id: 2, kid_id: 4, name: 'דמי כיס של עומר', status: 'active',
      is_goal: false, goal_name: null, goal_amount_agorot: null,
      base_rate_bp: 250, bonus_rate_bp: 250, bonus_months: 0, bonus_until: null,
      opened_on: '2026-10-01', matures_on: '2027-10-01',
      accepts_pocket_money: true, accepts_external: false, accepts_rollover: false,
      monthly_cap_agorot: null, total_cap_agorot: null,
      withdrawal_rule: 'free', penalty_months: 0, tax_rate_bp: 0,
    },
    {
      id: 3, kid_id: 4, name: 'אופניים של עומר', status: 'active',
      is_goal: true, goal_name: 'אופניים', goal_amount_agorot: 45000,
      base_rate_bp: 200, bonus_rate_bp: 500, bonus_months: 3, bonus_until: '2027-01-15',
      opened_on: '2026-10-15', matures_on: '2027-10-15',
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: true,
      monthly_cap_agorot: 15000, total_cap_agorot: 60000,
      withdrawal_rule: 'locked', penalty_months: 0, tax_rate_bp: 1500,
    },
    {
      id: 4, kid_id: 4, name: LONG_NAME, status: 'matured',
      is_goal: false, goal_name: null, goal_amount_agorot: null,
      base_rate_bp: 400, bonus_rate_bp: 400, bonus_months: 0, bonus_until: null,
      opened_on: '2025-11-30', matures_on: '2026-11-30',
      accepts_pocket_money: true, accepts_external: true, accepts_rollover: false,
      monthly_cap_agorot: null, total_cap_agorot: null,
      withdrawal_rule: 'locked', penalty_months: 0, tax_rate_bp: 0,
    },
  ];

  const summaries = {
    1: {
      balance_agorot: 19000, deposits_total_agorot: 18600, profit_agorot: 400, interest_earned_agorot: 400,
      bonuses_earned_agorot: 0, net_if_ended_today_agorot: 19000,
      monthly_cap_remaining_agorot: 6000, total_cap_remaining_agorot: null,
      goal_reached: null, goal_remaining_agorot: null,
    },
    2: {
      balance_agorot: 2000, deposits_total_agorot: 1990, profit_agorot: 10, interest_earned_agorot: 10,
      bonuses_earned_agorot: 0, net_if_ended_today_agorot: 2000,
      monthly_cap_remaining_agorot: null, total_cap_remaining_agorot: null,
      goal_reached: null, goal_remaining_agorot: null,
    },
    3: {
      balance_agorot: 26150, deposits_total_agorot: 25500, profit_agorot: 650, interest_earned_agorot: 150,
      bonuses_earned_agorot: 500, net_if_ended_today_agorot: 26052,
      monthly_cap_remaining_agorot: 9000, total_cap_remaining_agorot: 34500,
      goal_reached: false, goal_remaining_agorot: 18850,
    },
    4: {
      balance_agorot: 31075, deposits_total_agorot: 30000, profit_agorot: 1075, interest_earned_agorot: 1075,
      bonuses_earned_agorot: 0, net_if_ended_today_agorot: 31075,
      monthly_cap_remaining_agorot: null, total_cap_remaining_agorot: null,
      goal_reached: null, goal_remaining_agorot: null,
    },
  };

  const entry = (id, plan_id, kind, amount_agorot, effective_date, extra) => ({
    id, plan_id, kind, amount_agorot, effective_date,
    source: null, note: '', created_by: null, created_at: `${effective_date}T08:00`, reversed: false, tax_waived: false,
    ...extra,
  });
  // Oldest first here; screens show them newest first with FB.data.entriesOf(planId).
  const entries = [
    entry(11, 1, 'deposit', 5000, '2026-06-01', { source: 'pocket_money', created_by: 1, created_at: '2026-06-01T18:12' }),
    entry(12, 1, 'deposit', 4000, '2026-07-12', { source: 'external', note: 'Birthday money', created_by: 2, created_at: '2026-07-12T10:40' }),
    entry(13, 1, 'deposit', 3000, '2026-09-03', { source: 'pocket_money', created_by: 1, created_at: '2026-09-03T19:05' }),
    entry(14, 1, 'deposit', 2600, '2026-10-05', { source: 'pocket_money', created_by: 1, created_at: '2026-10-05T17:31' }),
    entry(15, 1, 'interest', 310, '2026-10-31'),
    entry(16, 1, 'interest', 90, '2026-11-30'),
    entry(17, 1, 'deposit', 4000, '2026-12-02', { source: 'pocket_money', note: 'דמי כיס של דצמבר', created_by: 2, created_at: '2026-12-02T20:15' }),

    entry(21, 2, 'deposit', 1990, '2026-10-01', { source: 'pocket_money', created_by: 1, created_at: '2026-10-01T16:00' }),
    entry(22, 2, 'interest', 4, '2026-10-31'),
    entry(23, 2, 'interest', 6, '2026-11-30'),

    entry(31, 3, 'deposit', 5000, '2026-10-15', { source: 'pocket_money', note: 'פתיחת התוכנית', created_by: 1, created_at: '2026-10-15T18:20' }),
    entry(32, 3, 'deposit', 8000, '2026-10-20', { source: 'external', note: 'מתנה מסבתא 🎁', created_by: 2, created_at: '2026-10-20T12:02' }),
    entry(33, 3, 'interest', 62, '2026-10-31'),
    entry(34, 3, 'deposit', 6500, '2026-11-08', { source: 'pocket_money', created_by: 1, created_at: '2026-11-08T09:47' }),
    entry(35, 3, 'bonus', 500, '2026-11-15', { note: 'First month of the streak', created_by: 1, created_at: '2026-11-15T21:10' }),
    entry(36, 3, 'interest', 88, '2026-11-30'),
    entry(37, 3, 'deposit', 3000, '2026-12-01', { source: 'pocket_money', created_by: 2, created_at: '2026-12-01T19:30', reversed: true }),
    entry(38, 3, 'reversal', -3000, '2026-12-01', { note: 'הוקלד פעמיים', created_by: 2, created_at: '2026-12-01T19:34' }),
    entry(39, 3, 'deposit', 6000, '2026-12-02', { source: 'pocket_money', created_by: 1, created_at: '2026-12-02T18:03' }),

    entry(41, 4, 'deposit', 30000, '2025-11-30', { source: 'external', note: 'Savings from the summer job', created_by: 1, created_at: '2025-11-30T11:00' }),
    entry(42, 4, 'interest', 1075, '2026-11-30'),
  ];

  const requests = [
    {
      id: 1, kid_id: 4, kid_name: 'עומר', plan_id: 3, plan_name: 'אופניים של עומר', amount_agorot: 3000,
      source: 'pocket_money', note: 'מהדמי כיס של השבוע 🙂', status: 'pending', created_on: '2026-12-03',
      created_at: '2026-12-03T16:20', age_days: 2, approve_by: '2026-12-31', decline_reason: '', deposit_reversed: false,
    },
    {
      id: 2, kid_id: 3, kid_name: 'נועה', plan_id: 1, plan_name: 'חיסכון דמי כיס', amount_agorot: 5000,
      source: 'external', note: 'Birthday money from grandma', status: 'pending', created_on: '2026-12-05',
      created_at: '2026-12-05T08:05', age_days: 0, approve_by: null, decline_reason: '', deposit_reversed: false,
    },
    {
      id: 3, kid_id: 4, kid_name: 'עומר', plan_id: 3, plan_name: 'אופניים של עומר', amount_agorot: 6000,
      source: 'pocket_money', note: '', status: 'deposited', created_on: '2026-12-01',
      created_at: '2026-12-01T15:00', age_days: 4, approve_by: null, decline_reason: '', deposit_reversed: false,
    },
    {
      id: 4, kid_id: 4, kid_name: 'עומר', plan_id: 2, plan_name: 'דמי כיס של עומר', amount_agorot: 12000,
      source: 'external', note: '', status: 'declined', created_on: '2026-11-20',
      created_at: '2026-11-20T17:45', age_days: 15, approve_by: null, decline_reason: 'התוכנית הזו מקבלת רק דמי כיס', deposit_reversed: false,
    },
    {
      id: 5, kid_id: 4, kid_name: 'עומר', plan_id: 3, plan_name: 'אופניים של עומר', amount_agorot: 2500,
      source: 'pocket_money', note: '', status: 'cancelled', created_on: '2026-11-11',
      created_at: '2026-11-11T13:10', age_days: 24, approve_by: null, decline_reason: '', deposit_reversed: false,
    },
  ];

  // What the signed-in kid (Omer) sees on Home and Rewards.
  const rewards = {
    features: { streaks: true, challenges: true, achievements: true, earnings: true, recap: true },
    streaks: [
      {
        rule_id: 1, name: 'חוסך מתמיד', months: 3, run: 1, amount_agorot: 7500, month_so_far_agorot: 6000,
        needed_agorot: 1500, bonus_agorot: 1500, repeats: true, completions: 1,
      },
      {
        rule_id: 2, name: 'Half a year in a row', months: 6, run: 2, amount_agorot: 5000, month_so_far_agorot: 6000,
        needed_agorot: 0, bonus_agorot: 5000, repeats: false, completions: 0,
      },
    ],
    challenges: {
      open: [
        {
          id: 1, name: 'Bike lights before winter', description: 'להפקיד 100 ₪ מדמי הכיס עד סוף דצמבר', kind: 'deposit_total',
          target_agorot: 10000, current_agorot: 6000, days_left: 26, ends_on: '2026-12-31', bonus_agorot: 1000,
        },
        {
          id: 2, name: 'לסדר את החדר כל שבוע', description: '', kind: 'parent_decides',
          target_agorot: 0, current_agorot: 0, days_left: 9, ends_on: '2026-12-14', bonus_agorot: 0,
        },
      ],
      finished: [
        { id: 3, name: 'חודש בלי ממתקים', outcome: 'completed', ended_on: '2026-11-30', bonus_agorot: 2000 },
        { id: 4, name: 'Walk the dog for two weeks', outcome: 'not_completed', ended_on: '2026-10-31', bonus_agorot: 0 },
      ],
    },
    achievements: [
      {
        id: 1, name: 'ההפקדה הראשונה', description: 'הפקדה ראשונה בבנק המשפחתי', icon: 'sprout', kind: 'first_deposit',
        earned: true, earned_on: '2026-10-15', bonus_agorot: 0, target: 1, current: 1,
      },
      {
        id: 2, name: 'הכסף עובד', description: 'ריבית של 50 ₪ בסך הכול', icon: 'coins', kind: 'interest_total',
        earned: false, earned_on: null, bonus_agorot: 1000, target: 5000, current: 1235,
      },
      {
        id: 3, name: 'Goal getter', description: 'Reach a goal you set yourself', icon: 'target', kind: 'parent_awarded',
        earned: false, earned_on: null, bonus_agorot: 2500, target: 0, current: 0,
      },
    ],
  };

  const earnings = {
    interest_this_month: 112,
    plans: [
      { plan_id: 2, interest_this_month: 1, interest_total: 10, interest_on_interest_total: 0, bonuses_total: 0 },
      { plan_id: 3, interest_this_month: 31, interest_total: 150, interest_on_interest_total: 2, bonuses_total: 500 },
      { plan_id: 4, interest_this_month: 80, interest_total: 1075, interest_on_interest_total: 19, bonuses_total: 0 },
    ],
  };

  const forecast = {
    3: {
      already_reached: false, reachable_before_end: true, reach_date: '2027-02-10', average_monthly_deposit: 9750,
      goal_amount: 45000, extra: 2000, days_sooner: 12, window_months: 2, matures_on: '2027-10-15', monthly_needed: null,
    },
  };

  const reminder = { show: true, state: 'ask', urgency: 'early', amount_agorot: 1000, days_left: 26, plan_id: 2, source: 'pocket_money' };

  const overview = {
    kids: [
      {
        kid_id: 3, display_name: 'נועה', total_saved: 19000, pocket_money_deposited: 4000, min_saving: 4000,
        shortfall: false, hasnt_asked: false, matured: [],
        awards_waiting: [{ award_id: 2, title: 'Read three books', bonus_agorot: 1000, reason: 'other' }],
      },
      {
        kid_id: 4, display_name: 'עומר', total_saved: 59225, pocket_money_deposited: 6000, min_saving: 10000,
        shortfall: true, hasnt_asked: false,
        matured: [{ plan_id: 4, name: LONG_NAME, balance: 31075, matures_on: '2026-11-30' }],
        awards_waiting: [{ award_id: 1, title: 'חוסך מתמיד', bonus_agorot: 1500, reason: 'monthly_limit' }],
      },
    ],
  };

  const byId = (list, id) => list.find((item) => item.id === Number(id));
  const addMonths = (iso, count) => {
    const [year, month, day] = iso.split('-').map(Number);
    const target = new Date(Date.UTC(year, month - 1 + count, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
    return target.toISOString().slice(0, 10);
  };

  FB.data = {
    today: TODAY,
    earliestDepositDate: '2026-11-01',
    me: { kid: users[3], parent: users[0] },
    users,
    policies,
    plans,
    requests,
    rewards,
    earnings,
    forecast,
    reminder,
    overview,
    addMonths,
    user: (id) => byId(users, id),
    /** The active kids; allKids() adds the deactivated one. */
    kids: () => users.filter((user) => user.role === 'kid' && user.active !== false),
    allKids: () => users.filter((user) => user.role === 'kid'),
    plan: (id) => byId(plans, id),
    plansOf: (kidId) => plans.filter((plan) => plan.kid_id === Number(kidId)),
    summary: (planId) => (summaries[planId] ? { ...summaries[planId], today: TODAY, earliest_deposit_date: '2026-11-01' } : undefined),
    /** Newest first, as every entries list shows them. */
    entriesOf: (planId) => entries.filter((item) => item.plan_id === Number(planId)).sort((a, b) => b.id - a.id),
    entry: (id) => byId(entries, id),
    request: (id) => byId(requests, id),
    pendingRequests: (planId) =>
      requests.filter((request) => request.status === 'pending' && (planId === undefined || request.plan_id === Number(planId))),
    /** What the kid's Home lists: one row per plan of the signed-in kid. */
    home() {
      const mine = plans.filter((plan) => plan.kid_id === FB.data.me.kid.id);
      return {
        total_saved: mine.reduce((sum, plan) => sum + summaries[plan.id].balance_agorot, 0),
        total_interest_earned: mine.reduce((sum, plan) => sum + summaries[plan.id].interest_earned_agorot, 0),
        plans: mine.map((plan) => ({
          plan_id: plan.id,
          name: plan.name,
          status: plan.status,
          balance: summaries[plan.id].balance_agorot,
          goal_amount: plan.goal_amount_agorot === null ? undefined : plan.goal_amount_agorot,
          goal_reached: summaries[plan.id].goal_reached === true,
          goal_remaining: summaries[plan.id].goal_remaining_agorot,
          current_rate_bp: plan.bonus_until && TODAY < plan.bonus_until ? plan.bonus_rate_bp : plan.base_rate_bp,
          matures_on: plan.matures_on,
        })),
      };
    },
    /** The chart's data: the balance after each day with entries, then a monthly projection to the end date. */
    series(planId) {
      const plan = byId(plans, planId);
      const history = [];
      let balance = 0;
      entries
        .filter((item) => item.plan_id === plan.id)
        .forEach((item) => {
          balance += item.amount_agorot;
          const last = history[history.length - 1];
          if (last && last.date === item.effective_date) last.balance = balance;
          else history.push({ date: item.effective_date, balance });
        });
      if (plan.status !== 'active') return { history, projection: [] };
      const projection = [{ date: TODAY, balance }];
      let projected = balance;
      for (let month = 1; addMonths(TODAY, month) < plan.matures_on; month += 1) {
        const date = addMonths(TODAY, month);
        const rate = plan.bonus_until && date <= plan.bonus_until ? plan.bonus_rate_bp : plan.base_rate_bp;
        projected = Math.round(projected * (1 + rate / 10000 / 12));
        projection.push({ date, balance: projected });
      }
      projection.push({ date: plan.matures_on, balance: Math.round(projected * (1 + plan.base_rate_bp / 10000 / 12)) });
      return { history, projection };
    },
    /** Whole months from today to the plan's end. */
    monthsLeft(planId) {
      const plan = byId(plans, planId);
      let months = 0;
      while (addMonths(TODAY, months + 1) <= plan.matures_on) months += 1;
      return Math.max(1, months);
    },
    /** The what-if: a deposit every month for some months, at the plan's rates. */
    simulate(planId, depositAgorot, months) {
      const plan = byId(plans, planId);
      const start = summaries[plan.id].balance_agorot;
      const points = [{ date: TODAY, balance: start }];
      let balance = start;
      let deposits = 0;
      let limited = false;
      for (let month = 1; month <= months; month += 1) {
        const date = addMonths(TODAY, month);
        const rate = plan.bonus_until && date <= plan.bonus_until ? plan.bonus_rate_bp : plan.base_rate_bp;
        balance = Math.round(balance * (1 + rate / 10000 / 12));
        let deposit = depositAgorot;
        if (plan.total_cap_agorot !== null) {
          const room = Math.max(0, plan.total_cap_agorot - summaries[plan.id].deposits_total_agorot - deposits);
          if (deposit > room) {
            deposit = room;
            limited = true;
          }
        }
        balance += deposit;
        deposits += deposit;
        points.push({ date, balance });
      }
      const interest = balance - start - deposits;
      const profit = summaries[plan.id].profit_agorot + interest;
      return {
        points,
        final_balance: balance,
        deposits_added: deposits,
        interest_earned: interest,
        tax_rate_bp: plan.tax_rate_bp,
        final_after_tax: balance - Math.round((profit * plan.tax_rate_bp) / 10000),
        limited_by_cap: limited,
        max_months: FB.data.monthsLeft(plan.id),
      };
    },
  };
})();
