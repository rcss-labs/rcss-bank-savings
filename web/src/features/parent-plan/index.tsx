import { useEffect, useId, useMemo, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { GrowthChart } from '@/charts';
import {
  type Entry,
  getPlan,
  getSeries,
  getSummary,
  listEntries,
  listUsers,
  type Plan,
  type PlanSummary,
  type Series,
  type Source,
  type User,
  updatePlan,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { orderEntries } from '@/lib/entries/entryOrder';
import { amountText, type Formatter, parseMoney, useFormat } from '@/lib/format';
import {
  common,
  entries as entriesCatalog,
  entryKindKey,
  errorMessage,
  errors,
  LOCALE,
  sourceKey,
  terms as termsCatalog,
  useLanguage,
  useT,
} from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  Card,
  type Column,
  DataList,
  DefinitionList,
  Dialog,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Money,
  MoneyInput,
  Notice,
  Page,
  Tag,
  type TagTone,
  TextInput,
  UserText,
} from '@/ui';
import NotFound from '../not-found';
import { parentPlanMessages } from './messages';
import styles from './ParentPlan.module.css';

const STATUS_TONE: Record<Plan['status'], TagTone> = {
  active: 'positive',
  matured: 'warning',
  closed: 'neutral',
};
const SOURCES: { accepted: keyof Plan; source: Source }[] = [
  { accepted: 'accepts_pocket_money', source: 'pocket_money' },
  { accepted: 'accepts_external', source: 'external' },
  { accepted: 'accepts_rollover', source: 'rollover' },
];

/** Entries a parent may reverse: a deposit that is not a rollover, a bonus, a withdrawal or a payout. */
export function canReverse(entry: Entry): boolean {
  if (entry.reversed) return false;
  if (entry.kind === 'deposit') return entry.source !== 'rollover';
  return entry.kind === 'bonus' || entry.kind === 'withdrawal' || entry.kind === 'payout';
}

type Loaded = { plan: Plan; summary: PlanSummary; series: Series; entries: Entry[]; users: User[] };

export default function ParentPlan() {
  const planId = Number(useParams().planId);
  const t = useT(parentPlanMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const state = useLoad(
    async (signal): Promise<Loaded> => {
      const [plan, summary, series, entries, users] = await Promise.all([
        getPlan(planId, signal),
        getSummary(planId, signal),
        getSeries(planId, signal),
        listEntries(planId, signal),
        listUsers(signal),
      ]);
      return { plan, summary, series, entries, users };
    },
    [planId],
  );

  if (state.status === 'error' && state.error) {
    if (state.error.code === 'not_found') return <NotFound />;
    return (
      <Page title={t('title')} back={{ to: paths.parentOverview(), label: t('back_overview') }}>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, state.error)}
          onRetry={state.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (!state.data) {
    return (
      <Page title={t('title')} back={{ to: paths.parentOverview(), label: t('back_overview') }}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  return <PlanView key={planId} {...state.data} />;
}

function PlanView({ plan: loadedPlan, summary, series, entries, users }: Loaded) {
  const t = useT(parentPlanMessages);
  const entriesHeadingId = useId();
  const [savePending, setSavePending] = useState(false);
  const f = useFormat();
  // A rename answers with the new plan; show it without loading everything again.
  const [saved, setSaved] = useState<Plan | null>(null);
  const [renaming, setRenaming] = useState(false);
  const plan = saved ?? loadedPlan;
  const kid = users.find((user) => user.id === plan.kid_id);
  const kidName = kid?.display_name ?? '';
  const open = plan.status === 'active';
  const hasCaps =
    summary.monthly_cap_remaining_agorot !== null || summary.total_cap_remaining_agorot !== null;

  return (
    <Page
      title={plan.name}
      titleIsUserText
      back={
        kid
          ? { to: paths.parentKid(plan.kid_id), label: t('back_kid', { name: isolate(kidName) }) }
          : { to: paths.parentOverview(), label: t('back_overview') }
      }
    >
      <div className={styles.tags}>
        {kid ? (
          <AppLink to={paths.parentKid(plan.kid_id)} className={styles.kidLink}>
            {t('kid_link', { name: isolate(kidName) })}
          </AppLink>
        ) : null}
        <Tag tone={STATUS_TONE[plan.status]}>{t(`status_${plan.status}`)}</Tag>
      </div>

      <div className={styles.layout}>
        <Card>
          <h2 className={styles.heading}>{t('summary_title')}</h2>
          <div className={styles.stats}>
            <Stat label={t('balance')} agorot={summary.balance_agorot} f={f} large />
            <Stat label={t('deposits_total')} agorot={summary.deposits_total_agorot} f={f} />
            <Stat label={t('profit')} agorot={summary.profit_agorot} f={f} />
            <Stat label={t('interest_earned')} agorot={summary.interest_earned_agorot} f={f} />
            {summary.bonuses_earned_agorot > 0 ? (
              <Stat label={t('bonuses_earned')} agorot={summary.bonuses_earned_agorot} f={f} />
            ) : null}
            {plan.status !== 'closed' ? (
              <Stat label={t('net_if_ended')} agorot={summary.net_if_ended_today_agorot} f={f} />
            ) : null}
          </div>
          {hasCaps ? (
            <DefinitionList
              className={styles.caps}
              items={[
                ...(summary.monthly_cap_remaining_agorot !== null
                  ? [
                      {
                        term: t('monthly_cap_left'),
                        description: (
                          <Money
                            agorot={summary.monthly_cap_remaining_agorot}
                            format={f.money}
                            tone="plain"
                          />
                        ),
                      },
                    ]
                  : []),
                ...(summary.total_cap_remaining_agorot !== null
                  ? [
                      {
                        term: t('total_cap_left'),
                        description: (
                          <Money agorot={summary.total_cap_remaining_agorot} format={f.money} tone="plain" />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </Card>

        <Card>
          <h2 className={styles.heading}>{t('terms_title')}</h2>
          <DefinitionList items={useTermItems(plan, summary, f)} />
        </Card>

        <Card className={styles.wide}>
          <h2 className={styles.heading}>{t('chart_title')}</h2>
          <GrowthChart
            history={series.history}
            projection={open ? series.projection : []}
            goal={plan.goal_amount_agorot ?? undefined}
            maturesOn={plan.matures_on}
          />
        </Card>

        <Card className={styles.wide}>
          <h2 className={styles.heading}>{t('actions_title')}</h2>
          <Actions plan={plan} summary={summary} onRename={() => setRenaming(true)} f={f} />
        </Card>

        <div className={styles.wide}>
          <Slot name="parent-plan-requests" props={{ plan, summary }} />
        </div>

        <section className={styles.wide} aria-labelledby={entriesHeadingId}>
          <h2 id={entriesHeadingId} className={styles.heading}>
            {t('entries_title')}
          </h2>
          <EntriesList entries={entries} users={users} f={f} />
        </section>
      </div>

      <Dialog
        open={renaming}
        onClose={() => setRenaming(false)}
        title={t('rename_title')}
        closeLabel={t('close')}
        footer={<RenameFooter onCancel={() => setRenaming(false)} pending={savePending} />}
      >
        <RenameForm
          plan={plan}
          onPending={setSavePending}
          onSaved={(updated) => {
            setSaved(updated);
            setRenaming(false);
          }}
        />
      </Dialog>
    </Page>
  );
}

const RENAME_FORM_ID = 'rename-plan-form';

function Stat({ label, agorot, f, large }: { label: string; agorot: number; f: Formatter; large?: boolean }) {
  return (
    <div className={styles.stat}>
      <span className={styles.label}>{label}</span>
      <Money
        className={large ? styles.figureLarge : styles.figure}
        agorot={agorot}
        format={f.money}
        tone="plain"
        figure={large ?? false}
      />
    </div>
  );
}

type ActionState = { enabled: true } | { enabled: false; reason: string };

function Actions({
  plan,
  summary,
  onRename,
  f,
}: {
  plan: Plan;
  summary: PlanSummary;
  onRename: () => void;
  f: Formatter;
}) {
  const t = useT(parentPlanMessages);
  const tTerms = useT(termsCatalog);
  const reasonId = useId();

  const notActive = (): ActionState =>
    plan.status === 'matured'
      ? { enabled: false, reason: t('reason_matured') }
      : { enabled: false, reason: t('reason_closed') };
  const notMatured = (): ActionState =>
    plan.status === 'active'
      ? { enabled: false, reason: t('reason_active', { date: f.date(plan.matures_on) }) }
      : { enabled: false, reason: t('reason_closed') };

  const deposit: ActionState = plan.status === 'active' ? { enabled: true } : notActive();
  const withdraw: ActionState =
    plan.status !== 'active'
      ? notActive()
      : plan.withdrawal_rule === 'locked'
        ? { enabled: false, reason: tTerms('sentence_locked_until', { date: f.date(plan.matures_on) }) }
        : { enabled: true };
  const matured: ActionState = plan.status === 'matured' ? { enabled: true } : notMatured();

  const items: { key: string; label: string; to: string; state: ActionState; primary: boolean }[] = [
    {
      key: 'deposit',
      label: t('action_deposit'),
      to: paths.parentDeposit(plan.id),
      state: deposit,
      primary: true,
    },
    {
      key: 'withdraw',
      label: t('action_withdraw'),
      to: paths.parentWithdraw(plan.id),
      state: withdraw,
      primary: false,
    },
    {
      key: 'pay-out',
      label: t('action_pay_out'),
      to: paths.parentPayOut(plan.id),
      state: matured,
      primary: true,
    },
    {
      key: 'roll-over',
      label: t('action_roll_over'),
      to: paths.parentRollOver(plan.id),
      state: matured,
      primary: false,
    },
  ];

  return (
    // biome-ignore lint/a11y/noRedundantRoles: list-style: none makes WebKit drop the implicit list role
    <ul className={styles.actions} role="list">
      {items.map(({ key, label, to, state, primary }) => (
        <li key={key} className={styles.action}>
          {state.enabled ? (
            <LinkButton to={to} variant={primary ? 'primary' : 'secondary'}>
              {label}
            </LinkButton>
          ) : (
            <>
              <Button
                variant="secondary"
                aria-disabled="true"
                aria-describedby={`${reasonId}-${key}`}
                onClick={(event) => event.preventDefault()}
              >
                {label}
              </Button>
              <span id={`${reasonId}-${key}`} className={styles.reason}>
                {state.reason}
              </span>
            </>
          )}
        </li>
      ))}
      <li className={styles.action}>
        <Button variant="quiet" onClick={onRename}>
          {t('action_rename')}
        </Button>
      </li>
      <li className={styles.slot}>
        <Slot name="parent-plan-actions" props={{ plan, summary }} />
      </li>
    </ul>
  );
}

function RenameFooter({ onCancel, pending }: { onCancel: () => void; pending: boolean }) {
  const tCommon = useT(common);
  return (
    <>
      <Button variant="secondary" onClick={onCancel}>
        {tCommon('cancel')}
      </Button>
      <Button type="submit" form={RENAME_FORM_ID} pending={pending}>
        {tCommon('save')}
      </Button>
    </>
  );
}

function RenameForm({
  plan,
  onSaved,
  onPending,
}: {
  plan: Plan;
  onSaved: (plan: Plan) => void;
  onPending: (pending: boolean) => void;
}) {
  const t = useT(parentPlanMessages);
  const tErrors = useT(errors);
  const { show } = useFlash();
  const [name, setName] = useState(plan.name);
  const [goalName, setGoalName] = useState(plan.goal_name ?? '');
  const [goalAmount, setGoalAmount] = useState<number | null>(plan.goal_amount_agorot);
  const [submitted, setSubmitted] = useState(false);

  const goalNameRequired = plan.is_goal && (plan.goal_name ?? '') !== '';
  const goalNameMissing = goalNameRequired && goalName.trim() === '';
  const nameMissing = name.trim() === '';
  const amountMissing = plan.is_goal && (goalAmount === null || goalAmount <= 0);

  const save = useAction(async () => {
    const goalNameChanged = goalName.trim() !== (plan.goal_name ?? '');
    const updated = await updatePlan(
      plan.id,
      plan.is_goal
        ? {
            name: name.trim(),
            // null would mean "unchanged" to the API, so the name is only sent when it changed.
            ...(goalNameChanged ? { goal_name: goalName.trim() } : {}),
            goal_amount_agorot: goalAmount,
          }
        : { name: name.trim() },
    );
    show(t('saved'));
    onSaved(updated);
  });

  const { pending } = save;
  useEffect(() => onPending(pending), [pending, onPending]);

  return (
    <form
      id={RENAME_FORM_ID}
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (nameMissing || amountMissing || goalNameMissing) return;
        void save.run();
      }}
    >
      <p className={styles.hint}>{t('rename_hint')}</p>
      {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
      <Field label={t('field_name')} {...(submitted && nameMissing ? { error: t('name_required') } : {})}>
        <TextInput value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
      </Field>
      {plan.is_goal ? (
        <>
          <Field
            label={t('field_goal_name')}
            {...(submitted && goalNameMissing ? { error: t('goal_name_required') } : {})}
          >
            <TextInput
              value={goalName}
              onChange={(event) => setGoalName(event.target.value)}
              maxLength={100}
            />
          </Field>
          <Field
            label={t('field_goal_amount')}
            {...(submitted && amountMissing ? { error: t('goal_amount_required') } : {})}
          >
            <MoneyInput
              value={goalAmount}
              onChange={(value) => setGoalAmount(value)}
              parse={parseMoney}
              toText={amountText}
            />
          </Field>
        </>
      ) : null}
    </form>
  );
}

/** The plan's own frozen terms, in plain words. */
function useTermItems(plan: Plan, summary: PlanSummary, f: Formatter) {
  const t = useT(parentPlanMessages);
  const tTerms = useT(termsCatalog);
  const tEntries = useT(entriesCatalog);
  const { lang } = useLanguage();

  const bonusRunning =
    plan.bonus_months > 0 && plan.bonus_rate_bp !== plan.base_rate_bp && summary.today < plan.bonus_until;
  const rate = bonusRunning
    ? t('rate_bonus', {
        rate: f.percent(plan.bonus_rate_bp),
        date: f.date(plan.bonus_until),
        base: f.percent(plan.base_rate_bp),
      })
    : tTerms('sentence_flat_rate', { rate: f.percent(plan.base_rate_bp) });

  const accepted = SOURCES.filter(({ accepted }) => plan[accepted] === true).map(({ source }) =>
    tEntries(sourceKey(source)),
  );

  const withdrawal =
    plan.withdrawal_rule === 'locked'
      ? tTerms('sentence_locked_until', { date: f.date(plan.matures_on) })
      : plan.withdrawal_rule === 'penalty'
        ? tTerms('sentence_penalty', { count: plan.penalty_months })
        : tTerms('sentence_rule_free');

  const items: { term: string; description: React.ReactNode }[] = [
    { term: t('term_opened'), description: f.date(plan.opened_on) },
    { term: t('term_ends'), description: f.date(plan.matures_on) },
    { term: t('term_rate'), description: rate },
    {
      term: t('term_accepts'),
      description: new Intl.ListFormat(LOCALE[lang], { type: 'conjunction' }).format(accepted),
    },
  ];
  if (plan.monthly_cap_agorot !== null) {
    items.push({ term: tTerms('label_monthly_cap_agorot'), description: f.money(plan.monthly_cap_agorot) });
  }
  if (plan.total_cap_agorot !== null) {
    items.push({ term: tTerms('label_total_cap_agorot'), description: f.money(plan.total_cap_agorot) });
  }
  items.push({ term: tTerms('label_withdrawal_rule'), description: withdrawal });
  items.push({
    term: t('term_tax'),
    description:
      plan.tax_rate_bp > 0
        ? tTerms('sentence_tax', { rate: f.percent(plan.tax_rate_bp) })
        : tTerms('sentence_no_tax'),
  });
  if (plan.goal_amount_agorot !== null) {
    items.push({
      term: t('term_goal'),
      description: plan.goal_name ? (
        <>
          <UserText>{plan.goal_name}</UserText>
          {', '}
          {f.money(plan.goal_amount_agorot)}
        </>
      ) : (
        f.money(plan.goal_amount_agorot)
      ),
    });
  }
  return items;
}

function EntriesList({ entries, users, f }: { entries: Entry[]; users: User[]; f: Formatter }) {
  const t = useT(parentPlanMessages);
  const tEntries = useT(entriesCatalog);
  const rows = useMemo(() => orderEntries(entries), [entries]);
  const names = useMemo(() => new Map(users.map((user) => [user.id, user.display_name])), [users]);

  const struck = (entry: Entry, content: React.ReactNode) =>
    entry.reversed || entry.kind === 'reversal' ? <s className={styles.struck}>{content}</s> : content;

  const author = (entry: Entry) => {
    if (entry.created_by === null) return t('by_bank');
    const name = names.get(entry.created_by);
    return name ? <UserText>{name}</UserText> : t('by_unknown');
  };

  const columns: Column<Entry>[] = [
    { key: 'date', header: t('col_date'), cell: (entry) => struck(entry, f.date(entry.effective_date)) },
    {
      key: 'kind',
      header: t('col_kind'),
      primary: true,
      cell: (entry) => (
        <span className={styles.kind}>
          {struck(
            entry,
            <>
              {tEntries(entryKindKey(entry.kind))}
              {entry.kind === 'deposit' && entry.source ? (
                <span className={styles.sub}>{` ·\u00a0${tEntries(sourceKey(entry.source))}`}</span>
              ) : null}
            </>,
          )}
          {entry.reversed || entry.kind === 'reversal' || entry.tax_waived ? (
            <span className={styles.tagRow}>
              {entry.reversed || entry.kind === 'reversal' ? (
                <Tag tone="neutral">{tEntries('reversed')}</Tag>
              ) : null}
              {entry.tax_waived ? <Tag tone="accent">{tEntries('tax_waived')}</Tag> : null}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'amount',
      header: t('col_amount'),
      align: 'end',
      cell: (entry) => struck(entry, <Money agorot={entry.amount_agorot} format={f.signedMoney} />),
    },
    {
      key: 'note',
      header: t('col_note'),
      cell: (entry) => (entry.note ? struck(entry, <UserText>{entry.note}</UserText>) : null),
    },
    {
      key: 'recorded',
      header: t('col_recorded'),
      cell: (entry) => (
        <span className={styles.recorded}>
          <span>{author(entry)}</span>
          <span className={styles.sub}>{f.dateTime(entry.created_at)}</span>
        </span>
      ),
    },
  ];

  return (
    <DataList
      className={styles.entriesList}
      columns={columns}
      rows={rows}
      rowKey={(entry) => entry.id}
      caption={t('entries_caption')}
      headingLevel={3}
      empty={<p className={styles.hint}>{t('entries_empty')}</p>}
      actionsHeader={t('entries_actions')}
      rowAction={(entry) =>
        canReverse(entry) ? (
          <LinkButton
            variant="secondary"
            to={paths.parentReverse(entry.plan_id, entry.id)}
            aria-label={t('reverse_label', {
              kind: tEntries(entryKindKey(entry.kind)),
              date: f.date(entry.effective_date),
            })}
          >
            {t('reverse')}
          </LinkButton>
        ) : null
      }
    />
  );
}
