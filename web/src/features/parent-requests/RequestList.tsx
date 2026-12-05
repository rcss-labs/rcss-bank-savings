import type { ReactNode } from 'react';
import { type DepositRequest, listDepositRequests } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { Button, Notice } from '@/ui';
import { parentRequestsMessages } from './messages';

/** Loads the pending requests of a filter and hands them to `children` once there are some; nothing otherwise. */
export function RequestList({
  planId,
  children,
}: {
  planId?: number;
  children(requests: DepositRequest[], reload: () => void): ReactNode;
}) {
  const t = useT(parentRequestsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const loaded = useLoad(
    (signal) =>
      listDepositRequests({ status: 'pending', ...(planId === undefined ? {} : { planId }) }, signal),
    [planId],
  );
  if (loaded.status === 'error' && loaded.error && !loaded.data) {
    return (
      <Notice tone="error" title={t('list_error')}>
        {errorMessage(tErrors, loaded.error)}{' '}
        <Button variant="secondary" onClick={loaded.reload}>
          {tCommon('retry')}
        </Button>
      </Notice>
    );
  }
  if (!loaded.data || loaded.data.length === 0) return null;
  return <>{children(loaded.data, loaded.reload)}</>;
}
