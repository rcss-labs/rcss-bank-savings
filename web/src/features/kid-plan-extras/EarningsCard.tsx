import type { Earnings, Plan } from '@/lib/api';
import type { LoadState } from '@/lib/async/useLoad';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Card, DefinitionList, Money } from '@/ui';
import { CardError } from './CardError';
import { planExtrasMessages } from './messages';
import styles from './PlanExtras.module.css';

/** What this plan earned by itself; shown for any plan with interest above zero. */
export function EarningsCard({ plan, state }: { plan: Plan; state: LoadState<Earnings> }) {
  const t = useT(planExtrasMessages);
  const f = useFormat();
  if (state.status === 'error' && state.error) return <CardError error={state.error} />;
  const row = state.data?.plans.find((candidate) => candidate.plan_id === plan.id);
  if (!row || (row.interest_total <= 0 && row.interest_this_month <= 0)) return null;
  const money = (agorot: number) => <Money agorot={agorot} format={f.money} tone="plain" />;
  return (
    <Card className={styles.card} role="region" aria-labelledby={`earnings-${plan.id}`}>
      <h2 id={`earnings-${plan.id}`} className={styles.heading}>
        {t('earnings_title')}
      </h2>
      <p className={styles.sub}>{t('earnings_intro')}</p>
      <DefinitionList
        items={[
          { term: t('earnings_month'), description: money(row.interest_this_month) },
          { term: t('earnings_total'), description: money(row.interest_total) },
          { term: t('earnings_on_interest'), description: money(row.interest_on_interest_total) },
        ]}
      />
    </Card>
  );
}
