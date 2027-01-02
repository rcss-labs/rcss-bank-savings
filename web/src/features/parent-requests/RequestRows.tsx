import { useState } from 'react';
import { paths } from '@/app/paths';
import { Monogram } from '@/art';
import rows from '@/features/parent-overview/rows.module.css';
import type { DepositRequest } from '@/lib/api';
import { formatMonthName, useFormat } from '@/lib/format';
import { entries, sourceKey, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, LinkButton, Money, UserText } from '@/ui';
import { DeclineDialog } from './DeclineDialog';
import { parentRequestsMessages } from './messages';

/** The day of the month of a YYYY-MM-DD date, read in UTC so the device time zone cannot move it. */
const dayOfMonth = (isoDate: string) => new Date(isoDate).getUTCDate();

type Props = {
  requests: DepositRequest[];
  /** The overview shows the kid and the plan; a plan's own list does not. */
  showWho: boolean;
  caption: string;
  /** Where Approve should return to afterwards; the overview when absent. */
  backTo?: string;
  /** Reload after a decline or when a request was found already handled. */
  onChanged: (outcome: 'declined' | 'already_handled') => void;
};

/** The waiting requests with Approve (a link to the screen) and Decline (a dialog), shared by the overview and a plan. */
export function RequestRows({ requests, showWho, caption, backTo, onChanged }: Props) {
  const t = useT(parentRequestsMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const { lang } = useLanguage();
  const [declining, setDeclining] = useState<DepositRequest | null>(null);

  const approveTarget = (request: DepositRequest) =>
    backTo
      ? `${paths.parentRequestApprove(request.id)}?back=${encodeURIComponent(backTo)}`
      : paths.parentRequestApprove(request.id);

  return (
    <>
      <ul className={rows.rows} aria-label={caption}>
        {requests.map((request) => {
          const label = {
            kid: isolate(request.kid_name),
            amount: isolate(format.money(request.amount_agorot)),
          };
          return (
            <li key={request.id} className={rows.row}>
              <Monogram name={request.kid_name} size={36} />
              <div className={rows.main}>
                {showWho ? (
                  <p className={rows.title}>
                    <UserText>{request.kid_name}</UserText>
                    <LinkButton to={paths.parentPlan(request.plan_id)} variant="quiet" className={rows.link}>
                      <UserText>{request.plan_name}</UserText>
                    </LinkButton>
                  </p>
                ) : null}
                <p className={rows.sub}>
                  {tEntries(sourceKey(request.source))},{' '}
                  {request.age_days === 0 ? t('age_today') : t('age_days', { count: request.age_days })}
                </p>
                {request.note ? (
                  <p className={rows.sub}>
                    <UserText>{request.note}</UserText>
                  </p>
                ) : null}
                {request.approve_by ? (
                  <p className={rows.sub}>
                    {t('approve_by', {
                      day: isolate(String(dayOfMonth(request.approve_by))),
                      month: isolate(formatMonthName(request.approve_by, lang, false)),
                    })}
                  </p>
                ) : null}
              </div>
              <Money agorot={request.amount_agorot} format={format.money} className={rows.amount} />
              <div className={rows.actions}>
                <LinkButton
                  to={approveTarget(request)}
                  variant="primary"
                  aria-label={t('approve_label', label)}
                >
                  {t('approve')}
                </LinkButton>
                <Button
                  variant="secondary"
                  aria-label={t('decline_label', label)}
                  onClick={() => setDeclining(request)}
                >
                  {t('decline')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <DeclineDialog request={declining} onClose={() => setDeclining(null)} onChanged={onChanged} />
    </>
  );
}
