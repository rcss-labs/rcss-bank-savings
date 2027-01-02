import { emblemFor } from '@/art';
import { GoalTrack } from '@/charts';
import type { Plan, PlanSummary } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Money, UserText } from '@/ui';
import { moneyFormMessages } from './messages';
import { Rows } from './ReviewSlip';
import styles from './StepFlow.module.css';

/** The plan's emblem from its name and goal only: never plan_type_id, which would change the pick. */
export function planEmblem(plan: Plan) {
  return emblemFor({ name: plan.name, goal_name: plan.goal_name, is_goal: plan.is_goal });
}

export type PlanFactsProps = {
  plan: Plan;
  summary: PlanSummary;
  kidName?: string | undefined;
  /** The balance once this is recorded; before and after are shown when it differs from today's. Null: unknown, so none is shown. */
  after?: number | null | undefined;
  /** Show what is left of the plan's limits, for the step where the amount is typed. */
  limits?: boolean;
};

/** The plan beside a money flow: whose it is and what happens to its balance. */
export function PlanFacts({ plan, summary, kidName, after, limits = false }: PlanFactsProps) {
  const t = useT(moneyFormMessages);
  const format = useFormat();
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const moved = typeof after === 'number' && after !== summary.balance_agorot;
  const left: Array<[string, number]> = [];
  if (limits && plan.monthly_cap_agorot !== null && summary.monthly_cap_remaining_agorot !== null) {
    left.push([t('facts_monthly_left'), summary.monthly_cap_remaining_agorot]);
  }
  if (limits && plan.total_cap_agorot !== null && summary.total_cap_remaining_agorot !== null) {
    left.push([t('facts_total_left'), summary.total_cap_remaining_agorot]);
  }
  return (
    <aside className={styles.facts} data-emblem={planEmblem(plan)}>
      <div className={styles.planName}>
        <div>
          <p>
            <UserText>{plan.name}</UserText>
          </p>
          {kidName ? (
            <p className={styles.small}>
              <UserText>{kidName}</UserText>
            </p>
          ) : null}
        </div>
      </div>
      {/* Unknown is left out: the balance from page load would read as today's. */}
      {after === null ? null : (
        <div className={styles.balances}>
          <p>
            <span className={styles.small}>{t(moved ? 'balance_before' : 'facts_balance')}</span>
            <span className={styles.figure}>{money(summary.balance_agorot)}</span>
          </p>
          {moved ? (
            <p>
              <span className={styles.small}>{t('balance_after')}</span>
              <span className={`${styles.figure} ${styles.after}`}>{money(after)}</span>
            </p>
          ) : null}
        </div>
      )}
      {plan.goal_amount_agorot !== null ? (
        <>
          {after === null ? null : (
            <GoalTrack
              balance={after ?? summary.balance_agorot}
              goal={plan.goal_amount_agorot}
              emblem={planEmblem(plan)}
            />
          )}
          <p className={styles.small}>
            {t('facts_goal')} {money(plan.goal_amount_agorot)}
          </p>
        </>
      ) : null}
      {left.length > 0 ? (
        <Rows rows={left.map(([label, agorot]) => ({ label, value: money(agorot) }))} />
      ) : null}
    </aside>
  );
}
