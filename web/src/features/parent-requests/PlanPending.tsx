import { useId } from 'react';
import { paths } from '@/app/paths';
import type { Plan, PlanSummary } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { parentRequestsMessages } from './messages';
import styles from './parent-requests.module.css';
import { RequestList } from './RequestList';
import { RequestRows } from './RequestRows';

/** The slot parent-plan-requests: this plan's waiting requests. */
export function PlanPending({ plan }: { plan: Plan; summary: PlanSummary }) {
  const t = useT(parentRequestsMessages);
  const headingId = useId();
  return (
    <RequestList planId={plan.id}>
      {(requests, reload) => (
        <section className={styles.section} aria-labelledby={headingId}>
          <h2 id={headingId}>{t('plan_waiting_heading', { count: requests.length })}</h2>
          <RequestRows
            requests={requests}
            showWho={false}
            caption={t('plan_waiting_caption')}
            backTo={paths.parentPlan(plan.id)}
            onChanged={reload}
          />
        </section>
      )}
    </RequestList>
  );
}
