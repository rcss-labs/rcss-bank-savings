import { useEffect, useId, useRef, useState } from 'react';
import { type DepositRequest, listDepositRequests } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { Button, Notice } from '@/ui';
import { parentRequestsMessages } from './messages';
import styles from './parent-requests.module.css';
import { RequestRows } from './RequestRows';

/** The parent list is oldest first; the server answers newest first. */
const oldestFirst = (requests: DepositRequest[]) =>
  [...requests].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);

type Props = {
  planId?: number;
  heading: (count: number) => string;
  caption: string;
  showWho: boolean;
  backTo?: string;
  /** Called after a decline (or an already-handled request) so the host can reload what depends on it. */
  onChanged?: () => void;
};

/**
 * The pending requests with their actions, or nothing when there are none. After a decline the notice stays
 * mounted and focus moves to the heading (or the notice when the list became empty), since the row is gone.
 */
export function RequestList({ planId, heading, caption, showWho, backTo, onChanged }: Props) {
  const t = useT(parentRequestsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [outcome, setOutcome] = useState<'declined' | 'already_handled' | null>(null);
  const loaded = useLoad(
    (signal) =>
      listDepositRequests({ status: 'pending', ...(planId === undefined ? {} : { planId }) }, signal),
    [planId],
  );

  // Focus waits for the reloaded list: the declined row is gone, so focus would otherwise fall to the page.
  const focusAfterReload = useRef(false);
  const data = loaded.data;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a newly arrived list moves focus
  useEffect(() => {
    if (!focusAfterReload.current) return;
    focusAfterReload.current = false;
    (headingRef.current ?? noticeRef.current)?.focus();
  }, [data]);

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
  const requests = loaded.data ? oldestFirst(loaded.data) : [];
  if (requests.length === 0 && outcome === null) return null;
  // The overview's queue has its own h2; on a plan this list is a section of the page.
  const Heading = showWho ? 'h3' : 'h2';

  return (
    <section className={styles.section} aria-labelledby={requests.length > 0 ? headingId : undefined}>
      {outcome ? (
        <div ref={noticeRef} tabIndex={-1} className={styles.notice}>
          <Notice tone="info">{t(outcome === 'declined' ? 'declined_notice' : 'handled_notice')}</Notice>
        </div>
      ) : null}
      {requests.length > 0 ? (
        <>
          <Heading id={headingId} ref={headingRef} tabIndex={-1}>
            {heading(requests.length)}
          </Heading>
          <RequestRows
            requests={requests}
            showWho={showWho}
            caption={caption}
            {...(backTo ? { backTo } : {})}
            onChanged={(result) => {
              setOutcome(result);
              focusAfterReload.current = true;
              loaded.reload();
              onChanged?.();
            }}
          />
        </>
      ) : null}
    </section>
  );
}
