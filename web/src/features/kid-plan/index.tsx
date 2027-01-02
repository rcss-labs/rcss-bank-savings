import { useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { type Emblem, emblemFor, Stamp } from '@/art';
import { GoalTrack, GrowthChart } from '@/charts';
import {
  type Entry,
  getForecast,
  getPlan,
  getSeries,
  getSimulation,
  getSummary,
  listEntries,
  type Plan,
  type PlanSummary,
  type Point,
  type Source,
  setPlanEmblem,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { type Formatter, goalPercent, useFormat } from '@/lib/format';
import {
  common,
  entries as entriesCatalog,
  errorMessage,
  errors,
  LOCALE,
  sourceKey,
  terms as termsCatalog,
  useLanguage,
  useT,
  withdrawalRuleSentenceKey,
} from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Statement } from '@/statement';
import { DefinitionList, ErrorState, LoadingState, Money, Page, Tag, type TagTone, UserText } from '@/ui';
import { wholeMonthsLeft } from '../kid-plan-extras/monthsLeft';
import NotFound from '../not-found';
import { ChangeStamp } from '../plan-stamp';
import { planStampMessages } from '../plan-stamp/messages';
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
  return <PlanView key={planId} {...state.data} />;
}

type PlanViewProps = {
  plan: Plan;
  summary: PlanSummary;
  series: { history: { date: string; balance: number }[]; projection: { date: string; balance: number }[] };
  entries: Entry[];
};

/**
 * Where the money goes if the kid keeps depositing as before: the server's simulation at the forecast's average.
 * The line is extra, so it is left out when there is nothing to draw or the server will not say (a switched-off
 * feature, say); the extras cards below report their own errors.
 */
function usePace(plan: Plan, summary: PlanSummary): Point[] | undefined {
  const applies = plan.status === 'active' && plan.is_goal && plan.goal_amount_agorot !== null;
  const pace = useLoad(
    async (signal) => {
      if (!applies) return undefined;
      const { average_monthly_deposit: average } = await getForecast(plan.id, signal);
      if (!(average > 0)) return undefined;
      const months = wholeMonthsLeft(summary.today, plan.matures_on);
      return (await getSimulation(plan.id, average, months, signal)).points;
    },
    [plan.id, applies],
  );
  return pace.data;
}

function PlanView({ plan: loadedPlan, summary, series, entries }: PlanViewProps) {
  const t = useT(kidPlanMessages);
  const tStamp = useT(planStampMessages);
  const f = useFormat();
  const { show } = useFlash();
  // Choosing a stamp answers with the plan; show it without loading everything again.
  const [saved, setSaved] = useState<Plan | null>(null);
  const plan = saved ?? loadedPlan;
  const chooseStamp = async (chosen: Emblem | null) => {
    setSaved(await setPlanEmblem(plan.id, chosen));
    show(tStamp('saved'));
  };
  const emblem = emblemFor(plan);
  const goal = plan.goal_amount_agorot;
  const open = plan.status === 'active';
  const taxPaid = summary.balance_agorot - summary.net_if_ended_today_agorot;
  const pace = usePace(plan, summary);
  const termItems = useTermItems(plan, summary, f);

  return (
    <Page
      title={plan.name}
      titleIsUserText
      tone={emblem}
      back={{ to: paths.kidHome(), label: t('back_home') }}
      band={
        <div className={styles.band}>
          <div className={styles.lead}>
            <div className={styles.identity}>
              <Stamp emblem={emblem} size={88} />
              <div className={styles.tags}>
                {goal !== null ? <Tag tone="accent">{t('tag_goal')}</Tag> : null}
                <Tag tone={STATUS_TONE[plan.status]}>{t(`status_${plan.status}`)}</Tag>
                {plan.status !== 'closed' ? <ChangeStamp plan={plan} onSave={chooseStamp} /> : null}
              </div>
            </div>
            {plan.status === 'matured' ? <p className={styles.hint}>{t('matured_hint')}</p> : null}
            {plan.status === 'closed' ? <p className={styles.hint}>{t('closed_hint')}</p> : null}
            <p className={styles.balance}>
              <span className="sr-only">{t('balance')} </span>
              <Money agorot={summary.balance_agorot} format={f.money} tone="plain" figure />
            </p>
            <p className={styles.hint}>
              {t('deposits_total')}{' '}
              <Money agorot={summary.deposits_total_agorot} format={f.money} tone="plain" />
            </p>
            {goal !== null ? (
              <div className={styles.goal}>
                <GoalTrack balance={summary.balance_agorot} goal={goal} emblem={emblem} />
                <p>
                  {summary.goal_reached
                    ? t('goal_reached')
                    : t('goal_line', {
                        percent: f.percent(goalPercent(summary.balance_agorot, goal) * 100),
                        goal: isolate(f.money(goal)),
                        left: isolate(f.money(summary.goal_remaining_agorot ?? 0)),
                      })}
                </p>
                {plan.goal_name ? (
                  <p>
                    <UserText>{plan.goal_name}</UserText>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className={styles.requests}>
            <Slot name="kid-plan-requests" props={{ plan, summary }} />
          </div>
        </div>
      }
    >
      {series.history.length > 0 || (open && series.projection.length > 0) ? (
        <section className={styles.sheet}>
          <h2 className={styles.heading}>{t('chart_title')}</h2>
          <GrowthChart
            history={series.history}
            projection={open ? series.projection : []}
            pace={pace}
            goal={goal ?? undefined}
            maturesOn={plan.matures_on}
            tone="sheet"
            emblem={emblem}
          />
        </section>
      ) : null}

      <div className={styles.extras}>
        <Slot name="kid-plan-extras" props={{ plan, summary }} />
      </div>

      <div className={styles.columns}>
        <section className={styles.column} aria-labelledby="entries-heading">
          <h2 id="entries-heading" className={styles.heading}>
            {t('entries_title')}
          </h2>
          <Statement entries={entries} audience="kid" />
        </section>
        <div className={styles.side}>
          <section>
            <h2 className={styles.heading}>{t('terms_title')}</h2>
            <DefinitionList items={termItems} />
          </section>
          {plan.status !== 'closed' ? (
            <section>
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
                    total: true,
                    description: (
                      <strong>
                        <Money agorot={summary.net_if_ended_today_agorot} format={f.money} tone="plain" />
                      </strong>
                    ),
                  },
                ]}
              />
            </section>
          ) : null}
        </div>
      </div>
    </Page>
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
