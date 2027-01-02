import { useState } from 'react';
import { paths } from '@/app/paths';
import { useMe } from '@/app/session';
import { getRequestOptions, listKidDepositRequests, type Plan, type PlanSummary } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { LinkButton, Money, Notice, UserText } from '@/ui';
import { CancelRequest } from './CancelRequest';
import styles from './kid-requests.module.css';
import { kidRequestsMessages } from './messages';
import { sourceMessageKey } from './status';

/** The slot kid-plan-requests: the ask button and the requests still waiting for a parent. */
export function PlanRequests({ plan }: { plan: Plan; summary: PlanSummary }) {
  const t = useT(kidRequestsMessages);
  const format = useFormat();
  const me = useMe();
  const [answered, setAnswered] = useState(false);

  const options = useLoad((signal) => getRequestOptions(plan.id, signal), [plan.id]);
  const pending = useLoad(
    (signal) => listKidDepositRequests(me.id, { status: 'pending', planId: plan.id }, signal),
    [me.id, plan.id],
  );

  const canAsk = options.data?.can_ask === true;
  const waiting = pending.data ?? [];
  if (!canAsk && waiting.length === 0) return null;

  return (
    <section
      className={styles.requests}
      {...(waiting.length > 0 ? { 'aria-labelledby': 'kid-plan-requests-heading' } : {})}
    >
      {canAsk ? (
        <LinkButton to={paths.kidAsk(plan.id)} className={styles.askLink}>
          {t('ask_button')}
        </LinkButton>
      ) : null}
      {answered ? <Notice tone="info">{t('answered')}</Notice> : null}
      {waiting.length > 0 ? (
        <>
          <h2 id="kid-plan-requests-heading" className={styles.heading}>
            {t('waiting_heading')}
          </h2>
          <ul className={styles.list} aria-label={t('waiting_caption')}>
            {waiting.map((request) => (
              <li key={request.id} className={styles.item}>
                <div className={styles.itemBody}>
                  <div className={styles.itemLine}>
                    <Money agorot={request.amount_agorot} format={format.money} tone="plain" />
                    <span className={styles.muted}>{t(sourceMessageKey(request.source))}</span>
                    <span className={styles.muted}>{format.date(request.created_on)}</span>
                  </div>
                  {request.note ? (
                    <UserText as="p" className={styles.note}>
                      {request.note}
                    </UserText>
                  ) : null}
                </div>
                <CancelRequest
                  request={request}
                  onDone={(outcome) => {
                    setAnswered(outcome === 'answered');
                    pending.reload();
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
