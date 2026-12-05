/*
  Widgets shared by more than one screen, built from FB.ui: the rewards pieces (web/src/rewards), the waiting
  requests with their decline dialogs (parent-requests), the frame of every money form (money-forms) and the
  plan's terms and entry cells. They are on FB.widgets. Copy is verbatim from the features' messages.ts.
*/
(function () {
  'use strict';
  const { ui, html, f, cx } = FB;
  const tCommon = FB.cat.common;
  const tEntries = FB.cat.entries;
  const tTerms = FB.cat.terms;
  const tRewards = FB.cat.rewards;
  const W = {};
  FB.widgets = W;

  // ---------------------------------------------------------------- errors (lib/i18n/errors.ts, the codes the mockup shows)
  FB.cat.errors = FB.messages({
    he: {
      cap_exceeded: 'ההפקדה גדולה מהתקרה שמותרת בתוכנית.',
      request_not_pending: 'הבקשה להפקדה כבר לא ממתינה. כדאי לרענן ולבדוק מה קרה איתה.',
      network: 'אין תשובה מהשרת. כדאי לבדוק את החיבור ולנסות שוב.',
    },
    en: {
      cap_exceeded: 'The deposit is more than this plan allows.',
      request_not_pending: 'This deposit request is no longer waiting. Refresh to see what happened to it.',
      network: 'There was no answer from the server. Check your connection and try again.',
    },
  });

  // ---------------------------------------------------------------- rewards
  /** One streak: name, month marks and where it stands. compact drops the bonus line (the Home strip). */
  W.streak = (streak, opts) => {
    const compact = Boolean(opts && opts.compact);
    const finished = !streak.repeats && streak.completions > 0;
    const share = streak.amount_agorot > 0 ? Math.min(streak.month_so_far_agorot / streak.amount_agorot, 1) : 0;
    const counts = streak.needed_agorot <= 0;
    const body = finished
      ? html`<p>${tRewards('streak_done')}</p>`
      : html`${ui.streakMarks({ months: streak.months, run: streak.run, current: { share, counts } })}
          <p>${tRewards('streak_sentence', { run: streak.run, months: tRewards('months_count', { count: streak.months }), amount: ui.money(streak.amount_agorot) })}</p>
          <p class="small muted"><span>${tRewards('streak_so_far', { soFar: ui.money(streak.month_so_far_agorot) })}</span> <span>${
            counts ? tRewards('streak_counts') : tRewards(streak.run === 0 ? 'streak_needed_first' : 'streak_needed', { needed: ui.money(streak.needed_agorot) })
          }</span></p>`;
    const pays =
      !compact && (streak.bonus_agorot > 0 || streak.completions > 0)
        ? html`<div class="cluster cluster--between small">${streak.bonus_agorot > 0 ? html`<span>${tRewards('streak_pays', { bonus: ui.money(streak.bonus_agorot) })}</span>` : ''}${streak.completions > 0 ? html`<span class="muted">${tRewards('streak_completed', { count: streak.completions })}</span>` : ''}</div>`
        : '';
    const inner = html`<h3>${ui.userText(streak.name)}</h3>${body}${pays}`;
    return compact ? html`<div class="stack stack--tight" role="article">${inner}</div>` : ui.card({ role: 'article', body: inner });
  };

  /** An open challenge: name, days left, description, progress and what completing it pays. */
  W.challenge = (challenge, opts) => {
    const hasTarget = challenge.target_agorot > 0;
    const until = tRewards('challenge_until', { date: ui.num(f.date(challenge.ends_on)) });
    const progressText =
      challenge.kind === 'requests_every_month'
        ? tRewards('challenge_months_progress_of', { count: challenge.target_agorot, current: challenge.current_agorot, target: challenge.target_agorot })
        : tRewards('challenge_progress_of', { current: ui.money(challenge.current_agorot), target: ui.money(challenge.target_agorot) });
    const inner = html`<div class="card-head"><h3>${ui.userText(challenge.name)}</h3>${ui.tag({
        icon: 'clock',
        label: challenge.days_left <= 0 ? tRewards('challenge_last_day') : tRewards('challenge_days_left', { count: challenge.days_left }),
      })}</div>
      ${challenge.description ? html`<p class="small">${ui.userText(challenge.description)}</p>` : ''}
      ${hasTarget ? html`<div class="progress">${ui.progress({ value: challenge.current_agorot, max: challenge.target_agorot, label: tRewards('challenge_progress') })}<div class="progress-line"><span>${progressText}</span><span class="muted">${until}</span></div></div>` : ''}
      <p class="small muted">${hasTarget ? '' : html`${until}. `}${challenge.kind === 'parent_decides' ? html`${tRewards('challenge_parent_marks')}. ` : ''}${
        challenge.bonus_agorot > 0 ? tRewards('challenge_bonus', { bonus: ui.money(challenge.bonus_agorot) }) : tRewards('challenge_no_money')
      }</p>`;
    return opts && opts.bare ? html`<div class="stack stack--tight" role="article">${inner}</div>` : ui.card({ role: 'article', body: inner });
  };

  /** A challenge that ended: name, date, bonus and whether it was completed. */
  W.challengeFinished = (challenge) => {
    const completed = challenge.outcome === 'completed';
    return html`<div class="item" role="article"><div class="item-body"><h3>${ui.userText(challenge.name)}</h3><span class="small muted">${ui.num(f.date(challenge.ended_on))}${
      challenge.bonus_agorot > 0 ? html` · ${ui.money(challenge.bonus_agorot)}` : ''
    }</span></div>${ui.tag({ tone: completed ? 'positive' : 'neutral', icon: completed ? 'check' : undefined, label: tRewards(completed ? 'challenge_completed' : 'challenge_not_completed') })}</div>`;
  };

  const BONUS_TONE = { paid: 'positive', waiting: 'warning', declined: 'neutral' };
  /** The state of a reward's bonus in words; nothing when there is no bonus. */
  W.bonusStatus = (status, reversed) => {
    if (!status || status === 'none') return '';
    if (reversed) return ui.tag({ label: tRewards('bonus_reversed') });
    return ui.tag({ tone: BONUS_TONE[status], label: tRewards(`bonus_${status}`) });
  };

  /** An achievement badge: icon tile (solid when earned, dashed when not), name, description, state. */
  W.achievement = (achievement, opts) => {
    const earned = achievement.earned;
    const amount = (value) =>
      achievement.kind === 'interest_total' ? ui.money(value) : achievement.kind === 'balance_multiple' ? ui.num(f.percent(value * 100)) : ui.num(String(value));
    const showProgress = !earned && achievement.target > 0 && achievement.kind !== 'parent_awarded';
    return html`<div class="${cx('badge', earned ? '' : 'badge--open')}">
      <span class="badge-tile">${ui.icon(achievement.icon)}</span>
      <div class="badge-body">
        <strong>${ui.userText(achievement.name)}</strong>
        ${achievement.description ? html`<span class="small muted">${ui.userText(achievement.description)}</span>` : ''}
        <div class="cluster">${
          earned
            ? html`${ui.tag({ tone: 'positive', icon: 'check', label: tRewards('badge_earned') })}${achievement.earned_on ? html`<span class="small muted">${ui.num(f.date(achievement.earned_on))}</span>` : ''}`
            : ui.tag({ label: tRewards('badge_not_yet') })
        }</div>
        ${showProgress ? html`<div class="progress">${ui.progress({ value: achievement.current, max: achievement.target, label: tRewards('badge_progress') })}<div class="progress-line"><span>${tRewards('badge_progress_of', { current: amount(achievement.current), target: amount(achievement.target) })}</span>${achievement.kind !== 'balance_multiple' ? html`<span class="muted">${ui.num(f.percent(Math.round((achievement.current / achievement.target) * 10000)))}</span>` : ''}</div></div>` : ''}
        ${earned && achievement.bonus_agorot > 0 ? html`<div class="cluster small"><span>${tRewards('badge_bonus')} ${ui.money(achievement.bonus_agorot)}</span>${W.bonusStatus(opts && opts.bonusStatus)}</div>` : ''}
      </div>
    </div>`;
  };

  // ---------------------------------------------------------------- plan terms and entries
  const SOURCES = [
    ['accepts_pocket_money', 'source_pocket_money'],
    ['accepts_external', 'source_external'],
    ['accepts_rollover', 'source_rollover'],
  ];
  /** The parts of a plan's terms that the kid's and the parent's plan screens word the same way. */
  W.planTerms = (plan, rateBonusText) => {
    const today = FB.data.today;
    const bonusRunning = plan.bonus_months > 0 && plan.bonus_rate_bp !== plan.base_rate_bp && today < plan.bonus_until;
    return {
      rate: bonusRunning ? rateBonusText : tTerms('sentence_flat_rate', { rate: ui.num(f.percent(plan.base_rate_bp)) }),
      accepts: f.list(SOURCES.filter(([field]) => plan[field]).map(([, key]) => tEntries(key).s.replace(/&#39;/g, "'"))),
      withdrawal:
        plan.withdrawal_rule === 'locked'
          ? tTerms('sentence_locked_until', { date: ui.num(f.date(plan.matures_on)) })
          : plan.withdrawal_rule === 'penalty'
            ? tTerms('sentence_penalty', { count: plan.penalty_months })
            : tTerms('sentence_rule_free'),
      tax: plan.tax_rate_bp > 0 ? tTerms('sentence_tax', { rate: ui.num(f.percent(plan.tax_rate_bp)) }) : tTerms('sentence_no_tax'),
      caps: [
        ...(plan.monthly_cap_agorot !== null ? [{ term: tTerms('label_monthly_cap_agorot'), description: ui.money(plan.monthly_cap_agorot) }] : []),
        ...(plan.total_cap_agorot !== null ? [{ term: tTerms('label_total_cap_agorot'), description: ui.money(plan.total_cap_agorot) }] : []),
      ],
    };
  };

  const isStruck = (entry) => entry.reversed || entry.kind === 'reversal';
  /** Strikes through the content of an entry that was reversed (the "Reversed" tag says it in words too). */
  W.struck = (entry, content) => (isStruck(entry) ? html`<s class="struck">${content}</s>` : content);
  /** The Kind cell of an entries list: kind, source, and the Reversed / Tax waived tags. */
  W.entryKind = (entry) =>
    html`${W.struck(entry, html`${tEntries(`kind_${entry.kind}`)}${entry.kind === 'deposit' && entry.source ? html`<span class="muted"> · ${tEntries(`source_${entry.source}`)}</span>` : ''}`)}${
      isStruck(entry) || entry.tax_waived
        ? html`<span class="cell-tags">${isStruck(entry) ? ui.tag({ label: tEntries('reversed') }) : ''}${entry.tax_waived ? ui.tag({ tone: 'accent', label: tEntries('tax_waived') }) : ''}</span>`
        : ''
    }`;
  /** Date, Kind, Amount and Note: the four columns both plan screens start their entries list with. */
  W.entryColumns = (t) => [
    { key: 'date', header: t('col_date'), cell: (entry) => W.struck(entry, ui.num(f.date(entry.effective_date))) },
    { key: 'kind', header: t('col_kind'), primary: true, cell: W.entryKind },
    { key: 'amount', header: t('col_amount'), align: 'end', cell: (entry) => W.struck(entry, ui.money(entry.amount_agorot, { signed: true })) },
    { key: 'note', header: t('col_note'), cell: (entry) => (entry.note ? W.struck(entry, ui.userText(entry.note)) : '') },
  ];

  // ---------------------------------------------------------------- waiting requests (parent)
  const tRequests = FB.messages({
    he: {
      col_kid: 'ילד',
      col_plan: 'תוכנית',
      col_amount: 'סכום',
      col_source: 'מקור',
      col_note: 'הערה',
      col_age: 'מתי',
      actions_header: 'פעולות',
      age_today: 'היום',
      age_days: { one: 'לפני יום', two: 'לפני יומיים', other: 'לפני {count} ימים' },
      approve_by: 'לאשר עד ה־{day} כדי שתיחשב ל־{month}',
      approve: 'אישור',
      decline: 'דחייה',
      approve_label: 'אישור הבקשה של {kid} על {amount}',
      decline_label: 'דחיית הבקשה של {kid} על {amount}',
      list_error: 'לא הצלחנו לטעון את הבקשות.',
      handled_notice: 'הבקשה כבר טופלה, והרשימה רועננה.',
      decline_title: 'דחיית בקשה',
      decline_close: 'סגירה',
      decline_summary: '{kid} ביקש/ה {amount} לתוכנית {plan}.',
      decline_reason: 'סיבה (לא חובה)',
      decline_reason_hint: 'הילד רואה את זה.',
      decline_confirm: 'דחייה',
      decline_sending: 'דוחים…',
      declined_notice: 'הבקשה נדחתה.',
    },
    en: {
      col_kid: 'Kid',
      col_plan: 'Plan',
      col_amount: 'Amount',
      col_source: 'Source',
      col_note: 'Note',
      col_age: 'Asked',
      actions_header: 'Actions',
      age_today: 'today',
      age_days: { one: '{count} day ago', other: '{count} days ago' },
      approve_by: 'approve by the {day} so it counts for {month}',
      approve: 'Approve',
      decline: 'Decline',
      approve_label: 'Approve the request of {kid} for {amount}',
      decline_label: 'Decline the request of {kid} for {amount}',
      list_error: 'The requests could not be loaded.',
      handled_notice: 'That request was already handled, and the list is refreshed.',
      decline_title: 'Decline a request',
      decline_close: 'Close',
      decline_summary: '{kid} asked for {amount} in {plan}.',
      decline_reason: 'Reason (optional)',
      decline_reason_hint: 'The kid sees this.',
      decline_confirm: 'Decline',
      decline_sending: 'Declining…',
      declined_notice: 'The request is declined.',
    },
  });
  W.tRequests = tRequests;

  /**
   * The waiting requests with Approve (a link to the approve screen) and Decline (a dialog), for the overview
   * (showWho: true) and for one plan. The host screen needs an action named `declineAction` that takes the
   * request id from data-arg; openDecline is the id of a request whose dialog starts open (a viewer state).
   */
  W.requestRows = ({ requests, showWho, caption, backTo, declineAction, openDecline }) => {
    const columns = [
      ...(showWho
        ? [
            { key: 'kid', header: tRequests('col_kid'), primary: true, cell: (request) => ui.userText(request.kid_name) },
            { key: 'plan', header: tRequests('col_plan'), cell: (request) => ui.link({ to: FB.paths.parentPlan(request.plan_id), cls: 'cell-link', label: ui.userText(request.plan_name) }) },
          ]
        : []),
      { key: 'amount', header: tRequests('col_amount'), primary: !showWho, cell: (request) => ui.money(request.amount_agorot) },
      { key: 'source', header: tRequests('col_source'), cell: (request) => tEntries(`source_${request.source}`) },
      { key: 'note', header: tRequests('col_note'), cell: (request) => (request.note ? ui.userText(request.note) : '') },
      {
        key: 'age',
        header: tRequests('col_age'),
        cell: (request) =>
          html`${request.age_days === 0 ? tRequests('age_today') : tRequests('age_days', { count: request.age_days })}${
            request.approve_by
              ? html`<span class="cell-sub">${tRequests('approve_by', { day: ui.num(String(Number(request.approve_by.slice(8, 10)))), month: html`<bdi>${f.monthName(request.approve_by, false)}</bdi>` })}</span>`
              : ''
          }`,
      },
    ];
    const names = (request) => ({ kid: request.kid_name, amount: f.money(request.amount_agorot) });
    const list = ui.dataList({
      caption,
      columns,
      rows: requests,
      actionsHeader: tRequests('actions_header'),
      rowAction: (request) =>
        html`${ui.linkButton({ to: FB.paths.parentRequestApprove(request.id, backTo), label: tRequests('approve'), ariaLabel: tRequests('approve_label', names(request)) })}${ui.button({
          variant: 'secondary',
          label: tRequests('decline'),
          ariaLabel: tRequests('decline_label', names(request)),
          openDialog: `decline-${request.id}`,
        })}`,
    });
    const dialogs = requests.map((request) =>
      ui.dialog({
        id: `decline-${request.id}`,
        title: tRequests('decline_title'),
        closeLabel: tRequests('decline_close'),
        open: openDecline === request.id,
        body: html`<p>${tRequests('decline_summary', { kid: ui.userText(request.kid_name), amount: ui.money(request.amount_agorot), plan: ui.userText(request.plan_name) })}</p>
          ${ui.field({ id: `decline-reason-${request.id}`, label: tRequests('decline_reason'), hint: tRequests('decline_reason_hint'), control: ui.textArea({ id: `decline-reason-${request.id}`, maxLength: 200 }) })}`,
        footer: html`${ui.button({ variant: 'secondary', label: tCommon('cancel'), closeDialog: true })}${ui.button({ variant: 'danger', label: tRequests('decline_confirm'), action: declineAction, arg: request.id, closeDialog: true })}`,
      }),
    );
    return html`${list}${dialogs}`;
  };

  // ---------------------------------------------------------------- money forms
  const tForm = FB.messages({
    he: {
      back_to_plan: 'חזרה לתוכנית',
      balance: 'יתרה',
      preview_title: 'מה יקרה',
      preview_refreshing: 'מרענן את התצוגה',
      preview_note: 'התצוגה המקדימה מתעדכנת אחרי כל שינוי. אי אפשר לאשר עד שהיא תואמת למה שהוקלד.',
      preview_refused: 'אי אפשר לבצע את הפעולה',
      saving: 'שומר…',
      preview_unavailable: 'אי אפשר להציג את התצוגה כרגע',
      loading: 'טוען את התוכנית…',
      note_label: 'הערה (לא חובה)',
      amount_invalid: 'צריך להקליד סכום, למשל 12.50',
      amount_zero: 'הסכום צריך להיות גדול מאפס',
      check_entries: 'לא ברור אם הבקשה נרשמה. לפני שמנסים שוב, כדאי לבדוק ברשימת התנועות של התוכנית.',
    },
    en: {
      back_to_plan: 'Back to the plan',
      balance: 'balance',
      preview_title: 'What will happen',
      preview_refreshing: 'Updating the preview',
      preview_note: 'The preview refreshes after each change. Confirm stays unavailable until it matches what you typed.',
      preview_refused: 'This cannot be recorded',
      saving: 'Saving…',
      preview_unavailable: 'The preview could not be shown right now',
      loading: 'Loading the plan…',
      note_label: 'Note (optional)',
      amount_invalid: 'Enter an amount, for example 12.50',
      amount_zero: 'The amount must be more than zero',
      check_entries: 'It is not certain whether the request was recorded. Before trying again, check the plan’s entries list.',
    },
  });
  W.tForm = tForm;

  /** Typed text to agorot ("12.50" → 1250); null when it is not a clean amount. */
  W.parseMoney = (text) => {
    const clean = String(text).replace(/[₪\s,]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
    const [whole, fraction = ''] = clean.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  };

  /**
   * "What will happen": the figures of the dry run.
   * rows: [{ label, value, hint?, emphasis? }]; status: 'idle' | 'ready' | 'loading' | 'error';
   * error: { message, retry?: true } replaces the figures with the refusal.
   */
  W.previewPanel = ({ rows, status, emptyText, title, extraNote, error }) => {
    const refused = status === 'error' && error;
    const loading = status === 'loading';
    const figures = ui.defList({
      items: (rows || []).map((row) => ({ term: row.label, hint: row.hint, description: row.value, total: row.emphasis })),
    });
    return html`<section class="${cx('preview', loading ? 'preview--stale' : '')}" aria-live="polite" aria-busy="${loading}">
      <h2>${title || tForm('preview_title')}</h2>
      ${loading ? html`<span class="small" role="status">${tForm('preview_refreshing')}</span>` : ''}
      ${
        refused
          ? ui.notice({
              tone: 'error',
              title: tForm(error.retry ? 'preview_unavailable' : 'preview_refused'),
              body: html`${error.message}${error.retry ? html`<div>${ui.button({ variant: 'secondary', label: tCommon('retry'), action: 'fb:retry' })}</div>` : ''}`,
            })
          : !rows || rows.length === 0
            ? html`<p>${emptyText}</p>`
            : figures
      }
      ${extraNote && !refused ? html`<p>${extraNote}</p>` : ''}
      <p class="preview-note">${tForm('preview_note')}</p>
    </section>`;
  };

  /**
   * The frame of every money form: back link, title, the "plan · kid · balance" line, inputs beside the
   * preview, and the confirm bar (fixed on phones). Register the screen with formPage: true.
   * preview is the HTML of W.previewPanel; it sits in #form-preview so an input action can ctx.patch it.
   * confirm: { label, disabled } plus either go + flash (the path the app returns to and its notice, as plain
   * text) or action (a screen action that calls ctx.go itself, for a notice that names what was typed).
   */
  W.moneyForm = ({ title, plan, cancelTo, backLabel, inputs, preview, confirm, commitError }) => {
    const summary = FB.data.summary(plan.id);
    const kid = FB.data.user(plan.kid_id);
    return ui.page({
      title,
      back: { to: cancelTo, label: backLabel || tForm('back_to_plan') },
      body: html`<p class="page-context">${ui.userText(plan.name)} · ${kid ? html`${ui.userText(kid.display_name)} · ` : ''}${tForm('balance')} ${ui.money(summary.balance_agorot)}</p>
        <form class="form" novalidate${FB.attrs({ 'data-action': confirm.action, 'data-go': confirm.go, 'data-flash': confirm.flash })}>
          <div class="form-layout">
            <fieldset class="form-inputs">${inputs}</fieldset>
            <div id="form-preview">${preview}</div>
          </div>
          ${commitError ? ui.notice({ tone: 'error', body: commitError }) : ''}
          ${ui.confirmBar(html`${ui.linkButton({ to: cancelTo, variant: 'secondary', label: tCommon('cancel') })}${ui.button({ type: 'submit', id: 'form-confirm', label: confirm.label, disabled: confirm.disabled })}`)}
        </form>`,
    });
  };

  /** The amount field of a money form. */
  W.amountField = ({ label, hint, error, value, action, id }) =>
    ui.field({ id: id || 'amount', label, hint, error, control: ui.moneyInput({ id: id || 'amount', name: 'amount', value, action, invalid: Boolean(error) }) });
  /** "Note (optional)". */
  W.noteField = ({ label, value, action } = {}) =>
    ui.field({ id: 'note', label: label || tForm('note_label'), control: ui.textInput({ id: 'note', name: 'note', value, maxLength: 500, action }) });
})();
