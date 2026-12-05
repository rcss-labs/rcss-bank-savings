import { paths } from '@/app/paths';
import type { Plan, PlanSummary } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { parentRequestsMessages } from './messages';
import { RequestList } from './RequestList';

/** The slot parent-plan-requests: this plan's waiting requests. */
export function PlanPending({ plan }: { plan: Plan; summary: PlanSummary }) {
  const t = useT(parentRequestsMessages);
  return (
    <RequestList
      planId={plan.id}
      showWho={false}
      heading={(count) => t('plan_waiting_heading', { count })}
      caption={t('plan_waiting_caption')}
      backTo={paths.parentPlan(plan.id)}
    />
  );
}
