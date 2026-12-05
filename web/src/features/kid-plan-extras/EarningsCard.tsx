import type { Earnings, Plan, PlanSummary } from '@/lib/api';
import type { LoadState } from '@/lib/async/useLoad';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Card, DefinitionList, Money } from '@/ui';
import { planExtrasMessages } from './messages';
import styles from './PlanExtras.module.css';

/**
 * What this plan earned by itself. With the feature on: this month, in total, interest on interest and
 * (when there are any) bonuses. With it off or failed: the one figure the plan summary carries, so the kid
 * never loses it and never sees it twice.
 */
export function EarningsCard({
  plan,
  summary,
  state,
}: {
  plan: Plan;
  summary: PlanSummary;
  state: LoadState<Earnings>;
}) {
  const t = useT(planExtrasMessages);
  const f = useFormat();
  if (state.status === 'loading' && !state.data) return null;
  const money = (agorot: number) => <Money agorot={agorot} format={f.money} tone="plain" />;

  const row = state.status === 'error' ? undefined : state.data?.plans.find((c) => c.plan_id === plan.id);
  const failedOrOff = state.status === 'error';
  if (
    !failedOrOff &&
    (!row || (row.interest_total <= 0 && row.interest_this_month <= 0 && row.bonuses_total <= 0))
  ) {
    return null;
  }

  const items = row
    ? [
        { term: t('earnings_month'), description: money(row.interest_this_month) },
        { term: t('earnings_total'), description: money(row.interest_total) },
        { term: t('earnings_on_interest'), description: money(row.interest_on_interest_total) },
        ...(row.bonuses_total > 0
          ? [{ term: t('earnings_bonuses'), description: money(row.bonuses_total) }]
          : []),
      ]
    : [
        { term: t('earnings_interest_only'), description: money(summary.interest_earned_agorot) },
        ...(summary.bonuses_earned_agorot > 0
          ? [{ term: t('earnings_bonuses'), description: money(summary.bonuses_earned_agorot) }]
          : []),
      ];

  return (
    <Card className={styles.card} role="region" aria-labelledby={`earnings-${plan.id}`}>
      <h2 id={`earnings-${plan.id}`} className={styles.heading}>
        {t('earnings_title')}
      </h2>
      <p className={styles.sub}>{t('earnings_intro')}</p>
      <DefinitionList items={items} />
    </Card>
  );
}
