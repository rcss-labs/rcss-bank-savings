/*
  Parent rewards: parent-rewards (all five tabs via ?tab=).
  Waiting bonuses, Streak rules, Challenges, Achievements and Settings. Copy is verbatim from each feature's messages.ts.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const W = FB.widgets;
  const tCommon = FB.cat.common;
  const tErrors = FB.cat.errors;
  const data = () => FB.data;

  // messages.ts
  const tRewards = FB.messages({
    he: {
      title: 'פרסים',
      tabs_label: 'חלק במסך הפרסים',
      tab_awards: 'בונוסים ממתינים',
      tab_awards_count: '{label} ({count})',
      tab_awards_waiting: '{count} ממתינים',
      tab_streaks: 'כללי רצף',
      tab_challenges: 'אתגרים',
      tab_achievements: 'הישגים',
      tab_settings: 'הגדרות',
    },
    en: {
      title: 'Rewards',
      tabs_label: 'Rewards section',
      tab_awards: 'Waiting bonuses',
      tab_awards_count: '{label} ({count})',
      tab_awards_waiting: '{count} waiting',
      tab_streaks: 'Streak rules',
      tab_challenges: 'Challenges',
      tab_achievements: 'Achievements',
      tab_settings: 'Settings',
    },
  });
  // awards/messages.ts
  const tAwards = FB.messages({
    he: {
      waiting_title: 'מחכים להחלטה',
      waiting_intro: 'בונוס ממתין לא משולם מעצמו ולא נבדק שוב. הוא נשאר כאן עד שהורה מאשר או דוחה.',
      waiting_empty: 'אין בונוסים שמחכים. בונוס שעובר את המגבלה החודשית, או שאין לו תוכנית, יופיע כאן.',
      history_title: 'היסטוריה',
      col_kid: 'ילד',
      col_what: 'על מה',
      col_bonus: 'בונוס',
      col_why: 'למה זה מחכה',
      col_actions: 'פעולות',
      col_date: 'תאריך',
      col_status: 'מצב',
      why_monthly_limit: 'מעל המגבלה של החודש, {limit}',
      why_no_plan: 'אין תוכנית לשלם אליה',
      source_streak: 'רצף',
      source_challenge: 'אתגר',
      source_achievement: 'הישג',
      source_manual: 'בונוס ידני',
      action_approve: 'אישור',
      action_decline: 'דחייה',
      status_paid: 'שולם',
      status_waiting: 'ממתין',
      status_declined: 'נדחה',
      status_no_bonus: 'בלי בונוס',
      status_reversed: 'הבונוס בוטל',
      status_due: 'בתשלום',
      inactive: 'לא פעיל',
      filter_kid: 'ילד',
      filter_all: 'כל הילדים',
      approve_title: 'אישור הבונוס',
      approve_goes_into: 'נכנס לתוכנית',
      approve_pays_now: 'האישור משלם את הבונוס עכשיו.',
      approve_pays_over_limit: 'האישור משלם את הבונוס עכשיו, גם מעל המגבלה החודשית של {limit}.',
      approve_plan_label: 'התוכנית שהבונוס ייכנס אליה (חובה)',
      approve_plan_choose: 'בחירת תוכנית',
      approve_plan_helper: 'לבונוס הזה עדיין אין תוכנית. הבחירה קובעת לאיזו תוכנית הוא משולם.',
      approve_plan_required: 'צריך לבחור תוכנית לפני האישור.',
      approve_no_plans: 'אין לילד הזה תוכנית פעילה, אז אין לאן לשלם. הבונוס ימשיך לחכות.',
      approve_confirm: 'אישור ותשלום',
      approve_plan_fallback: 'תוכנית מספר {id}',
      open_plan: 'פתיחת תוכנית',
      decline_title: 'לדחות את הבונוס?',
      decline_text:
        'הסכום {amount} לא ישולם. מה שהושג ({title}) נשאר רשום, ומופיע במסך של {kid} עם הכיתוב "לא שולם".',
      decline_undo: 'אי אפשר לבטל דחייה. אפשר לרשום בונוס ידני במסך התוכנית.',
      decline_confirm: 'דחיית הבונוס',
      decided_elsewhere: 'הורה אחר כבר החליט על הבונוס הזה. הרשימה עודכנה.',
      paid_done: 'הבונוס שולם.',
      declined_done: 'הבונוס נדחה.',
      close: 'סגירה',
    },
    en: {
      waiting_title: 'Waiting for you',
      waiting_intro:
        'A waiting bonus is never paid on its own and is not tried again. It stays here until a parent approves or declines it.',
      waiting_empty:
        'No bonuses are waiting. A bonus that passes the monthly limit, or has no plan to go to, shows up here.',
      history_title: 'History',
      col_kid: 'Kid',
      col_what: 'What for',
      col_bonus: 'Bonus',
      col_why: 'Why it waits',
      col_actions: 'Actions',
      col_date: 'Date',
      col_status: 'Status',
      why_monthly_limit: "Over this month's limit of {limit}",
      why_no_plan: 'No plan to pay it into',
      source_streak: 'Streak',
      source_challenge: 'Challenge',
      source_achievement: 'Achievement',
      source_manual: 'Bonus by hand',
      action_approve: 'Approve',
      action_decline: 'Decline',
      status_paid: 'Paid',
      status_waiting: 'Waiting',
      status_declined: 'Declined',
      status_no_bonus: 'No bonus',
      status_reversed: 'Bonus reversed',
      status_due: 'Being paid',
      inactive: 'Inactive',
      filter_kid: 'Kid',
      filter_all: 'All kids',
      approve_title: 'Approve the bonus',
      approve_goes_into: 'Goes into',
      approve_pays_now: 'Approving pays the bonus now.',
      approve_pays_over_limit: 'Approving pays the bonus now, even over the monthly limit of {limit}.',
      approve_plan_label: 'Plan the bonus goes into (required)',
      approve_plan_choose: 'Choose a plan',
      approve_plan_helper: 'This bonus has no plan yet. The plan you choose is the one it is paid into.',
      approve_plan_required: 'Choose a plan before you approve.',
      approve_no_plans: 'This kid has no active plan, so there is nowhere to pay the bonus. It keeps waiting.',
      approve_confirm: 'Approve and pay',
      approve_plan_fallback: 'Plan #{id}',
      open_plan: 'Open a plan',
      decline_title: 'Decline this bonus?',
      decline_text:
        '{amount} will not be paid to {kid}. {title} stays earned and still shows on {kid}\'s screen, marked "not paid".',
      decline_undo: 'A decline cannot be undone. A bonus can still be recorded by hand on the plan screen.',
      decline_confirm: 'Decline the bonus',
      decided_elsewhere: 'Another parent already decided this bonus. The list was reloaded.',
      paid_done: 'The bonus was paid.',
      declined_done: 'The bonus was declined.',
      close: 'Close',
    },
  });
  // streaks/messages.ts
  const tStreaks = FB.messages({
    he: {
      title: 'כללי רצף',
      intro:
        'חודש נספר כשההפקדות מדמי הכיס באותו חודש מגיעות לסכום של הכלל. הסכום חייב להיות גבוה מהמינימום החודשי של הילד.',
      new_rule: 'כלל רצף חדש',
      empty_title: 'עדיין אין כללי רצף',
      empty_text: 'כלל רצף משלם בונוס על כמה חודשים ברצף של חיסכון מעל המינימום.',
      load_error: 'לא הצלחנו לטעון את כללי הרצף',
      col_name: 'שם',
      col_who: 'למי',
      col_rule: 'הכלל',
      col_bonus: 'בונוס',
      col_status: 'מצב',
      col_actions: 'פעולות',
      who_all: 'כל הילדים',
      rule_sentence: '{amount} בחודש במשך {months}',
      bonus_none: 'בלי כסף',
      repeats_yes: 'חוזר',
      repeats_no: 'פעם אחת',
      status_active: 'פעיל',
      status_off: 'כבוי',
      below_minimum: {
        one: 'הסכום כבר לא גבוה מהמינימום של {kids}. חודשים לא ייספרו עבור {kids}',
        other: 'הסכום כבר לא גבוה מהמינימום של {kids}. חודשים לא ייספרו עבור {kids}',
      },
      action_edit: 'עריכה',
      action_delete: 'מחיקה',
      off_title: 'הרצפים כבויים',
      off_text: 'הכללים נשמרים ואפשר לערוך אותם, אבל שום חודש לא נספר ושום בונוס לא משולם.',
      off_link: 'מעבר להגדרות',
      dialog_new_title: 'כלל רצף חדש',
      dialog_edit_title: 'עריכת כלל רצף',
      field_name: 'שם',
      name_error: 'צריך שם של עד 100 תווים.',
      who_legend: 'למי',
      who_all_option: 'כל הילדים',
      who_chosen_option: 'ילדים נבחרים',
      kids_legend: 'הילדים',
      kid_inactive: '{name} (לא פעיל)',
      kids_error: 'צריך לבחור ילד אחד לפחות.',
      kids_hint: 'ילד לא פעיל לא מוצע.',
      field_amount: 'סכום חודשי מזכה',
      amount_hint_zero: 'כל סכום מעל אפס.',
      amount_hint: {
        one: 'חייב להיות גבוה מ-{min}, המינימום החודשי של {kids}.',
        other: 'חייב להיות גבוה מ-{min}, המינימום החודשי של {kids}.',
      },
      amount_required: 'צריך סכום מעל אפס.',
      amount_low: {
        one: 'הסכום צריך להיות גבוה מ-{min}, המינימום החודשי של {kids}.',
        other: 'הסכום צריך להיות גבוה מ-{min}, המינימום החודשי של {kids}.',
      },
      field_months: 'חודשים ברצף',
      months_hint: 'מ-1 עד 36',
      months_error: 'צריך מספר שלם בין 1 ל-36.',
      restart_warning: 'השינוי מאפס את ההתקדמות של כולם בכלל הזה.',
      field_bonus: 'בונוס',
      bonus_hint: '0 מותר: בלי כסף, רק הרצף.',
      bonus_error: 'צריך סכום, או 0 כשאין בונוס.',
      field_repeats: 'חוזר',
      repeats_hint: 'אחרי התשלום הספירה מתחילה שוב מאפס.',
      field_active: 'הכלל פעיל',
      delete_title: 'למחוק את הכלל {name}?',
      delete_text:
        'ההתקדמות בכלל הזה נפסקת. רצפים שכבר הושלמו והבונוסים שלהם נשמרים, והילדים ממשיכים לראות אותם.',
      delete_confirm: 'מחיקת הכלל',
      saved: 'הכלל נשמר.',
      deleted: 'הכלל נמחק.',
      close: 'סגירה',
    },
    en: {
      title: 'Streak rules',
      intro:
        "A month counts when that month's pocket-money deposits reach the rule's amount. The amount must be higher than the kid's monthly minimum.",
      new_rule: 'New streak rule',
      empty_title: 'No streak rules yet',
      empty_text: 'A streak rule pays a bonus for several months in a row of saving above the minimum.',
      load_error: 'Could not load the streak rules',
      col_name: 'Name',
      col_who: 'Who',
      col_rule: 'Rule',
      col_bonus: 'Bonus',
      col_status: 'Status',
      col_actions: 'Actions',
      who_all: 'All kids',
      rule_sentence: '{amount} a month for {months}',
      bonus_none: 'No money',
      repeats_yes: 'Repeats',
      repeats_no: 'Once',
      status_active: 'Active',
      status_off: 'Off',
      below_minimum: {
        one: "No longer above {kids}'s minimum. Months will not count for them",
        other: 'No longer above the minimum of {kids}. Months will not count for them',
      },
      action_edit: 'Edit',
      action_delete: 'Delete',
      off_title: 'Streaks are switched off',
      off_text: 'The rules are kept and can be edited, but no month is counted and no bonus is paid.',
      off_link: 'Go to Settings',
      dialog_new_title: 'New streak rule',
      dialog_edit_title: 'Edit streak rule',
      field_name: 'Name',
      name_error: 'Enter a name of up to 100 characters.',
      who_legend: 'Who',
      who_all_option: 'All kids',
      who_chosen_option: 'Chosen kids',
      kids_legend: 'Kids',
      kid_inactive: '{name} (inactive)',
      kids_error: 'Choose at least one kid.',
      kids_hint: 'An inactive kid is not offered.',
      field_amount: 'Qualifying monthly amount',
      amount_hint_zero: 'Any amount above zero.',
      amount_hint: {
        one: "Must be more than {min}, {kids}'s monthly minimum.",
        other: 'Must be more than {min}, the monthly minimum of {kids}.',
      },
      amount_required: 'Enter an amount above zero.',
      amount_low: {
        one: "The amount must be more than {min}, {kids}'s monthly minimum.",
        other: 'The amount must be more than {min}, the monthly minimum of {kids}.',
      },
      field_months: 'Months in a row',
      months_hint: 'From 1 to 36',
      months_error: 'Enter a whole number from 1 to 36.',
      restart_warning: "This restarts everyone's progress on this rule.",
      field_bonus: 'Bonus',
      bonus_hint: '0 is allowed: no money, just the streak.',
      bonus_error: 'Enter an amount, or 0 for no bonus.',
      field_repeats: 'Repeats',
      repeats_hint: 'After it pays, the count starts again from zero.',
      field_active: 'Rule is active',
      delete_title: 'Delete the rule {name}?',
      delete_text:
        'Progress on this rule stops. Streaks already completed and their bonuses are kept, and the kids still see them.',
      delete_confirm: 'Delete the rule',
      saved: 'The rule was saved.',
      deleted: 'The rule was deleted.',
      close: 'Close',
    },
  });
  // challenges/messages.ts
  const tChallenges = FB.messages({
    he: {
      title: 'אתגרים',
      new_challenge: 'אתגר חדש',
      empty_title: 'עדיין אין אתגרים',
      empty_text: 'אתגר קובע יעד לתקופה, למשל לחסוך סכום מסוים או לא לגעת בחיסכון.',
      load_error: 'לא הצלחנו לטעון את האתגרים',
      col_name: 'שם',
      col_who: 'למי',
      col_dates: 'תאריכים ומצב',
      col_condition: 'התנאי',
      col_bonus: 'בונוס',
      col_actions: 'פעולות',
      who_all: 'כל הילדים',
      dates_range: 'מ-{start} עד {end}',
      status_running: {
        one: 'רץ, נשאר יום אחד',
        two: 'רץ, נשארו יומיים',
        other: 'רץ, נשארו {count} ימים',
      },
      status_last_day: 'רץ, היום היום האחרון',
      status_ended: 'הסתיים',
      status_off: 'כבוי',
      status_upcoming: 'עוד לא התחיל',
      bonus_none: 'בלי כסף, רק האתגר',
      bonus_into: 'לתוכנית {plan}',
      cond_deposit_any: 'להפקיד לפחות {amount}',
      cond_deposit_any_plan: 'להפקיד לפחות {amount} לתוכנית {plan}',
      cond_deposit_pocket: 'להפקיד לפחות {amount} מדמי כיס',
      cond_deposit_pocket_plan: 'להפקיד לפחות {amount} מדמי כיס לתוכנית {plan}',
      cond_deposit_external: 'להפקיד לפחות {amount} מכסף אחר',
      cond_deposit_external_plan: 'להפקיד לפחות {amount} מכסף אחר לתוכנית {plan}',
      cond_no_withdrawals: 'בלי משיכה מוקדמת בתקופה',
      cond_no_withdrawals_plan: 'בלי משיכה מוקדמת מהתוכנית {plan} בתקופה',
      cond_goal_reached: 'להגיע ליעד של {plan} עד תאריך הסיום',
      cond_balance: 'להחזיק יתרה של לפחות {amount} בתאריך הסיום',
      cond_balance_plan: 'להחזיק יתרה של לפחות {amount} בתוכנית {plan} בתאריך הסיום',
      cond_parent_decides: 'הורה מחליט',
      cond_requests_every_month: 'לבקש הפקדה עד יום {day} בכל חודש',
      action_edit: 'עריכה',
      action_delete: 'מחיקה',
      action_mark_done: 'סימון כבוצע',
      mark_off_bank: 'לא זמין: האתגרים כבויים',
      mark_off_challenge: 'לא זמין: האתגר כבוי',
      mark_not_started: 'לא זמין: האתגר מתחיל ב-{date}',
      off_title: 'האתגרים כבויים',
      off_text: 'האתגרים נשמרים ואפשר לערוך אותם, אבל אף אתגר לא נבדק, לא מסומן ולא משלם.',
      off_link: 'מעבר להגדרות',
      dialog_new_title: 'אתגר חדש',
      dialog_edit_title: 'עריכת אתגר',
      field_name: 'שם',
      name_error: 'צריך שם של עד 100 תווים.',
      field_description: 'תיאור',
      who_legend: 'למי',
      who_all_option: 'כל הילדים',
      who_chosen_option: 'ילדים נבחרים',
      who_plan_hint: 'בחירת תוכנית למטה מגבילה את האתגר לילד של התוכנית.',
      kids_legend: 'הילדים',
      kid_inactive: '{name} (לא פעיל)',
      kids_error: 'צריך לבחור ילד אחד לפחות.',
      field_starts: 'תאריך התחלה',
      field_ends: 'תאריך סיום',
      ends_hint: 'לא לפני ההתחלה ולא בעבר',
      date_required: 'צריך לבחור תאריך.',
      ends_before_start: 'תאריך הסיום לא יכול להיות לפני ההתחלה.',
      ends_in_past: 'תאריך הסיום לא יכול להיות בעבר.',
      kind_legend: 'סוג התנאי',
      kind_deposit_total: 'הפקדת סכום',
      kind_deposit_total_text: 'מושלם ברגע שההפקדות בתקופה מגיעות לסכום.',
      kind_no_withdrawals: 'בלי משיכה מוקדמת',
      kind_no_withdrawals_text: 'נבדק בתאריך הסיום.',
      kind_goal_reached: 'הגעה ליעד של תוכנית',
      kind_goal_reached_text: 'מושלם ברגע שהתוכנית מגיעה ליעד שלה.',
      kind_balance_at_least: 'החזקת יתרה',
      kind_balance_at_least_text: 'נבדק בתאריך הסיום.',
      kind_parent_decides: 'הורה מחליט',
      kind_parent_decides_text: 'למה שהאפליקציה לא יכולה למדוד. הורה מסמן שבוצע.',
      kind_requests_every_month: 'בקשת הפקדה בזמן בכל חודש',
      kind_requests_every_month_text:
        'בכל חודש קלנדרי מלא בתקופה: בקשה שהוגשה עד התאריך שנבחר בחודש (למטה) והופקדה באותו חודש.',
      field_day: 'עד יום בחודש (כולל)',
      day_error: 'צריך יום בין 1 ל־28.',
      months_count: 'החודשים שנספרים: {months}',
      no_full_month: 'צריך לבחור תאריכים שכוללים לפחות חודש קלנדרי מלא',
      field_amount: 'סכום',
      amount_error: 'צריך סכום מעל אפס.',
      field_source: 'מקור ההפקדה',
      source_any: 'כל מקור',
      source_pocket: 'דמי כיס',
      source_external: 'כסף אחר',
      plan_none: 'בלי תוכנית',
      plan_choose: 'בחירת תוכנית',
      plan_with_kid: 'התוכנית {plan} של {kid}',
      plan_closed: '{plan} (סגורה)',
      plan_label_deposit_total: 'לתוכנית',
      plan_label_no_withdrawals: 'מהתוכנית',
      plan_label_balance_at_least: 'היתרה בתוכנית',
      plan_label_goal_reached: 'תוכנית עם יעד',
      plan_goal_required: 'צריך לבחור תוכנית עם יעד.',
      plan_goal_hint: 'רק תוכניות עם יעד מוצעות.',
      field_bonus: 'בונוס',
      bonus_hint: '0 מותר: בלי כסף, רק האתגר.',
      bonus_error: 'צריך סכום, או 0 כשאין בונוס.',
      field_bonus_plan: 'התוכנית שהבונוס נכנס אליה',
      bonus_plan_hint: 'לא חובה. בלי בחירה הבונוס נכנס לתוכנית שקיבלה הכי הרבה דמי כיס בתקופה.',
      field_active: 'האתגר פעיל',
      locked_terms: 'תנאי האתגר ננעלים אחרי שילד השלים אותו. אפשר עדיין לשנות את השם, התיאור והבונוס.',
      delete_title: 'למחוק את האתגר {name}?',
      delete_text: 'ילדים שכבר השלימו אותו ימשיכו לראות אותו ואת הבונוס שלו.',
      delete_confirm: 'מחיקת האתגר',
      mark_title: 'מי השלים את {name}?',
      mark_intro_bonus: 'הבונוס של {amount} כפוף לכללים הרגילים: מעל המגבלה החודשית הוא ממתין לאישור.',
      mark_intro_none: 'אין בונוס: הסימון רק רושם שהאתגר הושלם.',
      mark_ended: 'האתגר הסתיים. עדיין אפשר לסמן אותו כבוצע.',
      mark_for: 'סימון כבוצע עבור {name}',
      mark_button: 'סימון כבוצע',
      mark_done_on: 'בוצע ב-{date}',
      mark_inactive: 'לא פעיל, אי אפשר לסמן',
      mark_kid_off: 'האתגרים כבויים עבור הילד הזה',
      mark_success: 'האתגר סומן כבוצע עבור {name}.',
      mark_already: 'האתגר כבר סומן כבוצע עבור {name}.',
      mark_conflict:
        'אי אפשר לסמן את האתגר כבוצע עבור {name} כרגע: ייתכן שהוא כבוי, שעוד לא התחיל, או שהילד לא פעיל.',
      mark_load_error: 'לא הצלחנו לטעון מי כבר קיבל את האתגר',
      saved: 'האתגר נשמר.',
      deleted: 'האתגר נמחק.',
      close: 'סגירה',
    },
    en: {
      title: 'Challenges',
      new_challenge: 'New challenge',
      empty_title: 'No challenges yet',
      empty_text: 'A challenge sets a goal for a period, such as saving an amount or not touching the savings.',
      load_error: 'Could not load the challenges',
      col_name: 'Name',
      col_who: 'Who',
      col_dates: 'Dates and status',
      col_condition: 'Condition',
      col_bonus: 'Bonus',
      col_actions: 'Actions',
      who_all: 'All kids',
      dates_range: '{start} – {end}',
      status_running: { one: 'Running, 1 day left', other: 'Running, {count} days left' },
      status_last_day: 'Running, last day',
      status_ended: 'Ended',
      status_off: 'Off',
      status_upcoming: 'Not started yet',
      bonus_none: 'No money, just the challenge',
      bonus_into: 'into {plan}',
      cond_deposit_any: 'Deposit at least {amount}',
      cond_deposit_any_plan: 'Deposit at least {amount} into {plan}',
      cond_deposit_pocket: 'Deposit at least {amount} of pocket money',
      cond_deposit_pocket_plan: 'Deposit at least {amount} of pocket money into {plan}',
      cond_deposit_external: 'Deposit at least {amount} of other money',
      cond_deposit_external_plan: 'Deposit at least {amount} of other money into {plan}',
      cond_no_withdrawals: 'No early withdrawal during the period',
      cond_no_withdrawals_plan: 'No early withdrawal from {plan} during the period',
      cond_goal_reached: 'Reach the goal of {plan} by the end date',
      cond_balance: 'Hold a balance of at least {amount} on the end date',
      cond_balance_plan: 'Hold a balance of at least {amount} in {plan} on the end date',
      cond_parent_decides: 'A parent decides',
      cond_requests_every_month: 'Ask for a deposit by day {day} of each month',
      action_edit: 'Edit',
      action_delete: 'Delete',
      action_mark_done: 'Mark done',
      mark_off_bank: 'Unavailable: challenges are switched off',
      mark_off_challenge: 'Unavailable: the challenge is off',
      mark_not_started: 'Unavailable: the challenge starts on {date}',
      off_title: 'Challenges are switched off',
      off_text: 'Challenges are kept and can be edited, but none is checked, marked or paid.',
      off_link: 'Go to Settings',
      dialog_new_title: 'New challenge',
      dialog_edit_title: 'Edit challenge',
      field_name: 'Name',
      name_error: 'Enter a name of up to 100 characters.',
      field_description: 'Description',
      who_legend: 'Who',
      who_all_option: 'All kids',
      who_chosen_option: 'Chosen kids',
      who_plan_hint: "Choosing a plan below limits the challenge to that plan's kid.",
      kids_legend: 'Kids',
      kid_inactive: '{name} (inactive)',
      kids_error: 'Choose at least one kid.',
      field_starts: 'Starts on',
      field_ends: 'Ends on',
      ends_hint: 'Not before the start and not in the past',
      date_required: 'Choose a date.',
      ends_before_start: 'The end cannot be before the start.',
      ends_in_past: 'The end cannot be in the past.',
      kind_legend: 'Kind of condition',
      kind_deposit_total: 'Deposit an amount',
      kind_deposit_total_text: 'Completed as soon as deposits in the period reach the amount.',
      kind_no_withdrawals: 'No early withdrawal',
      kind_no_withdrawals_text: 'Checked on the end date.',
      kind_goal_reached: "Reach a plan's goal",
      kind_goal_reached_text: 'Completed as soon as the plan reaches its goal.',
      kind_balance_at_least: 'Hold a balance',
      kind_balance_at_least_text: 'Checked on the end date.',
      kind_parent_decides: 'A parent decides',
      kind_parent_decides_text: 'For anything the app cannot measure. A parent marks it done.',
      kind_requests_every_month: 'Ask on time every month',
      kind_requests_every_month_text:
        'In every full calendar month of the period, a request made by the day below and deposited in that month.',
      field_day: 'On or before day',
      day_error: 'Enter a day from 1 to 28.',
      months_count: 'Counts: {months}',
      no_full_month: 'Pick dates that include at least one full calendar month',
      field_amount: 'Amount',
      amount_error: 'Enter an amount above zero.',
      field_source: 'Deposit source',
      source_any: 'Any source',
      source_pocket: 'Pocket money',
      source_external: 'Other money',
      plan_none: 'No plan',
      plan_choose: 'Choose a plan',
      plan_with_kid: '{plan} ({kid})',
      plan_closed: '{plan} (closed)',
      plan_label_deposit_total: 'Into the plan',
      plan_label_no_withdrawals: 'From the plan',
      plan_label_balance_at_least: 'Balance in the plan',
      plan_label_goal_reached: 'Plan with a goal',
      plan_goal_required: 'Choose a plan that has a goal.',
      plan_goal_hint: 'Only plans with a goal are offered.',
      field_bonus: 'Bonus',
      bonus_hint: '0 is allowed: no money, just the challenge.',
      bonus_error: 'Enter an amount, or 0 for no bonus.',
      field_bonus_plan: 'Plan the bonus goes into',
      bonus_plan_hint:
        'Optional. With none chosen, the bonus goes into the plan that received the most pocket money in the period.',
      field_active: 'Challenge is active',
      locked_terms:
        'Its terms are fixed once a kid has completed it. You can still change the name, description and bonus.',
      delete_title: 'Delete the challenge {name}?',
      delete_text: 'Kids who already completed it still see it and its bonus.',
      delete_confirm: 'Delete the challenge',
      mark_title: 'Who completed {name}?',
      mark_intro_bonus:
        'The {amount} bonus follows the usual rules: over the monthly limit it waits for approval.',
      mark_intro_none: 'There is no bonus: marking it done only records the challenge.',
      mark_ended: 'This challenge has ended. It can still be marked done.',
      mark_for: 'Mark done for {name}',
      mark_button: 'Mark done',
      mark_done_on: 'Done {date}',
      mark_inactive: 'Inactive, cannot be marked',
      mark_kid_off: 'Challenges are switched off for this kid',
      mark_success: 'The challenge was marked done for {name}.',
      mark_already: 'This challenge is already marked done for {name}.',
      mark_conflict:
        'This challenge cannot be marked done for {name} right now: it may be off, not started yet, or the kid is inactive.',
      mark_load_error: 'Could not load who already received the challenge',
      saved: 'The challenge was saved.',
      deleted: 'The challenge was deleted.',
      close: 'Close',
    },
  });
  // achievements/messages.ts
  const tAch = FB.messages({
    he: {
      title: 'הישגים',
      section_intro: 'כל הישג מושג פעם אחת לכל ילד ולא נלקח בחזרה.',
      new_achievement: 'הישג חדש',
      table_caption: 'הישגים',
      empty: 'אין הישגים עדיין. הישג שמוסיפים כאן מופיע לילדים לפי התנאי שלו.',
      col_achievement: 'הישג',
      col_condition: 'התנאי',
      col_bonus: 'בונוס',
      col_kids_see: 'הילדים רואים',
      col_status: 'מצב',
      col_actions: 'פעולות',
      bonus_none: 'בלי',
      kids_visible: 'גלוי',
      kids_hidden: 'מוסתר עד שמושג',
      status_active: 'פעיל',
      status_off: 'כבוי',
      action_award: 'הענקה',
      action_edit: 'עריכה',
      action_delete: 'מחיקה',
      unavailable_bank: 'ההישגים כבויים לכל הבנק, אי אפשר להעניק.',
      unavailable_inactive: 'ההישג כבוי, אי אפשר להעניק.',
      feature_off_title: 'ההישגים כבויים',
      feature_off_text:
        'ההישגים נשמרים ואפשר לערוך אותם, אבל שום הישג לא נבדק ולא מוענק. מה שכבר הושג נשאר אצל הילדים.',
      go_to_settings: 'להגדרות',
      saved_created: 'ההישג נוסף.',
      saved_updated: 'ההישג נשמר.',
      saved_deleted: 'ההישג נמחק.',
  
      dialog_create: 'הישג חדש',
      dialog_edit: 'עריכת הישג',
      close: 'סגירה',
      name_label: 'שם',
      name_error: 'צריך שם של עד 100 תווים.',
      description_label: 'תיאור',
      icon_legend: 'סמל',
      kind_legend: 'סוג התנאי',
      kind_interest_total: 'ריבית בסך הכול',
      kind_interest_total_note: 'כל הריבית שהילד צבר מגיעה לסכום.',
      kind_balance_multiple: 'הכפלת הכסף',
      kind_balance_multiple_note: 'יתרה של תוכנית מגיעה לכפולה ממה שהופקד בה.',
      kind_plans_held_to_end: 'תוכניות עד הסוף',
      kind_plans_held_to_end_note: 'מספר תוכניות שהסתיימו בלי משיכה מוקדמת.',
      kind_goals_reached: 'יעדים שהושגו',
      kind_goals_reached_note: 'מספר יעדים שהושגו.',
      kind_streak_completed: 'רצף שהושלם',
      kind_streak_completed_note: 'כלל רצף אחד שהושלם מספר פעמים.',
      kind_challenges_completed: 'אתגרים שהושלמו',
      kind_challenges_completed_note: 'מספר אתגרים שהושלמו.',
      kind_parent_awarded: 'הורה מעניק',
      kind_parent_awarded_note: 'לא נמדד דבר. הורה מעניק את ההישג לילד.',
      kind_requests_deposited: 'מספר בקשות הפקדה שאושרו',
      kind_requests_deposited_note: 'כמה מבקשות ההפקדה של הילד אושרו.',
      kind_requests_on_time: 'בקשה בזמן בכמה חודשים שונים',
      kind_requests_on_time_note: 'הילד ביקש עד יום מסוים בחודש, בכמה חודשים שונים.',
      kind_no_field: 'לסוג הזה אין שדה נוסף. לסוגים האחרים מופיע כאן השדה האחד שלהם.',
      amount_label: 'סכום הריבית (₪)',
      amount_error: 'הסכום צריך להיות גדול מ־0.',
      multiple_label: 'הכפולה',
      multiple_hint: 'למשל 2.0: פי שניים ממה שהופקד.',
      multiple_error: 'כפולה בין 1.01 ל־100.',
      plans_count_label: 'מספר התוכניות',
      requests_count_label: 'מספר הבקשות שאושרו',
      on_time_count_label: 'מספר החודשים השונים',
      day_label: 'עד יום בחודש',
      day_hint: 'בקשה נספרת אם הוגשה עד התאריך שנבחר בחודש והופקדה בהמשך, גם אם האישור הגיע אחריו.',
      day_error: 'יום בחודש, מספר שלם בין 1 ל־28.',
      goals_count_label: 'מספר היעדים',
      challenges_count_label: 'מספר האתגרים',
      streak_count_label: 'כמה פעמים הכלל הושלם',
      count_error: 'מספר שלם בין 1 ל־1000.',
      streak_rule_label: 'כלל הרצף',
      streak_rule_choose: 'בחירת כלל',
      streak_rule_error: 'צריך לבחור כלל רצף.',
      no_streak_rules: 'אין עדיין כללי רצף. צריך להוסיף כלל רצף לפני שאפשר להשתמש בו כאן.',
      bonus_label: 'בונוס (₪)',
      bonus_hint: '0 מותר: בלי כסף.',
      bonus_error: 'צריך סכום של 0 או יותר.',
      hidden_label: 'מוסתר עד שמושג',
      hidden_hint: 'הילדים לא רואים את ההישג הזה עד שהם משיגים אותו.',
      active_label: 'ההישג פעיל',
      preview_title: 'כך הילדים יראו אותו',
      conflict_locked:
        'התנאי של ההישג קבוע אחרי שילד השיג אותו. עדיין אפשר לשנות את השם, התיאור, הסמל והבונוס.',
  
      cond_interest_total: 'ריבית של {amount} בסך הכול',
      cond_balance_multiple: 'יתרה של תוכנית מגיעה לפי {multiple} ממה שהופקד',
      cond_plans_held_to_end: {
        one: 'תוכנית אחת עד הסוף בלי משיכה מוקדמת',
        other: '{count} תוכניות עד הסוף בלי משיכה מוקדמת',
      },
      cond_goals_reached: { one: 'יעד אחד שהושג', other: '{count} יעדים שהושגו' },
      cond_streak_completed: {
        one: 'כלל הרצף {rule} הושלם פעם אחת',
        other: 'כלל הרצף {rule} הושלם {count} פעמים',
      },
      cond_streak_missing: {
        one: 'כלל רצף הושלם פעם אחת',
        other: 'כלל רצף הושלם {count} פעמים',
      },
      cond_challenges_completed: { one: 'אתגר אחד שהושלם', other: '{count} אתגרים שהושלמו' },
      cond_requests_deposited: { one: 'בקשת הפקדה אחת אושרה', other: '{count} בקשות הפקדה אושרו' },
      cond_requests_on_time: {
        one: 'הוגשה בקשה עד יום {day} בחודש, בחודש אחד',
        other: 'הוגשה בקשה עד יום {day} בחודש, ב־{count} חודשים שונים',
      },
      cond_parent_awarded: 'הורה מעניק',
  
      icon_sprout: 'נבט',
      icon_coins: 'מטבעות',
      icon_piggy_bank: 'קופה',
      icon_rocket: 'טיל',
      icon_flag: 'דגל',
      icon_target: 'מטרה',
      icon_flame: 'להבה',
      icon_trophy: 'גביע',
      icon_star: 'כוכב',
      icon_medal: 'מדליה',
      icon_gem: 'יהלום',
      icon_mountain: 'הר',
      icon_calendar: 'לוח שנה',
      icon_lock: 'מנעול',
      icon_gift: 'מתנה',
      icon_crown: 'כתר',
  
      award_title: 'למי להעניק את {name}?',
      award_inactive: 'לא פעיל, אי אפשר להעניק.',
      award_earned: 'הושג {date}',
      kid_off: 'ההישגים כבויים לילד הזה.',
      award_conflict: 'הילד או ההישג כובו בינתיים. הרשימה עודכנה.',
      unavailable_bank_short: 'כבוי לכל הבנק',
      unavailable_inactive_short: 'כבוי',
      kids_hidden_short: 'מוסתר',
      streak_rule_deleted: '(כלל שנמחק)',
      award_done: 'ההישג הוענק ל־{kid}.',
      award_already: 'ההישג הזה כבר הושג על ידי {kid}.',
  
      delete_title: 'למחוק את ההישג {name}?',
      delete_text: 'ילדים שכבר השיגו אותו שומרים עליו וממשיכים לראות אותו.',
      delete_confirm: 'מחיקת ההישג',
    },
    en: {
      title: 'Achievements',
      section_intro: 'Each achievement is earned once per kid and is never taken away.',
      new_achievement: 'New achievement',
      table_caption: 'Achievements',
      empty: 'No achievements yet. One you add here shows up to kids under its condition.',
      col_achievement: 'Achievement',
      col_condition: 'Condition',
      col_bonus: 'Bonus',
      col_kids_see: 'Kids see it',
      col_status: 'Status',
      col_actions: 'Actions',
      bonus_none: 'None',
      kids_visible: 'Visible',
      kids_hidden: 'Hidden until earned',
      status_active: 'Active',
      status_off: 'Off',
      action_award: 'Award',
      action_edit: 'Edit',
      action_delete: 'Delete',
      unavailable_bank: 'Achievements are switched off for the bank, so nothing can be awarded.',
      unavailable_inactive: 'This achievement is switched off, so it cannot be awarded.',
      feature_off_title: 'Achievements are switched off',
      feature_off_text:
        'Achievements are kept and can be edited, but none is checked or awarded. What was already earned stays with the kids.',
      go_to_settings: 'Go to Settings',
      saved_created: 'The achievement was added.',
      saved_updated: 'The achievement was saved.',
      saved_deleted: 'The achievement was deleted.',
  
      dialog_create: 'New achievement',
      dialog_edit: 'Edit achievement',
      close: 'Close',
      name_label: 'Name',
      name_error: 'Enter a name of up to 100 characters.',
      description_label: 'Description',
      icon_legend: 'Icon',
      kind_legend: 'Kind of condition',
      kind_interest_total: 'Interest in total',
      kind_interest_total_note: 'All the interest the kid has earned reaches an amount.',
      kind_balance_multiple: 'A multiple of the money',
      kind_balance_multiple_note: "A plan's balance reaches a multiple of what was deposited.",
      kind_plans_held_to_end: 'Plans held to the end',
      kind_plans_held_to_end_note: 'A number of plans that ended with no early withdrawal.',
      kind_goals_reached: 'Goals reached',
      kind_goals_reached_note: 'A number of goals reached.',
      kind_streak_completed: 'A streak completed',
      kind_streak_completed_note: 'One streak rule completed a number of times.',
      kind_challenges_completed: 'Challenges completed',
      kind_challenges_completed_note: 'A number of challenges completed.',
      kind_parent_awarded: 'Awarded by a parent',
      kind_parent_awarded_note: 'Nothing is measured. A parent awards it to a kid.',
      kind_requests_deposited: 'A number of deposit requests approved',
      kind_requests_deposited_note: "How many of the kid's deposit requests were approved.",
      kind_requests_on_time: 'Asked on time in a number of different months',
      kind_requests_on_time_note: 'The kid asked by a set day of the month, in several different months.',
      kind_no_field: 'This kind takes no further field. The other kinds show their one field here.',
      amount_label: 'Amount of interest (₪)',
      amount_error: 'The amount must be more than 0.',
      multiple_label: 'Multiple of the deposit',
      multiple_hint: 'For example 2.0: twice what was deposited.',
      multiple_error: 'A multiple from 1.01 to 100.',
      plans_count_label: 'Number of plans',
      requests_count_label: 'Number of requests approved',
      on_time_count_label: 'Number of different months',
      day_label: 'On or before day',
      day_hint:
        'A request counts when it was made by this day and later deposited, even if you approve it after the day.',
      day_error: 'A day from 1 to 28.',
      goals_count_label: 'Number of goals',
      challenges_count_label: 'Number of challenges',
      streak_count_label: 'How many times the rule is completed',
      count_error: 'A whole number from 1 to 1000.',
      streak_rule_label: 'Streak rule',
      streak_rule_choose: 'Choose a rule',
      streak_rule_error: 'Choose a streak rule.',
      no_streak_rules: 'There are no streak rules yet. Add one before using it here.',
      bonus_label: 'Bonus (₪)',
      bonus_hint: '0 is allowed: no money.',
      bonus_error: 'Enter an amount of 0 or more.',
      hidden_label: 'Hidden until earned',
      hidden_hint: 'Kids do not see this one until they earn it.',
      active_label: 'Achievement is active',
      preview_title: 'How kids will see it',
      conflict_locked:
        'Its condition is fixed once a kid has earned it. You can still change the name, description, icon and bonus.',
  
      cond_interest_total: '{amount} of interest in total',
      cond_balance_multiple: "A plan's balance reaches {multiple} times what was deposited",
      cond_plans_held_to_end: {
        one: '{count} plan held to the end with no early withdrawal',
        other: '{count} plans held to the end with no early withdrawal',
      },
      cond_goals_reached: { one: '{count} goal reached', other: '{count} goals reached' },
      cond_streak_completed: {
        one: 'Streak rule {rule} completed once',
        other: 'Streak rule {rule} completed {count} times',
      },
      cond_streak_missing: {
        one: 'A streak rule completed once',
        other: 'A streak rule completed {count} times',
      },
      cond_challenges_completed: { one: '{count} challenge completed', other: '{count} challenges completed' },
      cond_requests_deposited: {
        one: '{count} deposit request approved',
        other: '{count} deposit requests approved',
      },
      cond_requests_on_time: {
        one: 'Asked by day {day} of the month in {count} month',
        other: 'Asked by day {day} of the month in {count} different months',
      },
      cond_parent_awarded: 'Awarded by a parent',
  
      icon_sprout: 'Sprout',
      icon_coins: 'Coins',
      icon_piggy_bank: 'Piggy bank',
      icon_rocket: 'Rocket',
      icon_flag: 'Flag',
      icon_target: 'Target',
      icon_flame: 'Flame',
      icon_trophy: 'Trophy',
      icon_star: 'Star',
      icon_medal: 'Medal',
      icon_gem: 'Gem',
      icon_mountain: 'Mountain',
      icon_calendar: 'Calendar',
      icon_lock: 'Lock',
      icon_gift: 'Gift',
      icon_crown: 'Crown',
  
      award_title: 'Who gets {name}?',
      award_inactive: 'Inactive, cannot be awarded.',
      award_earned: 'Earned {date}',
      kid_off: 'Achievements are switched off for this kid.',
      award_conflict: 'The kid or the achievement was switched off. The list was reloaded.',
      unavailable_bank_short: 'Off for the bank',
      unavailable_inactive_short: 'Switched off',
      kids_hidden_short: 'Hidden',
      streak_rule_deleted: '(deleted rule)',
      award_done: '{kid} was awarded it.',
      award_already: '{kid} has already earned this one.',
  
      delete_title: 'Delete the achievement {name}?',
      delete_text: 'Kids who already earned it keep it and still see it.',
      delete_confirm: 'Delete the achievement',
    },
  });
  // settings/messages.ts
  const tSettings = FB.messages({
    he: {
      bank_heading: 'כל הבנק',
      bank_note: 'תכונה פועלת אצל ילד רק כשהיא פועלת גם כאן וגם בכרטיס של הילד.',
      kids_heading: 'לכל ילד',
      streaks_name: 'רצפים',
      streaks_note: 'כבוי: הילד לא רואה רצפים, ושום חודש לא נספר.',
      challenges_name: 'אתגרים',
      challenges_note: 'כבוי: הילד לא רואה אתגרים, ושום אתגר לא נבדק.',
      achievements_name: 'הישגים',
      achievements_note: 'כבוי: הילד לא רואה הישגים, ושום הישג לא מוענק.',
      forecast_name: 'תחזית ליעד',
      forecast_note: 'כבוי: מסך התוכנית לא מראה מתי היעד יושג.',
      simulator_name: 'סימולטור מה אם',
      simulator_note: 'כבוי: מסך התוכנית בלי המחוונים.',
      earnings_name: 'הכסף שלך עבד בשבילך',
      earnings_note: 'כבוי: הילד לא רואה את פירוט הריבית שהרוויח.',
      recap_name: 'סיכום חודשי',
      recap_note: 'כבוי: הסיכום לא נפתח, והרשימה של סיכומים קודמים מוסתרת.',
      requests_name: 'בקשות הפקדה ותזכורות',
      requests_note:
        'כבוי: ילדים לא יכולים לבקש, והתזכורת ופרסי הבקשות מוסתרים. בקשות שכבר ממתינות נשארות אצלך.',
      on: 'פועל',
      off: 'כבוי',
      off_for_bank: 'כבוי לכל הבנק',
      default_limit_label: 'מגבלת בונוס חודשית, ברירת מחדל (₪)',
      default_limit_hint: 'בונוס שעובר את המגבלה מחכה לאישור של הורה.',
      limit_label: 'מגבלת בונוס חודשית (₪)',
      zero_limit: 'מגבלה של 0: כל בונוס ממתין לאישור.',
      window_label: 'תחזית: ממוצע של כמה חודשים',
      window_hint: 'בין 1 ל־12',
      window_error: 'צריך מספר בין 1 ל־12.',
      extra_label: 'תחזית: כמה זה "עוד קצת" (₪)',
      extra_hint: 'מעל 0',
      extra_error: 'הסכום חייב להיות מעל 0.',
      amount_error: 'צריך סכום של 0 ומעלה.',
      start_day_label: 'התזכורת מתחילה ביום',
      start_day_hint: 'מהיום הזה בחודש, הילדים רואים תזכורת לבקש הפקדה.',
      start_day_error: 'צריך מספר שלם בין 1 ל־28.',
      nothing_to_save: 'אין שינויים לשמור',
      unsaved_change: 'יש שינוי שלא נשמר',
      bank_saved: 'ההגדרות של כל הבנק נשמרו.',
      kid_saved: 'ההגדרות של {name} נשמרו.',
      inactive_kid:
        'החשבון לא פעיל, ולכן כל חלקי הפרסים כבויים: שום דבר לא נספר, לא נבדק ולא משולם. מה שכבר הושג ושולם נשמר ומופיע בהיסטוריה.',
      inactive_switches: 'אין כאן מתגים. הפעלה מחדש של החשבון נעשית במסך אנשים.',
      inactive: 'לא פעיל',
      load_error: 'לא הצלחנו לטעון את ההגדרות',
    },
    en: {
      bank_heading: 'Whole bank',
      bank_note: "A feature is on for a kid only when it is on here and on the kid's own card.",
      kids_heading: 'Per kid',
      streaks_name: 'Streaks',
      streaks_note: 'Off: the kid sees no streaks and no month is counted.',
      challenges_name: 'Challenges',
      challenges_note: 'Off: the kid sees no challenges and none is checked.',
      achievements_name: 'Achievements',
      achievements_note: 'Off: the kid sees no achievements and none is awarded.',
      forecast_name: 'Goal forecast',
      forecast_note: 'Off: the plan screen does not show when the goal will be reached.',
      simulator_name: 'What-if simulator',
      simulator_note: 'Off: the plan screen has no sliders.',
      earnings_name: 'Your money worked for you',
      earnings_note: 'Off: the kid does not see the interest breakdown.',
      recap_name: 'Monthly recap',
      recap_note: 'Off: the recap does not open and the list of past recaps is hidden.',
      requests_name: 'Deposit requests and reminders',
      requests_note:
        'Off: kids cannot ask, and the reminder and request rewards are hidden. Requests already waiting stay with you.',
      on: 'On',
      off: 'Off',
      off_for_bank: 'Off for the whole bank',
      default_limit_label: 'Default monthly bonus limit (₪)',
      default_limit_hint: "A bonus that would pass the limit waits for a parent's approval.",
      limit_label: 'Monthly bonus limit (₪)',
      zero_limit: 'A limit of 0: every bonus waits for your approval.',
      window_label: 'Forecast: months averaged',
      window_hint: 'From 1 to 12',
      window_error: 'Enter a number from 1 to 12.',
      extra_label: 'Forecast: the "little more" amount (₪)',
      extra_hint: 'Above 0',
      extra_error: 'The amount must be above 0.',
      amount_error: 'Enter an amount of 0 or more.',
      start_day_label: 'Reminder starts on day',
      start_day_hint: 'From this day of the month, kids see the reminder to ask.',
      start_day_error: 'Enter a number from 1 to 28.',
      nothing_to_save: 'Nothing to save',
      unsaved_change: 'There is an unsaved change',
      bank_saved: 'The whole bank settings were saved.',
      kid_saved: "{name}'s settings were saved.",
      inactive_kid:
        'This account is inactive, so every reward section is off: nothing is counted, checked or paid. What was already earned and paid is kept and shows in History.',
      inactive_switches: 'There are no switches here. The account is reactivated on the People screen.',
      inactive: 'Inactive',
      load_error: 'We could not load the settings',
    },
  });
  
  // ================================================================ sample data (this screen only)
  const kidName = (id) => data().user(id) ? data().user(id).display_name : 'Yuval';
  const R = (FB.data.rewardsAdmin = {
    kids: [
      { id: 3, name: data().user(3).display_name, active: true, min_saving_agorot: 4000 },
      { id: 4, name: data().user(4).display_name, active: true, min_saving_agorot: 10000 },
      { id: 5, name: 'Yuval', active: false, min_saving_agorot: 0 },
    ],
    awards: [
      { id: 1, kid_id: 4, source_kind: 'streak', title: 'חוסך מתמיד', earned_on: '2026-11-30', bonus_agorot: 1500, status: 'waiting', waiting_reason: 'monthly_limit', target_plan_id: 3, suggested_plan_id: null, bonus_reversed: false },
      { id: 2, kid_id: 3, source_kind: 'challenge', title: 'Read three books', earned_on: '2026-11-28', bonus_agorot: 1000, status: 'waiting', waiting_reason: 'monthly_limit', target_plan_id: 1, suggested_plan_id: null, bonus_reversed: false },
      { id: 3, kid_id: 4, source_kind: 'achievement', title: 'Goal getter', earned_on: '2026-12-01', bonus_agorot: 2500, status: 'waiting', waiting_reason: 'no_plan', target_plan_id: null, suggested_plan_id: 2, bonus_reversed: false },
      { id: 4, kid_id: 3, source_kind: 'streak', title: 'Saver', earned_on: '2026-11-18', bonus_agorot: 2000, status: 'paid', bonus_reversed: false },
      { id: 5, kid_id: 4, source_kind: 'challenge', title: 'חודש בלי ממתקים', earned_on: '2026-11-30', bonus_agorot: 2000, status: 'paid', bonus_reversed: false },
      { id: 6, kid_id: 3, source_kind: 'manual', title: 'Birthday bonus', earned_on: '2026-11-10', bonus_agorot: 3000, status: 'declined', bonus_reversed: false },
      { id: 7, kid_id: 4, source_kind: 'achievement', title: 'ההפקדה הראשונה', earned_on: '2026-10-15', bonus_agorot: 0, status: 'no_bonus', bonus_reversed: false },
      { id: 8, kid_id: 3, source_kind: 'achievement', title: 'הכסף עובד', earned_on: '2026-10-02', bonus_agorot: 1000, status: 'paid', bonus_reversed: true },
      { id: 9, kid_id: 5, source_kind: 'streak', title: 'Saver', earned_on: '2026-09-30', bonus_agorot: 1500, status: 'paid', bonus_reversed: false },
      { id: 10, kid_id: 4, source_kind: 'streak', title: 'Half a year in a row', earned_on: '2026-12-03', bonus_agorot: 5000, status: 'due', bonus_reversed: false },
    ],
    streakRules: [
      { id: 1, name: 'חוסך מתמיד', applies_to_all: true, kid_ids: [], amount_agorot: 15000, months: 3, bonus_agorot: 1500, repeats: true, active: true, below_minimum_kid_ids: [] },
      { id: 2, name: 'Half a year in a row', applies_to_all: false, kid_ids: [4], amount_agorot: 9000, months: 6, bonus_agorot: 5000, repeats: false, active: true, below_minimum_kid_ids: [4] },
      { id: 3, name: 'Quarter streak', applies_to_all: false, kid_ids: [3, 5], amount_agorot: 6000, months: 3, bonus_agorot: 0, repeats: false, active: false, below_minimum_kid_ids: [] },
    ],
    challenges: [
      { id: 1, name: 'Bike lights before winter', description: 'להפקיד 100 ₪ מדמי הכיס עד סוף דצמבר', applies_to_all: false, kid_ids: [4], starts_on: '2026-12-01', ends_on: '2026-12-31', kind: 'deposit_total', amount_agorot: 10000, source: 'pocket_money', condition_plan_id: null, day_of_month: null, bonus_agorot: 1000, bonus_plan_id: 3, active: true },
      { id: 2, name: 'לסדר את החדר כל שבוע', description: '', applies_to_all: true, kid_ids: [], starts_on: '2026-11-30', ends_on: '2026-12-14', kind: 'parent_decides', amount_agorot: null, source: null, condition_plan_id: null, day_of_month: null, bonus_agorot: 0, bonus_plan_id: null, active: true },
      { id: 3, name: 'חודש בלי ממתקים', description: '', applies_to_all: false, kid_ids: [3], starts_on: '2026-11-01', ends_on: '2026-11-30', kind: 'no_withdrawals', amount_agorot: null, source: null, condition_plan_id: 1, day_of_month: null, bonus_agorot: 2000, bonus_plan_id: 1, active: true },
      { id: 4, name: 'Ask on time', description: 'Ask for a deposit early in the month', applies_to_all: true, kid_ids: [], starts_on: '2026-12-01', ends_on: '2027-03-31', kind: 'requests_every_month', amount_agorot: null, source: null, condition_plan_id: null, day_of_month: 10, bonus_agorot: 3000, bonus_plan_id: null, active: false },
      { id: 5, name: 'Walk the dog for two weeks', description: '', applies_to_all: true, kid_ids: [], starts_on: '2027-01-05', ends_on: '2027-01-19', kind: 'parent_decides', amount_agorot: null, source: null, condition_plan_id: null, day_of_month: null, bonus_agorot: 500, bonus_plan_id: null, active: true },
    ],
    achievements: [
      { id: 1, name: 'הכסף עובד', description: 'ריבית של 50 ₪ בסך הכול', icon: 'coins', kind: 'interest_total', threshold_agorot: 5000, bonus_agorot: 1000, hidden: false, active: true },
      { id: 2, name: 'Goal getter', description: 'Reach a goal you set yourself', icon: 'target', kind: 'parent_awarded', bonus_agorot: 2500, hidden: false, active: true },
      { id: 3, name: 'חוסך סדרתי', description: '', icon: 'flame', kind: 'streak_completed', streak_rule_id: 1, target_count: 2, bonus_agorot: 0, hidden: true, active: true },
      { id: 4, name: 'Asked on time', description: 'Asked by day 10 in three different months', icon: 'calendar', kind: 'requests_on_time', target_count: 3, day_of_month: 10, bonus_agorot: 500, hidden: false, active: false },
      { id: 5, name: 'פי שניים', description: '', icon: 'rocket', kind: 'balance_multiple', multiple_percent: 200, bonus_agorot: 0, hidden: true, active: true },
    ],
    earnedOn: { 2: { 3: '2026-11-20' } },
    markedOn: { 2: { 3: '2026-12-02' } },
    bank: { streaks: true, challenges: true, achievements: true, forecast: true, simulator: false, earnings: true, recap: true, requests: true, limit: '50.00', window: '3', extra: '10.00', startDay: '15' },
    kidSettings: {
      3: { streaks: true, challenges: true, achievements: true, forecast: true, simulator: true, earnings: true, recap: true, requests: true, limit: '50.00' },
      4: { streaks: true, challenges: true, achievements: true, forecast: true, simulator: true, earnings: false, recap: true, requests: true, limit: '100.00' },
    },
    icons: ['sprout', 'coins', 'piggy-bank', 'rocket', 'flag', 'target', 'flame', 'trophy', 'star', 'medal', 'gem', 'mountain', 'calendar', 'lock', 'gift', 'crown'],
  });
  const FEATURES = ['streaks', 'challenges', 'achievements', 'forecast', 'simulator', 'earnings', 'recap', 'requests'];
  const TABS = ['awards', 'streaks', 'challenges', 'achievements', 'settings'];
  const TAB_LABEL = { awards: 'tab_awards', streaks: 'tab_streaks', challenges: 'tab_challenges', achievements: 'tab_achievements', settings: 'tab_settings' };
  const CHALLENGE_KINDS = ['deposit_total', 'no_withdrawals', 'goal_reached', 'balance_at_least', 'parent_decides', 'requests_every_month'];
  const ACHIEVEMENT_KINDS = ['interest_total', 'balance_multiple', 'plans_held_to_end', 'goals_reached', 'streak_completed', 'challenges_completed', 'parent_awarded', 'requests_deposited', 'requests_on_time'];
  const COUNT_LABEL = { plans_held_to_end: 'plans_count_label', goals_reached: 'goals_count_label', challenges_completed: 'challenges_count_label', requests_deposited: 'requests_count_label' };
  const { attrs } = FB;

  // ================================================================ small helpers
  const moneyValue = (agorot) => (agorot === null || agorot === undefined ? '' : (agorot / 100).toFixed(2));
  const dateText = (iso) => ui.num(f.date(iso));
  const joinNodes = (nodes, separator) => html`${nodes.map((node, index) => html`${index > 0 ? separator || ', ' : ''}${node}`)}`;
  const kidNames = (ids) => joinNodes(ids.map((id) => ui.userText(kidName(id))));
  const planName = (id) => (data().plan(id) ? data().plan(id).name : `#${id}`);
  const planLabel = (id) => ui.userText(planName(id));
  const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
  const parseMoney = (text) => W.parseMoney(text);
  /** A message as plain text, for option labels and attributes. */
  const plain = (safe) => {
    const holder = document.createElement('div');
    holder.innerHTML = safe.s;
    return holder.textContent;
  };

  /** The calendar months that lie wholly inside a period, as first-of-month dates. */
  function fullMonths(startsOn, endsOn) {
    const [sy, sm, sd] = startsOn.split('-').map(Number);
    const [ey, em, ed] = endsOn.split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return [];
    let year = sy;
    let month = sm;
    if (sd > 1) {
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
    const months = [];
    for (;;) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (year * 10000 + month * 100 + lastDay > ey * 10000 + em * 100 + ed) break;
      months.push(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`);
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
    return months;
  }

  const cancelButton = () => ui.button({ variant: 'secondary', label: tCommon('cancel'), closeDialog: true });
  const submitButton = (formId, label) => ui.button({ type: 'submit', form: formId, label: label || tCommon('save') });

  /** Radio choices with a description under each label (the shared radioGroup has no description). */
  function choiceGroup({ legend, name, options, value, action }) {
    return html`<fieldset class="field"><legend>${legend}</legend><div class="choices">${options.map(
      (option) => html`<label class="choice"><input${attrs({ type: 'radio', name, value: option.value, checked: option.value === value, 'data-input': action })}><span class="stack stack--tight"><span>${option.label}</span>${option.description ? html`<span class="hint">${option.description}</span>` : ''}</span></label>`,
    )}</div></fieldset>`;
  }
  const kidChecklist = ({ id, legend, hidden, chosen, labelOf }) =>
    html`<fieldset class="field" data-kids ${hidden ? 'hidden' : ''}><legend>${legend}</legend><div class="choices">${R.kids.filter((kid) => kid.active || chosen.includes(kid.id)).map(
      (kid) => ui.checkbox({ name: `${id}-kid`, checked: chosen.includes(kid.id), label: kid.active ? ui.userText(kid.name) : labelOf(kid) }),
    )}</div></fieldset>`;
  const checkWithHint = (opts, hint) => html`<div class="stack stack--tight">${ui.checkbox(opts)}${hint ? html`<span class="hint">${hint}</span>` : ''}</div>`;
  const noticeHtml = (opts) => FB.toHtml(ui.notice(opts));

  // ================================================================ state, tabs and dialogs open by state
  const STATE_DIALOG = {
    'awards-approve': 'approve-1',
    'awards-approve-plan': 'approve-3',
    'awards-approve-plan-missing': 'approve-3',
    'awards-approve-no-plans': 'approve-3',
    'awards-decline': 'decline-1',
    'streaks-new': 'streak-new',
    'streaks-new-errors': 'streak-new',
    'streaks-new-low': 'streak-new',
    'streaks-edit': 'streak-edit-2',
    'streaks-edit-restart': 'streak-edit-1',
    'streaks-delete': 'streak-delete-1',
    'challenges-new': 'challenge-new',
    'challenges-new-errors': 'challenge-new',
    'challenges-new-requests': 'challenge-new',
    'challenges-no-month': 'challenge-new',
    'challenges-edit-locked': 'challenge-edit-1',
    'challenges-mark': 'challenge-mark-2',
    'challenges-delete': 'challenge-delete-1',
    'achievements-new': 'ach-new',
    'achievements-new-errors': 'ach-new',
    'achievements-edit-locked': 'ach-edit-1',
    'achievements-award': 'ach-award-2',
    'achievements-delete': 'ach-delete-1',
  };
  const isOpen = (ctx, id) => ctx.local.keepOpen === id || STATE_DIALOG[ctx.state] === id;
  const tabOfState = (state) => TABS.find((tab) => state.startsWith(`${tab}-`));
  const currentTab = (ctx) => tabOfState(ctx.state) || (TABS.includes(ctx.query.tab) ? ctx.query.tab : 'awards');
  const cardStore = (ctx) => ctx.local.cards || (ctx.local.cards = {});
  const bankBase = (ctx) => (cardStore(ctx).bank ? cardStore(ctx).bank.base : R.bank);
  const featureOff = (ctx, feature) => ctx.state === `${feature}-off` || !bankBase(ctx)[feature];
  const deletedIds = (ctx, kind) => (ctx.local.deleted && ctx.local.deleted[kind]) || [];

  /** Applies a change and goes back to the tab, which also resets the viewer's state (so a dialog opened by it closes). */
  function commit(ctx, patch, tab) {
    Object.assign(ctx.local, { keepOpen: undefined }, patch);
    ctx.go(paths.parentRewards(tab));
  }
  const flash = (tab, tone, text) => ({ notice: { tab, tone, text } });

  function tabNotice(ctx, tab) {
    const notice = ctx.local.notice;
    if (notice && notice.tab !== tab) delete ctx.local.notice;
    return ctx.local.notice ? ui.notice({ tone: ctx.local.notice.tone, body: ctx.local.notice.text }) : '';
  }

  function offNotice(titleText, bodyText, linkLabel) {
    return ui.notice({ tone: 'warning', title: titleText, body: html`${bodyText} ${ui.link({ to: paths.parentRewards('settings'), label: linkLabel })}` });
  }

  const wideQuery = window.matchMedia('(min-width: 720px)');
  let activeContext = null;
  wideQuery.addEventListener('change', () => {
    if (activeContext && document.querySelector('[data-rewards]')) activeContext.rerender();
  });

  function tabControls(ctx, tab, waitingCount) {
    const label = (name) => (name === 'awards' && waitingCount > 0 ? tRewards('tab_awards_count', { label: tRewards(TAB_LABEL[name]), count: String(waitingCount) }) : tRewards(TAB_LABEL[name]));
    if (wideQuery.matches) {
      return ui.tabs({
        label: tRewards('tabs_label'),
        current: tab,
        items: TABS.map((name) => ({
          id: name,
          to: paths.parentRewards(name),
          label:
            name === 'awards' && waitingCount > 0
              ? html`${tRewards(TAB_LABEL[name])} <span class="tag"><span aria-hidden="true">${ui.num(String(waitingCount))}</span><span class="sr-only">${tRewards('tab_awards_waiting', { count: waitingCount })}</span></span>`
              : tRewards(TAB_LABEL[name]),
        })),
      });
    }
    return ui.field({
      id: 'rewards-tab-select',
      label: tRewards('tabs_label'),
      control: ui.select({ id: 'rewards-tab-select', value: tab, action: 'tabSelect', options: TABS.map((name) => ({ value: name, label: plain(label(name)) })) }),
    });
  }

  // ================================================================ Waiting bonuses
  function awardsNow(ctx) {
    const decided = ctx.local.decided || {};
    return R.awards.map((award) => ({
      ...award,
      status: decided[award.id] || (ctx.state === 'awards-empty' && award.status === 'waiting' ? 'paid' : award.status),
    }));
  }
  const waitingAwards = (ctx) => awardsNow(ctx).filter((award) => award.status === 'waiting');
  const limitOfKid = (kidId) => parseMoney(R.kidSettings[kidId] ? R.kidSettings[kidId].limit : R.bank.limit);

  const whatFor = (award) =>
    html`<span class="stack stack--tight"><strong>${ui.userText(award.title)}</strong><span class="small muted">${tAwards(`source_${award.source_kind}`)}</span></span>`;

  function statusTag(award) {
    if (award.bonus_reversed) return ui.tag({ label: tAwards('status_reversed') });
    if (award.status === 'paid') return ui.tag({ tone: 'positive', icon: 'check', label: tAwards('status_paid') });
    if (award.status === 'waiting') return ui.tag({ tone: 'warning', icon: 'clock', label: tAwards('status_waiting') });
    if (award.status === 'due') return ui.tag({ label: tAwards('status_due') });
    if (award.status === 'declined') return ui.tag({ tone: 'negative', icon: 'close', label: tAwards('status_declined') });
    return ui.tag({ label: tAwards('status_no_bonus') });
  }

  function historyList(ctx) {
    const filter = ctx.local.kidFilter || '';
    const rows = awardsNow(ctx)
      .filter((award) => filter === '' || award.kid_id === Number(filter))
      .sort((a, b) => (a.earned_on < b.earned_on ? 1 : -1));
    return ui.dataList({
      caption: tAwards('history_title'),
      headingLevel: 3,
      rows,
      columns: [
        { key: 'what', header: tAwards('col_what'), primary: true, cell: whatFor },
        { key: 'date', header: tAwards('col_date'), cell: (award) => dateText(award.earned_on) },
        {
          key: 'kid',
          header: tAwards('col_kid'),
          cell: (award) => html`<span class="stack stack--tight"><span>${ui.userText(kidName(award.kid_id))}</span>${R.kids.find((kid) => kid.id === award.kid_id).active ? '' : html`<span>${ui.tag({ label: tAwards('inactive') })}</span>`}</span>`,
        },
        { key: 'bonus', header: tAwards('col_bonus'), cell: (award) => ui.money(award.bonus_agorot) },
        { key: 'status', header: tAwards('col_status'), cell: statusTag },
      ],
    });
  }

  function approveDialog(ctx, award) {
    const id = `approve-${award.id}`;
    const formId = `${id}-form`;
    const forcedNoPlans = ctx.state === 'awards-approve-no-plans' && award.id === 3;
    const plans = forcedNoPlans ? [] : data().plansOf(award.kid_id).filter((plan) => plan.status === 'active');
    const needsPlan = award.target_plan_id === null;
    const noActivePlan = needsPlan && plans.length === 0;
    const missing = needsPlan && ((ctx.state === 'awards-approve-plan-missing' && award.id === 3) || (ctx.local.planMissing || {})[award.id]);
    const facts = [
      { term: tAwards('col_kid'), description: ui.userText(kidName(award.kid_id)) },
      { term: tAwards('col_what'), description: ui.userText(award.title) },
      { term: tAwards('col_bonus'), description: ui.money(award.bonus_agorot) },
      ...(needsPlan ? [] : [{ term: tAwards('approve_goes_into'), description: planLabel(award.target_plan_id) }]),
    ];
    let planField = '';
    if (noActivePlan) {
      planField = ui.notice({ tone: 'warning', body: html`${tAwards('approve_no_plans')} ${ui.link({ to: paths.parentOpenPlan(award.kid_id), label: tAwards('open_plan') })}` });
    } else if (needsPlan) {
      const initial = ctx.state === 'awards-approve-plan-missing' || (ctx.local.planMissing || {})[award.id] ? '' : String(award.suggested_plan_id || '');
      planField = ui.field({
        id: `${id}-plan`,
        label: tAwards('approve_plan_label'),
        hint: tAwards('approve_plan_helper'),
        error: missing ? tAwards('approve_plan_required') : undefined,
        control: ui.select({ id: `${id}-plan`, name: 'plan', invalid: missing, value: initial, options: [{ value: '', label: plain(tAwards('approve_plan_choose')) }, ...plans.map((plan) => ({ value: String(plan.id), label: plan.name }))] }),
      });
    }
    const payNotice = needsPlan ? tAwards('approve_pays_now') : tAwards('approve_pays_over_limit', { limit: ui.money(limitOfKid(award.kid_id)) });
    return ui.dialog({
      id,
      title: tAwards('approve_title'),
      closeLabel: tAwards('close'),
      open: isOpen(ctx, id),
      body: html`<form id="${formId}" class="form" data-action="approveSubmit" data-arg="${award.id}" novalidate>${ui.defList({ items: facts })}${ui.notice({ tone: 'info', body: payNotice })}${planField}</form>`,
      footer: html`${cancelButton()}${ui.button({ type: 'submit', form: formId, label: tAwards('approve_confirm'), disabled: noActivePlan })}`,
    });
  }

  function declineDialog(ctx, award) {
    const id = `decline-${award.id}`;
    return ui.dialog({
      id,
      title: tAwards('decline_title'),
      closeLabel: tAwards('close'),
      open: isOpen(ctx, id),
      body: html`<p>${tAwards('decline_text', { amount: ui.money(award.bonus_agorot), title: ui.userText(award.title), kid: ui.userText(kidName(award.kid_id)) })}</p><p class="secondary">${tAwards('decline_undo')}</p>`,
      footer: html`${cancelButton()}${ui.button({ variant: 'danger', label: tAwards('decline_confirm'), action: 'declineConfirm', arg: award.id, closeDialog: true })}`,
    });
  }

  function awardsTab(ctx) {
    const waiting = waitingAwards(ctx);
    const waitingColumns = [
      { key: 'kid', header: tAwards('col_kid'), primary: true, cell: (award) => ui.userText(kidName(award.kid_id)) },
      { key: 'what', header: tAwards('col_what'), cell: whatFor },
      { key: 'bonus', header: tAwards('col_bonus'), cell: (award) => ui.money(award.bonus_agorot) },
      {
        key: 'why',
        header: tAwards('col_why'),
        cell: (award) => (award.waiting_reason === 'no_plan' ? tAwards('why_no_plan') : tAwards('why_monthly_limit', { limit: ui.money(limitOfKid(award.kid_id)) })),
      },
    ];
    const elsewhere = ctx.state === 'awards-elsewhere' ? ui.notice({ tone: 'warning', body: tAwards('decided_elsewhere') }) : '';
    return html`<div class="stack stack--loose">
      ${ui.section({
        id: 'awards-waiting-heading',
        title: tAwards('waiting_title'),
        body: html`<div class="stack"><p class="secondary">${tAwards('waiting_intro')}</p>${tabNotice(ctx, 'awards')}${elsewhere}
          ${ui.dataList({
            caption: tAwards('waiting_title'),
            headingLevel: 3,
            rows: waiting,
            columns: waitingColumns,
            actionsHeader: tAwards('col_actions'),
            rowAction: (award) => html`${ui.button({ label: tAwards('action_approve'), openDialog: `approve-${award.id}` })}${ui.button({ variant: 'danger', label: tAwards('action_decline'), openDialog: `decline-${award.id}` })}`,
            empty: html`<div class="empty">${ui.icon('inbox')}<p class="secondary">${tAwards('waiting_empty')}</p></div>`,
          })}</div>`,
      })}
      ${ui.section({
        id: 'awards-history-heading',
        title: tAwards('history_title'),
        body: html`<div class="stack">
          ${ui.field({
            id: 'awards-kid-filter',
            label: tAwards('filter_kid'),
            control: ui.select({ id: 'awards-kid-filter', value: ctx.local.kidFilter || '', action: 'filterKid', options: [{ value: '', label: plain(tAwards('filter_all')) }, ...R.kids.map((kid) => ({ value: String(kid.id), label: kid.name }))] }),
          })}
          <div id="awards-history" class="stack">${historyList(ctx)}</div></div>`,
      })}
      ${waiting.map((award) => approveDialog(ctx, award))}${waiting.map((award) => declineDialog(ctx, award))}
    </div>`;
  }

  // ================================================================ Streak rules
  function streakDialog(ctx, rule) {
    const id = rule ? `streak-edit-${rule.id}` : 'streak-new';
    const formId = `${id}-form`;
    const errors = !rule && (ctx.state === 'streaks-new-errors');
    const low = !rule && ctx.state === 'streaks-new-low';
    const everyone = errors ? false : rule ? rule.applies_to_all : true;
    const chosen = rule ? rule.kid_ids : [];
    const covered = R.kids.filter((kid) => kid.active && (everyone || chosen.includes(kid.id)));
    const highest = covered.reduce((top, kid) => Math.max(top, kid.min_saving_agorot), 0);
    const limiting = covered.filter((kid) => kid.min_saving_agorot === highest);
    const minimumSentence = (key) => tStreaks(key, { count: limiting.length, min: ui.money(highest), kids: joinNodes(limiting.map((kid) => ui.userText(kid.name))) });
    const amountText = errors ? '' : low ? '90.00' : rule ? moneyValue(rule.amount_agorot) : '';
    const amountError = errors ? tStreaks('amount_required') : low ? minimumSentence('amount_low') : undefined;
    const orig = rule ? JSON.stringify({ amount: amountText, months: String(rule.months), active: rule.active }) : '';
    const onEdit = rule ? 'streakEdited' : undefined;
    const field = (name, label, control, extra) => ui.field({ id: `${id}-${name}`, label, ...extra, control });
    return ui.dialog({
      id,
      title: rule ? tStreaks('dialog_edit_title') : tStreaks('dialog_new_title'),
      closeLabel: tStreaks('close'),
      open: isOpen(ctx, id),
      body: html`<form id="${formId}" class="form" data-action="saveStreak" ${rule ? html`data-orig="${orig}"` : ''} novalidate>
        ${field('name', tStreaks('field_name'), ui.textInput({ id: `${id}-name`, name: 'name', value: errors ? '' : rule ? rule.name : '', maxLength: 100, invalid: errors }), { error: errors ? tStreaks('name_error') : undefined })}
        ${choiceGroup({ legend: tStreaks('who_legend'), name: 'who', value: everyone ? 'all' : 'chosen', action: 'whoChanged', options: [{ value: 'all', label: tStreaks('who_all_option') }, { value: 'chosen', label: tStreaks('who_chosen_option'), description: tStreaks('kids_hint') }] })}
        <div class="stack stack--tight" data-kids-wrap>${kidChecklist({ id, legend: tStreaks('kids_legend'), hidden: everyone, chosen, labelOf: (kid) => tStreaks('kid_inactive', { name: ui.userText(kid.name) }) })}${errors ? html`<div class="error">${ui.icon('error')}${tStreaks('kids_error')}</div>` : ''}</div>
        ${field('amount', tStreaks('field_amount'), ui.moneyInput({ id: `${id}-amount`, name: 'amount', value: amountText, invalid: Boolean(amountError), action: onEdit }), { hint: highest > 0 ? minimumSentence('amount_hint') : tStreaks('amount_hint_zero'), error: amountError })}
        ${field('months', tStreaks('field_months'), ui.numberInput({ id: `${id}-months`, name: 'months', value: errors ? '' : rule ? String(rule.months) : '', min: 1, max: 36, invalid: errors, action: onEdit }), { hint: tStreaks('months_hint'), error: errors ? tStreaks('months_error') : undefined })}
        <div data-restart ${ctx.state === 'streaks-edit-restart' ? '' : 'hidden'}>${ui.notice({ tone: 'warning', body: tStreaks('restart_warning') })}</div>
        ${field('bonus', tStreaks('field_bonus'), ui.moneyInput({ id: `${id}-bonus`, name: 'bonus', value: errors ? '' : rule ? moneyValue(rule.bonus_agorot) : '', invalid: errors }), { hint: tStreaks('bonus_hint'), error: errors ? tStreaks('bonus_error') : undefined })}
        ${checkWithHint({ name: 'repeats', label: tStreaks('field_repeats'), checked: rule ? rule.repeats : false }, tStreaks('repeats_hint'))}
        ${ui.checkbox({ name: 'active', label: tStreaks('field_active'), checked: rule ? rule.active : true, action: onEdit })}
      </form>`,
      footer: html`${cancelButton()}${submitButton(formId)}`,
    });
  }

  function deleteDialog(ctx, { id, kind, itemId, name, title, text, confirm, closeLabel }) {
    return ui.dialog({
      id,
      title: title(name),
      closeLabel,
      open: isOpen(ctx, id),
      body: html`<p>${text}</p>`,
      footer: html`${cancelButton()}${ui.button({ variant: 'danger', label: confirm, action: 'deleteItem', arg: `${kind}:${itemId}`, closeDialog: true })}`,
    });
  }

  function streaksTab(ctx) {
    const off = featureOff(ctx, 'streaks');
    const rules = ctx.state === 'streaks-empty' ? [] : R.streakRules.filter((rule) => !deletedIds(ctx, 'streak').includes(rule.id));
    const empty = html`<div class="stack stack--tight"><strong>${tStreaks('empty_title')}</strong><p class="secondary">${tStreaks('empty_text')}</p></div>`;
    return html`<div class="stack stack--loose">${ui.section({
      id: 'streak-rules-heading',
      title: tStreaks('title'),
      link: ui.button({ label: tStreaks('new_rule'), openDialog: 'streak-new' }),
      body: html`<div class="stack"><p class="secondary">${tStreaks('intro')}</p>
        ${off ? offNotice(tStreaks('off_title'), tStreaks('off_text'), tStreaks('off_link')) : ''}${tabNotice(ctx, 'streaks')}
        ${ui.dataList({
          caption: tStreaks('title'),
          headingLevel: 3,
          rows: rules,
          actionsHeader: tStreaks('col_actions'),
          empty,
          columns: [
            { key: 'name', header: tStreaks('col_name'), primary: true, cell: (rule) => ui.userText(rule.name) },
            { key: 'who', header: tStreaks('col_who'), cell: (rule) => (rule.applies_to_all ? tStreaks('who_all') : kidNames(rule.kid_ids)) },
            { key: 'rule', header: tStreaks('col_rule'), cell: (rule) => tStreaks('rule_sentence', { amount: ui.money(rule.amount_agorot), months: f.months(rule.months) }) },
            {
              key: 'bonus',
              header: tStreaks('col_bonus'),
              cell: (rule) => html`<span class="stack stack--tight">${rule.bonus_agorot === 0 ? html`<span>${tStreaks('bonus_none')}</span>` : ui.money(rule.bonus_agorot)}<span class="small muted">${tStreaks(rule.repeats ? 'repeats_yes' : 'repeats_no')}</span></span>`,
            },
            {
              key: 'status',
              header: tStreaks('col_status'),
              cell: (rule) => html`<span class="stack stack--tight"><span>${rule.active ? ui.tag({ tone: 'positive', icon: 'check', label: tStreaks('status_active') }) : ui.tag({ label: tStreaks('status_off') })}</span>${
                rule.below_minimum_kid_ids.length > 0
                  ? ui.notice({ tone: 'warning', body: tStreaks('below_minimum', { count: rule.below_minimum_kid_ids.length, kids: kidNames(rule.below_minimum_kid_ids) }) })
                  : ''
              }</span>`,
            },
          ],
          rowAction: (rule) => html`${ui.button({ variant: 'secondary', label: tStreaks('action_edit'), openDialog: `streak-edit-${rule.id}` })}${ui.button({ variant: 'danger', label: tStreaks('action_delete'), openDialog: `streak-delete-${rule.id}` })}`,
        })}</div>`,
    })}
    ${streakDialog(ctx, null)}${rules.map((rule) => streakDialog(ctx, rule))}
    ${rules.map((rule) => deleteDialog(ctx, { id: `streak-delete-${rule.id}`, kind: 'streak', itemId: rule.id, name: ui.userText(rule.name), title: (name) => tStreaks('delete_title', { name }), text: tStreaks('delete_text'), confirm: tStreaks('delete_confirm'), closeLabel: tStreaks('close') }))}</div>`;
  }

  // ================================================================ Challenges
  function challengeStatus(ctx, challenge) {
    const today = data().today;
    if (!challenge.active) return tChallenges('status_off');
    if (challenge.ends_on < today) return tChallenges('status_ended');
    if (challenge.starts_on > today) return tChallenges('status_upcoming');
    const left = daysBetween(today, challenge.ends_on);
    return left === 0 ? tChallenges('status_last_day') : tChallenges('status_running', { count: left });
  }

  function challengeCondition(challenge) {
    const amount = ui.money(challenge.amount_agorot || 0);
    const plan = challenge.condition_plan_id === null ? null : planLabel(challenge.condition_plan_id);
    switch (challenge.kind) {
      case 'deposit_total': {
        const key = `cond_deposit_${challenge.source === null ? 'any' : challenge.source === 'pocket_money' ? 'pocket' : 'external'}`;
        return plan === null ? tChallenges(key, { amount }) : tChallenges(`${key}_plan`, { amount, plan });
      }
      case 'no_withdrawals':
        return plan === null ? tChallenges('cond_no_withdrawals') : tChallenges('cond_no_withdrawals_plan', { plan });
      case 'goal_reached':
        return tChallenges('cond_goal_reached', { plan: plan || '' });
      case 'balance_at_least':
        return plan === null ? tChallenges('cond_balance', { amount }) : tChallenges('cond_balance_plan', { amount, plan });
      case 'parent_decides':
        return tChallenges('cond_parent_decides');
      default:
        return tChallenges('cond_requests_every_month', { day: ui.num(String(challenge.day_of_month || 0)) });
    }
  }

  /** The note under the dates: the months a monthly-request challenge counts, or why none count. */
  function periodNote(startsOn, endsOn, kind) {
    if (kind !== 'requests_every_month' || !startsOn || !endsOn || endsOn < startsOn) return { notice: '', months: [] };
    const months = fullMonths(startsOn, endsOn);
    if (months.length === 0) return { notice: '', months, error: tChallenges('no_full_month') };
    return {
      months,
      notice: ui.notice({ tone: 'info', body: tChallenges('months_count', { months: joinNodes(months.map((month) => html`<bdi>${f.monthName(month, true)}</bdi>`)) }) }),
    };
  }

  function challengeDialog(ctx, challenge) {
    const id = challenge ? `challenge-edit-${challenge.id}` : 'challenge-new';
    const formId = `${id}-form`;
    const view = !challenge
      ? {
          'challenges-new-errors': { kind: 'goal_reached', errors: true },
          'challenges-new-requests': { kind: 'requests_every_month', starts: '2026-12-01', ends: '2027-02-28', day: '10' },
          'challenges-no-month': { kind: 'requests_every_month', starts: '2026-12-10', ends: '2027-01-20', day: '10', noMonth: true },
        }[ctx.state] || {}
      : {};
    const kind = view.kind || (challenge ? challenge.kind : 'deposit_total');
    const errors = Boolean(view.errors);
    const startsOn = view.starts || (challenge ? challenge.starts_on : '');
    const endsOn = view.ends || (challenge ? challenge.ends_on : '');
    const everyone = challenge ? challenge.applies_to_all : true;
    const chosen = challenge ? challenge.kid_ids : [];
    const note = periodNote(startsOn, endsOn, kind);
    const dayValue = view.day || (challenge && challenge.day_of_month ? String(challenge.day_of_month) : '');
    const bonus = errors ? null : challenge ? challenge.bonus_agorot : null;
    const planOptions = (first) => [
      { value: '', label: plain(first) },
      ...data().plans.filter((plan) => plan.status === 'active').map((plan) => ({ value: String(plan.id), label: plain(tChallenges('plan_with_kid', { plan: plan.name, kid: kidName(plan.kid_id) })) })),
    ];
    const conditionPlan = challenge && challenge.condition_plan_id ? String(challenge.condition_plan_id) : '';
    const group = (kinds, content) => html`<div class="form" data-for="${kinds.join(' ')}" ${kinds.includes(kind) ? '' : 'hidden'}>${content}</div>`;
    const amountField = ui.field({ id: `${id}-amount`, label: tChallenges('field_amount'), error: errors ? undefined : undefined, control: ui.moneyInput({ id: `${id}-amount`, name: 'amount', value: challenge && challenge.amount_agorot ? moneyValue(challenge.amount_agorot) : '' }) });
    const planField = (planKind, labelKey, required) =>
      ui.field({
        id: `${id}-plan-${planKind}`,
        label: tChallenges(labelKey),
        hint: required ? tChallenges('plan_goal_hint') : undefined,
        error: required && errors ? tChallenges('plan_goal_required') : undefined,
        control: ui.select({ id: `${id}-plan-${planKind}`, name: `plan_${planKind}`, invalid: required && errors, value: conditionPlan, options: planOptions(required ? tChallenges('plan_choose') : tChallenges('plan_none')) }),
      });
    const dayField = ui.field({ id: `${id}-day`, label: tChallenges('field_day'), control: ui.numberInput({ id: `${id}-day`, name: 'day', value: dayValue, min: 1, max: 28 }) });
    return ui.dialog({
      id,
      title: challenge ? tChallenges('dialog_edit_title') : tChallenges('dialog_new_title'),
      closeLabel: tChallenges('close'),
      open: isOpen(ctx, id),
      body: html`<form id="${formId}" class="form" data-action="saveChallenge" novalidate>
        ${ui.field({ id: `${id}-name`, label: tChallenges('field_name'), error: errors ? tChallenges('name_error') : undefined, control: ui.textInput({ id: `${id}-name`, name: 'name', value: errors ? '' : challenge ? challenge.name : '', maxLength: 100, invalid: errors }) })}
        ${ui.field({ id: `${id}-description`, label: tChallenges('field_description'), control: ui.textArea({ id: `${id}-description`, name: 'description', value: challenge ? challenge.description : '', maxLength: 1000 }) })}
        ${choiceGroup({ legend: tChallenges('who_legend'), name: 'who', value: everyone ? 'all' : 'chosen', action: 'whoChanged', options: [{ value: 'all', label: tChallenges('who_all_option') }, { value: 'chosen', label: tChallenges('who_chosen_option'), description: tChallenges('who_plan_hint') }] })}
        <div data-kids-wrap>${kidChecklist({ id, legend: tChallenges('kids_legend'), hidden: everyone, chosen, labelOf: (kid) => tChallenges('kid_inactive', { name: ui.userText(kid.name) }) })}</div>
        ${ui.field({ id: `${id}-starts`, label: tChallenges('field_starts'), error: errors ? tChallenges('date_required') : undefined, control: ui.dateInput({ id: `${id}-starts`, name: 'starts', value: startsOn, invalid: errors, action: 'challengeDates' }) })}
        ${ui.field({ id: `${id}-ends`, label: tChallenges('field_ends'), hint: tChallenges('ends_hint'), error: errors ? tChallenges('date_required') : note.error, control: ui.dateInput({ id: `${id}-ends`, name: 'ends', value: endsOn, invalid: errors || Boolean(note.error), action: 'challengeDates' }) })}
        <div data-period-note>${note.notice}</div>
        ${choiceGroup({ legend: tChallenges('kind_legend'), name: 'kind', value: kind, action: 'challengeKind', options: CHALLENGE_KINDS.map((option) => ({ value: option, label: tChallenges(`kind_${option}`), description: tChallenges(`kind_${option}_text`) })) })}
        ${group(['deposit_total', 'balance_at_least'], amountField)}
        ${group(['requests_every_month'], dayField)}
        ${group(['deposit_total'], ui.field({ id: `${id}-source`, label: tChallenges('field_source'), control: ui.select({ id: `${id}-source`, name: 'source', value: challenge && challenge.source ? challenge.source : '', options: [{ value: '', label: plain(tChallenges('source_any')) }, { value: 'pocket_money', label: plain(tChallenges('source_pocket')) }, { value: 'external', label: plain(tChallenges('source_external')) }] }) }))}
        ${group(['deposit_total'], planField('deposit_total', 'plan_label_deposit_total', false))}
        ${group(['no_withdrawals'], planField('no_withdrawals', 'plan_label_no_withdrawals', false))}
        ${group(['balance_at_least'], planField('balance_at_least', 'plan_label_balance_at_least', false))}
        ${group(['goal_reached'], planField('goal_reached', 'plan_label_goal_reached', true))}
        ${ui.field({ id: `${id}-bonus`, label: tChallenges('field_bonus'), hint: tChallenges('bonus_hint'), error: errors ? tChallenges('bonus_error') : undefined, control: ui.moneyInput({ id: `${id}-bonus`, name: 'bonus', value: moneyValue(bonus), invalid: errors, action: 'challengeBonus' }) })}
        <div data-bonus-plan ${bonus === 0 ? 'hidden' : ''}>${ui.field({ id: `${id}-bonus-plan`, label: tChallenges('field_bonus_plan'), hint: tChallenges('bonus_plan_hint'), control: ui.select({ id: `${id}-bonus-plan`, name: 'bonus_plan', value: challenge && challenge.bonus_plan_id ? String(challenge.bonus_plan_id) : '', options: planOptions(tChallenges('plan_none')) }) })}</div>
        ${ui.checkbox({ name: 'active', label: tChallenges('field_active'), checked: challenge ? challenge.active : true })}
        ${ctx.state === 'challenges-edit-locked' && challenge ? ui.notice({ tone: 'error', body: tChallenges('locked_terms') }) : ''}
      </form>`,
      footer: html`${cancelButton()}${submitButton(formId)}`,
    });
  }

  function markDoneDialog(ctx, challenge) {
    const id = `challenge-mark-${challenge.id}`;
    const marked = ctx.local.marked || {};
    const applicable = R.kids.filter((kid) => challenge.applies_to_all || challenge.kid_ids.includes(kid.id));
    const outcome = ctx.local.markOutcome && ctx.local.markOutcome.dialog === id ? ctx.local.markOutcome : null;
    const doneOn = (kid) => (marked[`${challenge.id}:${kid.id}`] || (R.markedOn[challenge.id] || {})[kid.id]);
    const rowStatus = (kid) => {
      const done = doneOn(kid);
      if (done) return ui.tag({ tone: 'positive', icon: 'check', label: tChallenges('mark_done_on', { date: dateText(done) }) });
      if (!kid.active) return html`<span class="small muted">${tChallenges('mark_inactive')}</span>`;
      return ui.button({ label: tChallenges('mark_button'), ariaLabel: plain(tChallenges('mark_for', { name: kid.name })), action: 'markKid', arg: `${challenge.id}:${kid.id}` });
    };
    return ui.dialog({
      id,
      title: tChallenges('mark_title', { name: ui.userText(challenge.name) }),
      closeLabel: tChallenges('close'),
      open: isOpen(ctx, id),
      body: html`<p class="secondary">${challenge.bonus_agorot > 0 ? tChallenges('mark_intro_bonus', { amount: ui.money(challenge.bonus_agorot) }) : tChallenges('mark_intro_none')}</p>
        ${challenge.ends_on < data().today ? html`<p class="secondary">${tChallenges('mark_ended')}</p>` : ''}
        <ul class="item-list">${applicable.map((kid) => html`<li class="item"><strong>${ui.userText(kid.name)}</strong>${rowStatus(kid)}</li>`)}</ul>
        ${outcome ? ui.notice({ tone: 'success', body: outcome.text }) : ''}`,
      footer: ui.button({ variant: 'secondary', label: tChallenges('close'), closeDialog: true }),
    });
  }

  function challengesTab(ctx) {
    const off = featureOff(ctx, 'challenges');
    const today = data().today;
    const challenges = ctx.state === 'challenges-empty' ? [] : R.challenges.filter((item) => !deletedIds(ctx, 'challenge').includes(item.id));
    const markUnavailable = (challenge) => {
      if (off) return tChallenges('mark_off_bank');
      if (!challenge.active) return tChallenges('mark_off_challenge');
      if (challenge.starts_on > today) return tChallenges('mark_not_started', { date: dateText(challenge.starts_on) });
      return null;
    };
    const empty = html`<div class="stack stack--tight"><strong>${tChallenges('empty_title')}</strong><p class="secondary">${tChallenges('empty_text')}</p></div>`;
    return html`<div class="stack stack--loose">${ui.section({
      id: 'challenges-heading',
      title: tChallenges('title'),
      link: ui.button({ label: tChallenges('new_challenge'), openDialog: 'challenge-new' }),
      body: html`<div class="stack">
        ${off ? offNotice(tChallenges('off_title'), tChallenges('off_text'), tChallenges('off_link')) : ''}${tabNotice(ctx, 'challenges')}
        ${ui.dataList({
          caption: tChallenges('title'),
          headingLevel: 3,
          rows: challenges,
          actionsHeader: tChallenges('col_actions'),
          empty,
          columns: [
            { key: 'name', header: tChallenges('col_name'), primary: true, cell: (challenge) => ui.userText(challenge.name) },
            { key: 'who', header: tChallenges('col_who'), cell: (challenge) => (challenge.applies_to_all ? tChallenges('who_all') : kidNames(challenge.kid_ids)) },
            {
              key: 'dates',
              header: tChallenges('col_dates'),
              cell: (challenge) => html`<span class="stack stack--tight"><span>${tChallenges('dates_range', { start: dateText(challenge.starts_on), end: dateText(challenge.ends_on) })}</span><span>${ui.tag({ tone: challenge.active && challenge.ends_on >= today ? 'positive' : 'neutral', icon: challenge.active && challenge.ends_on >= today ? 'clock' : undefined, label: challengeStatus(ctx, challenge) })}</span></span>`,
            },
            { key: 'condition', header: tChallenges('col_condition'), cell: challengeCondition },
            {
              key: 'bonus',
              header: tChallenges('col_bonus'),
              cell: (challenge) => html`<span class="stack stack--tight">${challenge.bonus_agorot === 0 ? html`<span>${tChallenges('bonus_none')}</span>` : ui.money(challenge.bonus_agorot)}${challenge.bonus_plan_id && challenge.bonus_agorot > 0 ? html`<span class="small muted">${tChallenges('bonus_into', { plan: planLabel(challenge.bonus_plan_id) })}</span>` : ''}</span>`,
            },
          ],
          rowAction: (challenge) => {
            const reason = challenge.kind === 'parent_decides' ? markUnavailable(challenge) : null;
            return html`${
              challenge.kind !== 'parent_decides'
                ? ''
                : reason === null
                  ? ui.button({ label: tChallenges('action_mark_done'), openDialog: `challenge-mark-${challenge.id}` })
                  : ui.unavailable({ label: tChallenges('action_mark_done'), reason })
            }${ui.button({ variant: 'secondary', label: tChallenges('action_edit'), openDialog: `challenge-edit-${challenge.id}` })}${ui.button({ variant: 'danger', label: tChallenges('action_delete'), openDialog: `challenge-delete-${challenge.id}` })}`;
          },
        })}</div>`,
    })}
    ${challengeDialog(ctx, null)}${challenges.map((challenge) => challengeDialog(ctx, challenge))}
    ${challenges.filter((challenge) => challenge.kind === 'parent_decides').map((challenge) => markDoneDialog(ctx, challenge))}
    ${challenges.map((challenge) => deleteDialog(ctx, { id: `challenge-delete-${challenge.id}`, kind: 'challenge', itemId: challenge.id, name: ui.userText(challenge.name), title: (name) => tChallenges('delete_title', { name }), text: tChallenges('delete_text'), confirm: tChallenges('delete_confirm'), closeLabel: tChallenges('close') }))}</div>`;
  }

  // ================================================================ Achievements
  function achievementCondition(achievement) {
    const count = achievement.target_count || 0;
    switch (achievement.kind) {
      case 'interest_total':
        return tAch('cond_interest_total', { amount: ui.money(achievement.threshold_agorot || 0) });
      case 'balance_multiple':
        return tAch('cond_balance_multiple', { multiple: ui.num(String((achievement.multiple_percent || 0) / 100)) });
      case 'plans_held_to_end':
      case 'goals_reached':
      case 'challenges_completed':
      case 'requests_deposited':
        return tAch(`cond_${achievement.kind}`, { count });
      case 'streak_completed': {
        const rule = R.streakRules.find((item) => item.id === achievement.streak_rule_id);
        return rule ? tAch('cond_streak_completed', { count, rule: ui.userText(rule.name) }) : tAch('cond_streak_missing', { count });
      }
      case 'requests_on_time':
        return tAch('cond_requests_on_time', { count, day: ui.num(String(achievement.day_of_month || 0)) });
      default:
        return tAch('cond_parent_awarded');
    }
  }

  function achievementPreview(values) {
    return W.achievement({ id: 0, name: values.name, description: values.description, icon: values.icon, kind: values.kind, earned: false, earned_on: null, current: 0, target: values.target || 0, bonus_agorot: values.bonus || 0 });
  }

  function achievementDialog(ctx, achievement) {
    const id = achievement ? `ach-edit-${achievement.id}` : 'ach-new';
    const formId = `${id}-form`;
    const errors = !achievement && ctx.state === 'achievements-new-errors';
    const locked = Boolean(achievement) && ctx.state === 'achievements-edit-locked';
    const kind = errors ? 'balance_multiple' : achievement ? achievement.kind : 'interest_total';
    const icon = achievement ? achievement.icon : 'sprout';
    const fieldError = (text) => (errors ? text : undefined);
    const countField = (countKind) =>
      ui.field({ id: `${id}-count-${countKind}`, label: tAch(COUNT_LABEL[countKind]), error: undefined, control: ui.numberInput({ id: `${id}-count-${countKind}`, name: `count_${countKind}`, value: achievement && achievement.kind === countKind ? String(achievement.target_count) : '', min: 1, max: 1000 }) });
    const group = (kinds, content) => html`<div class="form" data-for="${kinds.join(' ')}" ${kinds.includes(kind) ? '' : 'hidden'}>${content}</div>`;
    const parameter = html`
      ${group(['interest_total'], ui.field({ id: `${id}-amount`, label: tAch('amount_label'), control: ui.moneyInput({ id: `${id}-amount`, name: 'amount', value: achievement && achievement.threshold_agorot ? moneyValue(achievement.threshold_agorot) : '', action: 'achChanged' }) }))}
      ${group(['balance_multiple'], ui.field({ id: `${id}-multiple`, label: tAch('multiple_label'), hint: tAch('multiple_hint'), error: fieldError(tAch('multiple_error')), control: ui.textInput({ id: `${id}-multiple`, name: 'multiple', value: errors ? '0.5' : achievement && achievement.multiple_percent ? String(achievement.multiple_percent / 100) : '', invalid: errors }) }))}
      ${['plans_held_to_end', 'goals_reached', 'challenges_completed', 'requests_deposited'].map((countKind) => group([countKind], countField(countKind)))}
      ${group(['streak_completed'], html`${ui.field({ id: `${id}-rule`, label: tAch('streak_rule_label'), control: ui.select({ id: `${id}-rule`, name: 'rule', value: achievement && achievement.streak_rule_id ? String(achievement.streak_rule_id) : '', options: [{ value: '', label: plain(tAch('streak_rule_choose')) }, ...R.streakRules.map((rule) => ({ value: String(rule.id), label: rule.name }))] }) })}${ui.field({ id: `${id}-count-streak_completed`, label: tAch('streak_count_label'), control: ui.numberInput({ id: `${id}-count-streak_completed`, name: 'count_streak_completed', value: achievement && achievement.kind === 'streak_completed' ? String(achievement.target_count) : '', min: 1, max: 1000 }) })}`)}
      ${group(['requests_on_time'], html`${ui.field({ id: `${id}-count-requests_on_time`, label: tAch('on_time_count_label'), control: ui.numberInput({ id: `${id}-count-requests_on_time`, name: 'count_requests_on_time', value: achievement && achievement.kind === 'requests_on_time' ? String(achievement.target_count) : '', min: 1, max: 1000 }) })}${ui.field({ id: `${id}-day`, label: tAch('day_label'), hint: tAch('day_hint'), control: ui.numberInput({ id: `${id}-day`, name: 'day', value: achievement && achievement.day_of_month ? String(achievement.day_of_month) : '', min: 1, max: 28 }) })}`)}
      ${group(['parent_awarded'], html`<p class="secondary">${tAch('kind_no_field')}</p>`)}`;
    const previewValues = {
      name: errors ? '' : achievement ? achievement.name : '',
      description: achievement ? achievement.description : '',
      icon,
      kind,
      target: achievement ? (achievement.kind === 'interest_total' ? achievement.threshold_agorot : achievement.target_count || 0) : 0,
      bonus: achievement ? achievement.bonus_agorot : 0,
    };
    return ui.dialog({
      id,
      title: achievement ? tAch('dialog_edit') : tAch('dialog_create'),
      closeLabel: tAch('close'),
      open: isOpen(ctx, id),
      body: html`<form id="${formId}" class="form" data-action="saveAchievement" novalidate>
        ${locked ? ui.notice({ tone: 'warning', body: tAch('conflict_locked') }) : ''}
        ${ui.field({ id: `${id}-name`, label: tAch('name_label'), error: fieldError(tAch('name_error')), control: ui.textInput({ id: `${id}-name`, name: 'name', value: previewValues.name, invalid: errors, action: 'achChanged' }) })}
        ${ui.field({ id: `${id}-description`, label: tAch('description_label'), control: ui.textArea({ id: `${id}-description`, name: 'description', value: previewValues.description, maxLength: 1000, action: 'achChanged' }) })}
        <fieldset class="field"><legend>${tAch('icon_legend')}</legend><div class="names">${R.icons.map(
          (iconId) => html`<label class="choice"><input${attrs({ type: 'radio', name: 'icon', value: iconId, checked: iconId === icon, 'data-input': 'achChanged' })}>${ui.icon(iconId)}<span>${tAch(`icon_${iconId.replace('-', '_')}`)}</span></label>`,
        )}</div></fieldset>
        <fieldset class="field" ${locked ? 'disabled' : ''}>
          ${choiceGroup({ legend: tAch('kind_legend'), name: 'kind', value: kind, action: 'achKind', options: ACHIEVEMENT_KINDS.map((option) => ({ value: option, label: tAch(`kind_${option}`), description: tAch(`kind_${option}_note`) })) })}
          <div class="form">${parameter}</div>
        </fieldset>
        ${ui.field({ id: `${id}-bonus`, label: tAch('bonus_label'), hint: tAch('bonus_hint'), error: fieldError(tAch('bonus_error')), control: ui.moneyInput({ id: `${id}-bonus`, name: 'bonus', value: errors ? '' : moneyValue(previewValues.bonus), invalid: errors, action: 'achChanged' }) })}
        ${checkWithHint({ name: 'hidden', label: tAch('hidden_label'), checked: achievement ? achievement.hidden : false }, tAch('hidden_hint'))}
        ${ui.checkbox({ name: 'active', label: tAch('active_label'), checked: achievement ? achievement.active : true })}
        <div class="stack stack--tight"><span class="label">${tAch('preview_title')}</span><div data-preview>${achievementPreview(previewValues)}</div></div>
      </form>`,
      footer: html`${cancelButton()}${submitButton(formId)}`,
    });
  }

  function awardAchievementDialog(ctx, achievement, off) {
    const id = `ach-award-${achievement.id}`;
    const granted = ctx.local.granted || {};
    const outcome = ctx.local.awardOutcome && ctx.local.awardOutcome.dialog === id ? ctx.local.awardOutcome : null;
    const unavailable = off ? tAch('unavailable_bank') : !achievement.active ? tAch('unavailable_inactive') : null;
    const row = (kid) => {
      const earned = granted[`${achievement.id}:${kid.id}`] || (R.earnedOn[achievement.id] || {})[kid.id];
      let action;
      if (earned) action = html`<span class="small muted">${tAch('award_earned', { date: dateText(earned) })}</span>`;
      else if (!kid.active) action = html`<span class="small muted">${tAch('award_inactive')}</span>`;
      else action = ui.button({ label: tAch('action_award'), ariaLabel: `${plain(tAch('action_award'))} ${kid.name}`, disabled: unavailable !== null, action: 'awardKid', arg: `${achievement.id}:${kid.id}` });
      return html`<li class="item"><strong>${ui.userText(kid.name)}</strong>${action}</li>`;
    };
    return ui.dialog({
      id,
      title: tAch('award_title', { name: ui.userText(achievement.name) }),
      closeLabel: tAch('close'),
      open: isOpen(ctx, id),
      body: html`<p class="secondary">${tAch('section_intro')}</p>${unavailable ? ui.notice({ tone: 'warning', body: unavailable }) : ''}${outcome ? ui.notice({ tone: 'success', body: outcome.text }) : ''}<ul class="item-list">${R.kids.map(row)}</ul>`,
      footer: ui.button({ variant: 'secondary', label: ctx.local.awardOutcome && ctx.local.awardOutcome.dialog === id ? tAch('close') : tCommon('cancel'), closeDialog: true }),
    });
  }

  function achievementsTab(ctx) {
    const off = featureOff(ctx, 'achievements');
    const items = ctx.state === 'achievements-empty' ? [] : R.achievements.filter((item) => !deletedIds(ctx, 'achievement').includes(item.id));
    const unavailableReason = (achievement) => (off ? tAch('unavailable_bank_short') : !achievement.active ? tAch('unavailable_inactive_short') : null);
    return html`<div class="stack stack--loose">${ui.section({
      id: 'achievements-heading',
      title: tAch('title'),
      link: ui.button({ label: tAch('new_achievement'), openDialog: 'ach-new' }),
      body: html`<div class="stack"><p class="secondary">${tAch('section_intro')}</p>
        ${off ? offNotice(tAch('feature_off_title'), tAch('feature_off_text'), tAch('go_to_settings')) : ''}${tabNotice(ctx, 'achievements')}
        ${ui.dataList({
          caption: tAch('table_caption'),
          headingLevel: 3,
          rows: items,
          actionsHeader: tAch('col_actions'),
          empty: html`<p class="secondary">${tAch('empty')}</p>`,
          columns: [
            { key: 'name', header: tAch('col_achievement'), primary: true, cell: (achievement) => html`<span class="cluster">${ui.icon(achievement.icon)}${ui.userText(achievement.name)}</span>` },
            { key: 'condition', header: tAch('col_condition'), cell: achievementCondition },
            { key: 'bonus', header: tAch('col_bonus'), align: 'end', cell: (achievement) => (achievement.bonus_agorot > 0 ? ui.money(achievement.bonus_agorot) : html`<span class="muted">${tAch('bonus_none')}</span>`) },
            { key: 'kids', header: tAch('col_kids_see'), cell: (achievement) => (achievement.hidden ? ui.tag({ icon: 'lock', label: tAch('kids_hidden_short') }) : tAch('kids_visible')) },
            { key: 'status', header: tAch('col_status'), cell: (achievement) => (achievement.active ? ui.tag({ tone: 'positive', icon: 'check', label: tAch('status_active') }) : ui.tag({ label: tAch('status_off') })) },
          ],
          rowAction: (achievement) => {
            const reason = achievement.kind === 'parent_awarded' ? unavailableReason(achievement) : null;
            return html`${
              achievement.kind !== 'parent_awarded'
                ? ''
                : reason === null
                  ? ui.button({ label: tAch('action_award'), openDialog: `ach-award-${achievement.id}` })
                  : ui.unavailable({ label: tAch('action_award'), reason })
            }${ui.button({ variant: 'secondary', label: tAch('action_edit'), openDialog: `ach-edit-${achievement.id}` })}${ui.button({ variant: 'danger', label: tAch('action_delete'), openDialog: `ach-delete-${achievement.id}` })}`;
          },
        })}</div>`,
    })}
    ${achievementDialog(ctx, null)}${items.map((achievement) => achievementDialog(ctx, achievement))}
    ${items.filter((achievement) => achievement.kind === 'parent_awarded').map((achievement) => awardAchievementDialog(ctx, achievement, off))}
    ${items.map((achievement) => deleteDialog(ctx, { id: `ach-delete-${achievement.id}`, kind: 'achievement', itemId: achievement.id, name: ui.userText(achievement.name), title: (name) => tAch('delete_title', { name }), text: tAch('delete_text'), confirm: tAch('delete_confirm'), closeLabel: tAch('close') }))}</div>`;
  }

  // ================================================================ Settings
  const orderedBank = (values) => ({ ...Object.fromEntries(FEATURES.map((name) => [name, values[name]])), limit: values.limit, window: values.window, extra: values.extra, startDay: values.startDay });
  const orderedKid = (values) => ({ ...Object.fromEntries(FEATURES.map((name) => [name, values[name]])), limit: values.limit });

  function switchRows(prefix, values, bank) {
    return html`<div class="item-list">${FEATURES.map((name) => {
      const offForBank = Boolean(bank) && !bank[name];
      const on = !offForBank && values[name];
      const nameId = `${prefix}-${name}-name`;
      const noteId = `${prefix}-${name}-note`;
      return html`<div class="item">
        <div class="item-body"><strong id="${nameId}">${tSettings(`${name}_name`)}</strong><span id="${noteId}" class="small muted">${tSettings(`${name}_note`)}</span></div>
        <label class="choice"><input${attrs({ type: 'checkbox', role: 'switch', name: `f-${name}`, checked: on, disabled: offForBank, 'data-kept': String(values[name]), 'aria-labelledby': nameId, 'aria-describedby': noteId, 'data-input': 'cardInput' })}><span data-state>${offForBank ? tSettings('off_for_bank') : on ? tSettings('on') : tSettings('off')}</span></label>
      </div>`;
    })}</div>`;
  }

  function cardView(ctx, key, base, stateDraft) {
    const store = cardStore(ctx);
    const entry = store[key] || {};
    const baseline = entry.base || base;
    const draft = entry.draft || stateDraft || baseline;
    return { baseline, draft, submitted: Boolean(entry.submitted) || Boolean(stateDraft && ctx.state === 'settings-errors'), saved: Boolean(entry.saved) || (ctx.state === 'settings-saved' && key !== 'kid-4') };
  }

  const cardFooter = (dirty) =>
    html`<div class="cluster cluster--between"><p class="small muted" role="status" data-status>${dirty ? tSettings('unsaved_change') : tSettings('nothing_to_save')}</p>${ui.button({ type: 'submit', label: tCommon('save'), disabled: !dirty })}</div>`;

  function bankCard(ctx) {
    const state = ctx.state;
    const stateDraft = state === 'settings-dirty' ? { ...orderedBank(R.bank), limit: '60.00' } : state === 'settings-errors' ? { ...orderedBank(R.bank), limit: '-', window: '0', extra: '0', startDay: '31' } : null;
    const view = cardView(ctx, 'bank', orderedBank(R.bank), stateDraft);
    const { baseline, draft, submitted } = view;
    const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
    const limit = parseMoney(draft.limit);
    const windowOk = /^\d+$/.test(draft.window.trim()) && Number(draft.window) >= 1 && Number(draft.window) <= 12;
    const extra = parseMoney(draft.extra);
    const dayOk = /^\d+$/.test(draft.startDay.trim()) && Number(draft.startDay) >= 1 && Number(draft.startDay) <= 28;
    const err = (bad, text) => (submitted && bad ? text : undefined);
    const limitError = err(limit === null, tSettings('amount_error'));
    const windowError = err(!windowOk, tSettings('window_error'));
    const extraError = err(extra === null || extra <= 0, tSettings('extra_error'));
    const dayError = err(!dayOk, tSettings('start_day_error'));
    const field = (name, label, hint, error, control) => ui.field({ id: `bank-${name}`, label, hint, error, control });
    return ui.card({
      cls: 'b-12',
      region: true,
      title: tSettings('bank_heading'),
      sub: tSettings('bank_note'),
      body: html`<form class="form" data-action="saveCard" data-key="bank" data-base="${JSON.stringify(baseline)}" novalidate>
        <div class="controls">
          ${switchRows('bank', draft)}
          <div class="form">
            ${field('limit', tSettings('default_limit_label'), draft.limit && limit === 0 ? tSettings('zero_limit') : tSettings('default_limit_hint'), limitError, ui.moneyInput({ id: 'bank-limit', name: 'limit', value: draft.limit, invalid: Boolean(limitError), action: 'cardInput' }))}
            ${field('window', tSettings('window_label'), tSettings('window_hint'), windowError, ui.numberInput({ id: 'bank-window', name: 'window', value: draft.window, min: 1, max: 12, invalid: Boolean(windowError), action: 'cardInput' }))}
            ${field('extra', tSettings('extra_label'), tSettings('extra_hint'), extraError, ui.moneyInput({ id: 'bank-extra', name: 'extra', value: draft.extra, invalid: Boolean(extraError), action: 'cardInput' }))}
            ${field('startDay', tSettings('start_day_label'), tSettings('start_day_hint'), dayError, ui.numberInput({ id: 'bank-startDay', name: 'startDay', value: draft.startDay, min: 1, max: 28, invalid: Boolean(dayError), action: 'cardInput' }))}
          </div>
        </div>
        ${cardFooter(dirty)}
        ${view.saved ? ui.notice({ tone: 'success', body: tSettings('bank_saved') }) : ''}
      </form>`,
    });
  }

  function kidCard(ctx, kid) {
    if (!kid.active) {
      return ui.card({
        cls: 'b-6',
        level: 3,
        title: ui.userText(kid.name),
        head: ui.tag({ label: tSettings('inactive') }),
        body: html`<div class="stack"><p class="secondary">${tSettings('inactive_kid')}</p><p class="secondary">${tSettings('inactive_switches')}</p></div>`,
      });
    }
    const key = `kid-${kid.id}`;
    const stateDraft = ctx.state === 'settings-dirty' && kid.id === 3 ? { ...orderedKid(R.kidSettings[3]), limit: '70.00' } : null;
    const view = cardView(ctx, key, orderedKid(R.kidSettings[kid.id]), stateDraft);
    const { baseline, draft, submitted } = view;
    const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
    const limit = parseMoney(draft.limit);
    const limitError = submitted && limit === null ? tSettings('amount_error') : undefined;
    return ui.card({
      cls: 'b-6',
      level: 3,
      title: ui.userText(kid.name),
      body: html`<form class="form" data-action="saveCard" data-key="${key}" data-name="${kid.name}" data-base="${JSON.stringify(baseline)}" novalidate>
        ${switchRows(key, draft, bankBase(ctx))}
        ${ui.field({ id: `${key}-limit`, label: tSettings('limit_label'), hint: limit === 0 ? tSettings('zero_limit') : undefined, error: limitError, control: ui.moneyInput({ id: `${key}-limit`, name: 'limit', value: draft.limit, invalid: Boolean(limitError), action: 'cardInput' }) })}
        ${cardFooter(dirty)}
        ${view.saved ? ui.notice({ tone: 'success', body: tSettings('kid_saved', { name: ui.userText(kid.name) }) }) : ''}
      </form>`,
    });
  }

  function settingsTab(ctx) {
    return html`<div class="bento">${bankCard(ctx)}
      <section class="section b-12" aria-labelledby="settings-kids-heading"><div class="section-head"><h2 id="settings-kids-heading">${tSettings('kids_heading')}</h2></div></section>
      ${R.kids.map((kid) => kidCard(ctx, kid))}</div>`;
  }

  // ================================================================ the screen
  const state = (id, he, en) => ({ id, label: { he, en } });
  const LOADING = state('loading', 'טוען', 'Loading');
  const ERROR = state('error', 'שגיאת טעינה', 'Load error');
  const TAB_ERROR = { awards: () => tAwards('waiting_title'), streaks: () => tStreaks('load_error'), challenges: () => tChallenges('load_error'), achievements: () => tAch('title'), settings: () => tSettings('load_error') };
  const TAB_RENDER = { awards: awardsTab, streaks: streaksTab, challenges: challengesTab, achievements: achievementsTab, settings: settingsTab };

  const readForm = (form) => {
    const values = {};
    FEATURES.forEach((name) => {
      const input = form.elements[`f-${name}`];
      values[name] = input.disabled ? input.dataset.kept === 'true' : input.checked;
    });
    ['limit', 'window', 'extra', 'startDay'].forEach((name) => {
      if (form.elements[name]) values[name] = form.elements[name].value;
    });
    return values;
  };

  function refreshPeriod(dialog) {
    const form = dialog.querySelector('form');
    const kind = form.elements.kind.value;
    const note = periodNote(form.elements.starts.value, form.elements.ends.value, kind);
    dialog.querySelector('[data-period-note]').innerHTML = FB.toHtml(note.notice);
    const field = form.elements.ends.closest('.field');
    const existing = field.querySelector('.error');
    if (existing) existing.remove();
    field.classList.toggle('field--invalid', Boolean(note.error));
    if (note.error) field.insertAdjacentHTML('beforeend', `<span class="error" data-month-error>${FB.toHtml(ui.icon('error'))}${FB.toHtml(note.error)}</span>`);
  }

  function refreshPreview(dialog) {
    const form = dialog.querySelector('form');
    const kind = form.elements.kind.value;
    const bonus = parseMoney(form.elements.bonus.value);
    const target = kind === 'interest_total' ? parseMoney(form.elements.amount.value) || 0 : form.elements[`count_${kind}`] ? Number(form.elements[`count_${kind}`].value) || 0 : 0;
    dialog.querySelector('[data-preview]').innerHTML = FB.toHtml(achievementPreview({ name: form.elements.name.value, description: form.elements.description.value, icon: form.elements.icon.value, kind, target, bonus: bonus || 0 }));
  }

  const showKindGroups = (form, kind) => form.querySelectorAll('[data-for]').forEach((node) => { node.hidden = !node.dataset.for.split(' ').includes(kind); });

  registerScreen({
    id: 'parent-rewards',
    route: '/parent/rewards',
    role: 'parent',
    title: { he: 'פרסים', en: 'Rewards' },
    states: [
      state('awards-empty', 'בונוסים: ריק', 'Waiting: empty'),
      state('awards-approve', 'אישור בונוס', 'Approve dialog'),
      state('awards-approve-plan', 'אישור: בחירת תוכנית', 'Approve: plan select'),
      state('awards-approve-plan-missing', 'אישור: חסרה תוכנית', 'Approve: plan missing'),
      state('awards-approve-no-plans', 'אישור: אין תוכנית פעילה', 'Approve: no active plan'),
      state('awards-decline', 'דחיית בונוס', 'Decline confirm'),
      state('awards-elsewhere', 'הורה אחר החליט', 'Decided elsewhere'),
      state('streaks-empty', 'רצפים: ריק', 'Streaks: empty'),
      state('streaks-off', 'רצפים: כבויים', 'Streaks: off'),
      state('streaks-new', 'כלל רצף חדש', 'New streak rule'),
      state('streaks-new-errors', 'כלל חדש: שגיאות', 'New rule: errors'),
      state('streaks-new-low', 'כלל חדש: סכום נמוך', 'New rule: amount too low'),
      state('streaks-edit', 'עריכת כלל', 'Edit rule'),
      state('streaks-edit-restart', 'עריכה: איפוס התקדמות', 'Edit: restart warning'),
      state('streaks-delete', 'מחיקת כלל', 'Delete rule'),
      state('challenges-empty', 'אתגרים: ריק', 'Challenges: empty'),
      state('challenges-off', 'אתגרים: כבויים', 'Challenges: off'),
      state('challenges-new', 'אתגר חדש', 'New challenge'),
      state('challenges-new-errors', 'אתגר חדש: שגיאות', 'New challenge: errors'),
      state('challenges-new-requests', 'אתגר: בקשה בזמן', 'Challenge: on-time requests'),
      state('challenges-no-month', 'אתגר: אין חודש מלא', 'Challenge: no full month'),
      state('challenges-edit-locked', 'עריכה: תנאים נעולים', 'Edit: terms locked'),
      state('challenges-mark', 'סימון כבוצע', 'Mark done'),
      state('challenges-delete', 'מחיקת אתגר', 'Delete challenge'),
      state('achievements-empty', 'הישגים: ריק', 'Achievements: empty'),
      state('achievements-off', 'הישגים: כבויים', 'Achievements: off'),
      state('achievements-new', 'הישג חדש', 'New achievement'),
      state('achievements-new-errors', 'הישג חדש: שגיאות', 'New achievement: errors'),
      state('achievements-edit-locked', 'עריכה: תנאי נעול', 'Edit: condition locked'),
      state('achievements-award', 'הענקת הישג', 'Award dialog'),
      state('achievements-delete', 'מחיקת הישג', 'Delete achievement'),
      state('settings-dirty', 'הגדרות: שינוי שלא נשמר', 'Settings: unsaved change'),
      state('settings-errors', 'הגדרות: שגיאות', 'Settings: errors'),
      state('settings-saved', 'הגדרות: נשמר', 'Settings: saved'),
      LOADING,
      ERROR,
    ],
    actions: {
      tabSelect(ctx, element) {
        ctx.go(paths.parentRewards(element.value));
      },
      filterKid(ctx, element) {
        ctx.local.kidFilter = element.value;
        ctx.patch('#awards-history', historyList(ctx));
      },
      approveSubmit(ctx, form) {
        const awardId = Number(form.getAttribute('data-arg'));
        const select = form.querySelector('select');
        if (select && select.value === '') {
          ctx.set({ planMissing: { ...(ctx.local.planMissing || {}), [awardId]: true }, keepOpen: `approve-${awardId}` });
          return;
        }
        commit(ctx, { decided: { ...(ctx.local.decided || {}), [awardId]: 'paid' }, planMissing: {}, ...flash('awards', 'success', tAwards('paid_done')) }, 'awards');
      },
      declineConfirm(ctx, element) {
        const awardId = Number(element.getAttribute('data-arg'));
        commit(ctx, { decided: { ...(ctx.local.decided || {}), [awardId]: 'declined' }, ...flash('awards', 'success', tAwards('declined_done')) }, 'awards');
      },
      saveStreak(ctx) {
        commit(ctx, flash('streaks', 'success', tStreaks('saved')), 'streaks');
      },
      saveChallenge(ctx) {
        commit(ctx, flash('challenges', 'success', tChallenges('saved')), 'challenges');
      },
      saveAchievement(ctx, form) {
        commit(ctx, flash('achievements', 'success', tAch(form.closest('dialog').id === 'ach-new' ? 'saved_created' : 'saved_updated')), 'achievements');
      },
      deleteItem(ctx, element) {
        const [kind, itemId] = element.getAttribute('data-arg').split(':');
        const deleted = { ...(ctx.local.deleted || {}) };
        deleted[kind] = [...(deleted[kind] || []), Number(itemId)];
        const tab = { streak: 'streaks', challenge: 'challenges', achievement: 'achievements' }[kind];
        const text = { streak: tStreaks('deleted'), challenge: tChallenges('deleted'), achievement: tAch('saved_deleted') }[kind];
        commit(ctx, { deleted, ...flash(tab, 'success', text) }, tab);
      },
      streakEdited(ctx, element) {
        const form = element.closest('form');
        const original = JSON.parse(form.getAttribute('data-orig'));
        const now = { amount: form.elements.amount.value, months: form.elements.months.value, active: form.elements.active.checked };
        form.querySelector('[data-restart]').hidden = JSON.stringify(now) === JSON.stringify(original);
      },
      whoChanged(ctx, element) {
        element.closest('form').querySelector('[data-kids]').hidden = element.value === 'all';
      },
      challengeKind(ctx, element) {
        const dialog = element.closest('dialog');
        showKindGroups(dialog.querySelector('form'), element.value);
        refreshPeriod(dialog);
      },
      challengeDates(ctx, element) {
        refreshPeriod(element.closest('dialog'));
      },
      challengeBonus(ctx, element) {
        const form = element.closest('form');
        form.querySelector('[data-bonus-plan]').hidden = parseMoney(element.value) === 0;
      },
      markKid(ctx, element) {
        const [challengeId, kidId] = element.getAttribute('data-arg').split(':');
        const dialogId = `challenge-mark-${challengeId}`;
        ctx.set({
          marked: { ...(ctx.local.marked || {}), [`${challengeId}:${kidId}`]: data().today },
          markOutcome: { dialog: dialogId, text: tChallenges('mark_success', { name: ui.userText(kidName(Number(kidId))) }) },
          keepOpen: dialogId,
        });
      },
      awardKid(ctx, element) {
        const [achievementId, kidId] = element.getAttribute('data-arg').split(':');
        const dialogId = `ach-award-${achievementId}`;
        ctx.set({
          granted: { ...(ctx.local.granted || {}), [`${achievementId}:${kidId}`]: data().today },
          awardOutcome: { dialog: dialogId, text: tAch('award_done', { kid: ui.userText(kidName(Number(kidId))) }) },
          keepOpen: dialogId,
        });
      },
      achKind(ctx, element) {
        const dialog = element.closest('dialog');
        showKindGroups(dialog.querySelector('form'), element.value);
        refreshPreview(dialog);
      },
      achChanged(ctx, element) {
        refreshPreview(element.closest('dialog'));
      },
      cardInput(ctx, element) {
        const form = element.closest('form');
        if (element.type === 'checkbox') element.parentElement.querySelector('[data-state]').textContent = plain(element.checked ? tSettings('on') : tSettings('off'));
        const notice = form.querySelector('.notice');
        if (notice) notice.remove();
        const key = form.getAttribute('data-key');
        const values = key === 'bank' ? orderedBank(readForm(form)) : orderedKid(readForm(form));
        const dirty = JSON.stringify(values) !== form.getAttribute('data-base');
        form.querySelector('[data-status]').textContent = plain(dirty ? tSettings('unsaved_change') : tSettings('nothing_to_save'));
        form.querySelector('button[type="submit"]').disabled = !dirty;
      },
      saveCard(ctx, form) {
        const key = form.getAttribute('data-key');
        const values = key === 'bank' ? orderedBank(readForm(form)) : orderedKid(readForm(form));
        const limit = parseMoney(values.limit);
        const valid =
          limit !== null &&
          (key !== 'bank' ||
            (/^\d+$/.test(values.window.trim()) && Number(values.window) >= 1 && Number(values.window) <= 12 && parseMoney(values.extra) > 0 && /^\d+$/.test(values.startDay.trim()) && Number(values.startDay) >= 1 && Number(values.startDay) <= 28));
        const store = cardStore(ctx);
        if (!valid) {
          store[key] = { ...(store[key] || {}), draft: values, submitted: true };
          ctx.set({});
          return;
        }
        store[key] = { base: values, saved: true };
        commit(ctx, {}, 'settings');
      },
    },
    mount(ctx, root) {
      activeContext = ctx;
      root.querySelectorAll('dialog').forEach((dialog) => {
        dialog.addEventListener('close', () => {
          if (ctx.local.keepOpen === dialog.id) delete ctx.local.keepOpen;
        });
      });
      root.querySelectorAll('[data-rewards] .tabs a').forEach((link) => {
        link.addEventListener('click', (event) => {
          if (window.location.hash === link.getAttribute('href')) {
            event.preventDefault();
            ctx.go(link.getAttribute('href').slice(1));
          }
        });
      });
    },
    render(ctx) {
      const tab = currentTab(ctx);
      let body;
      if (ctx.state === 'loading') body = ui.loadingState();
      else if (ctx.state === 'error') body = ui.errorState({ title: TAB_ERROR[tab](), detail: tErrors('network') });
      else body = TAB_RENDER[tab](ctx);
      return ui.page({ title: tRewards('title'), body: html`<div data-rewards>${tabControls(ctx, tab, ctx.state === 'loading' || ctx.state === 'error' ? 0 : waitingAwards(ctx).length)}${body}</div>` });
    },
  });
})();
