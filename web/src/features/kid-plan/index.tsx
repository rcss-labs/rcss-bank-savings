import { useMemo } from 'react';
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
  type Plan,
  type PlanSummary,
  type Source,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { orderEntries } from '@/lib/entries/entryOrder';
import { type Formatter, useFormat } from '@/lib/format';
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
  withdrawalRuleSentenceKey,
} from '@/lib/i18n';
import {
  Card,
  type Column,
  DataList,
  DefinitionList,
  ErrorState,
  LoadingState,
  Money,
  Page,
  ProgressBar,
  Tag,
  type TagTone,
  UserText,
} from '@/ui';
import NotFound from '../not-found';
import styles from './KidPlan.module.css';
import { kidPlanMessages } from './messages';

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

export default function KidPlan() {
  const planId = Number(useParams().planId);
  const t = useT(kidPlanMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const state = useLoad(
    async (signal) => {
      const [plan, summary, series, entries] = await Promise.all([
        getPlan(planId, signal),
        getSummary(planId, signal),
        getSeries(planId, signal),
        listEntries(planId, signal),
      ]);
      return { plan, summary, series, entries };
    },
    [planId],
  );

  if (state.status === 'error' && state.error) {
    if (state.error.code === 'not_found') return <NotFound />;
    return (
      <Page title={t('title')} back={{ to: paths.kidHome(), label: t('back_home') }}>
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
      <Page title={t('title')} back={{ to: paths.kidHome(), label: t('back_home') }}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  return <PlanView {...state.data} />;
}

type PlanViewProps = {
  plan: Plan;
  summary: PlanSummary;
  series: { history: { date: string; balance: number }[]; projection: { date: string; balance: number }[] };
  entries: Entry[];
};

function PlanView({ plan, summary, series, entries }: PlanViewProps) {
  const t = useT(kidPlanMessages);
  const f = useFormat();
  const hasGoal = plan.goal_amount_agorot !== null;
  const open = plan.status === 'active';
  const taxPaid = summary.balance_agorot - summary.net_if_ended_today_agorot;

  return (
    <Page title={plan.name} titleIsUserText back={{ to: paths.kidHome(), label: t('back_home') }}>
      <div className={styles.tags}>
        {hasGoal ? <Tag tone="accent">{t('tag_goal')}</Tag> : null}
        <Tag tone={STATUS_TONE[plan.status]}>{t(`status_${plan.status}`)}</Tag>
      </div>
      {plan.status === 'matured' ? <p className={styles.hint}>{t('matured_hint')}</p> : null}
      {plan.status === 'closed' ? <p className={styles.hint}>{t('closed_hint')}</p> : null}

      <div className={styles.layout}>
        <div className={styles.stack}>
          <Card>
            <div className={styles.stat}>
              <span className={styles.label}>{t('balance')}</span>
              <Money
                className={styles.figureLarge}
                agorot={summary.balance_agorot}
                format={f.money}
                tone="plain"
              />
            </div>
            {hasGoal ? <GoalProgress plan={plan} summary={summary} f={f} /> : null}
          </Card>
          <Card>
            <h2 className={styles.heading}>{t('earnings_title')}</h2>
            <div className={styles.stats}>
              <div className={styles.stat}>
                <span className={styles.label}>{t('interest_earned')}</span>
                <Money
                  className={styles.figure}
                  agorot={summary.interest_earned_agorot}
                  format={f.money}
                  tone="plain"
                />
              </div>
              <div className={styles.stat}>
                <span className={styles.label}>{t('deposits_total')}</span>
                <Money
                  className={styles.figure}
                  agorot={summary.deposits_total_agorot}
                  format={f.money}
                  tone="plain"
                />
              </div>
            </div>
          </Card>
        </div>

        <Card>
          <h2 className={styles.heading}>{t('chart_title')}</h2>
          <GrowthChart
            history={series.history}
            projection={open ? series.projection : []}
            goal={plan.goal_amount_agorot ?? undefined}
            maturesOn={plan.matures_on}
          />
        </Card>

        <div className={styles.wide}>
          <Slot name="kid-plan-extras" props={{ plan, summary }} />
        </div>

        <div className={styles.stack}>
          <Card>
            <h2 className={styles.heading}>{t('terms_title')}</h2>
            <DefinitionList items={useTermItems(plan, summary, f)} />
          </Card>
          {plan.status !== 'closed' ? (
            <Card>
              <h2 className={styles.heading}>{t('ended_title')}</h2>
              <DefinitionList
                items={[
                  {
                    term: t('ended_balance'),
                    description: <Money agorot={summary.balance_agorot} format={f.money} tone="plain" />,
                  },
                  ...(plan.tax_rate_bp > 0
                    ? [
                        {
                          term: t('ended_tax'),
                          description: <Money agorot={-taxPaid} format={f.signedMoney} />,
                        },
                      ]
                    : []),
                  {
                    term: t('ended_receive'),
                    description: (
                      <strong>
                        <Money agorot={summary.net_if_ended_today_agorot} format={f.money} tone="plain" />
                      </strong>
                    ),
                  },
                ]}
              />
            </Card>
          ) : null}
        </div>

        <section className={styles.entries} aria-labelledby="entries-heading">
          <h2 id="entries-heading" className={styles.heading}>
            {t('entries_title')}
          </h2>
          <EntriesList entries={entries} f={f} />
        </section>
      </div>
    </Page>
  );
}

function GoalProgress({ plan, summary, f }: { plan: Plan; summary: PlanSummary; f: Formatter }) {
  const t = useT(kidPlanMessages);
  const goal = plan.goal_amount_agorot ?? 0;
  const reached = summary.goal_reached === true;
  return (
    <div className={styles.goal}>
      <div className={styles.goalLine}>
        <span>
          {t('goal_progress')}
          {plan.goal_name ? (
            <>
              {': '}
              <UserText>{plan.goal_name}</UserText>
            </>
          ) : null}
        </span>
        <span>{t('goal_amounts', { saved: f.money(summary.balance_agorot), goal: f.money(goal) })}</span>
      </div>
      <ProgressBar value={summary.balance_agorot} max={goal} label={t('goal_progress_bar')} />
      <div className={styles.goalLine}>
        {reached ? (
          <Tag tone="positive">{t('goal_reached')}</Tag>
        ) : (
          <span>
            {t('goal_left')}:{' '}
            <Money agorot={summary.goal_remaining_agorot ?? 0} format={f.money} tone="plain" />
          </span>
        )}
      </div>
    </div>
  );
}

/** The plan's own frozen terms, in plain words. */
function useTermItems(plan: Plan, summary: PlanSummary, f: Formatter) {
  const t = useT(kidPlanMessages);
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
        : tTerms(withdrawalRuleSentenceKey('free'));

  const items = [
    { term: t('term_rate'), description: rate },
    { term: t('term_ends'), description: f.date(plan.matures_on) },
    {
      term: t('term_accepts'),
      description:
        accepted.length > 0
          ? new Intl.ListFormat(LOCALE[lang], { type: 'conjunction' }).format(accepted)
          : '',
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
  return items;
}

function EntriesList({ entries, f }: { entries: Entry[]; f: Formatter }) {
  const t = useT(kidPlanMessages);
  const tEntries = useT(entriesCatalog);
  const rows = useMemo(() => orderEntries(entries), [entries]);

  const struck = (entry: Entry, content: React.ReactNode) =>
    entry.reversed || entry.kind === 'reversal' ? <s className={styles.struck}>{content}</s> : content;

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
              <span>{tEntries(entryKindKey(entry.kind))}</span>
              {entry.kind === 'deposit' && entry.source ? (
                <span className={styles.sub}> · {tEntries(sourceKey(entry.source))}</span>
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
  ];

  return (
    <DataList
      columns={columns}
      rows={rows}
      rowKey={(entry) => entry.id}
      caption={t('entries_caption')}
      headingLevel={3}
      empty={<p className={styles.hint}>{t('entries_empty')}</p>}
    />
  );
}
