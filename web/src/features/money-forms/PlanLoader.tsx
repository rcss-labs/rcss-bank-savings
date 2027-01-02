import type { ReactNode } from 'react';
import { getPlan, getSummary, listUsers, type Plan, type PlanSummary } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { ErrorState, LoadingState, Page } from '@/ui';
import NotFound from '../not-found';
import { moneyFormMessages } from './messages';

/** Loads the plan, its summary and the kid's name for a money form and hands them to `children`. */
export function PlanLoader({
  planId,
  title,
  children,
}: {
  planId: number;
  title: string;
  children(plan: Plan, summary: PlanSummary, kidName: string | undefined): ReactNode;
}) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const loaded = useLoad(
    async (signal) => {
      const [plan, summary, users] = await Promise.all([
        getPlan(planId, signal),
        getSummary(planId, signal),
        // The name is a courtesy: the form works without it.
        listUsers(signal).catch(() => []),
      ]);
      return { plan, summary, kidName: users.find((user) => user.id === plan.kid_id)?.display_name };
    },
    [planId],
  );

  if (loaded.status === 'ready' && loaded.data) {
    return <>{children(loaded.data.plan, loaded.data.summary, loaded.data.kidName)}</>;
  }
  if (loaded.status === 'error' && loaded.error?.code === 'not_found') return <NotFound />;
  return (
    <Page title={title}>
      {loaded.status === 'error' && loaded.error ? (
        <ErrorState
          title={errorMessage(tErrors, loaded.error)}
          onRetry={loaded.reload}
          retryLabel={tCommon('retry')}
        />
      ) : (
        <LoadingState label={t('loading')} />
      )}
    </Page>
  );
}
