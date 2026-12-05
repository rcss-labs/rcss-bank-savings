import { useState } from 'react';
import { paths } from '@/app/paths';
import type { DepositRequest } from '@/lib/api';
import { formatMonthName, useFormat } from '@/lib/format';
import { entries, sourceKey, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, type Column, DataList, LinkButton, Money, Notice, UserText } from '@/ui';
import { DeclineDialog } from './DeclineDialog';
import { parentRequestsMessages } from './messages';
import styles from './parent-requests.module.css';

type Props = {
  requests: DepositRequest[];
  /** The overview shows the kid and the plan; a plan's own list does not. */
  showWho: boolean;
  caption: string;
  /** Where Approve should return to afterwards; the overview when absent. */
  backTo?: string;
  /** Reload after a decline or when a request was found already handled. */
  onChanged: () => void;
};

/** The waiting requests with Approve (a link to the screen) and Decline (a dialog), shared by the overview and a plan. */
export function RequestRows({ requests, showWho, caption, backTo, onChanged }: Props) {
  const t = useT(parentRequestsMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const { lang } = useLanguage();
  const [declining, setDeclining] = useState<DepositRequest | null>(null);
  const [handled, setHandled] = useState(false);

  const columns: Column<DepositRequest>[] = [
    ...(showWho
      ? [
          {
            key: 'kid',
            header: t('col_kid'),
            primary: true,
            cell: (request: DepositRequest) => <UserText>{request.kid_name}</UserText>,
          },
          {
            key: 'plan',
            header: t('col_plan'),
            cell: (request: DepositRequest) => (
              <LinkButton to={paths.parentPlan(request.plan_id)} variant="quiet" className={styles.link}>
                <UserText>{request.plan_name}</UserText>
              </LinkButton>
            ),
          },
        ]
      : []),
    {
      key: 'amount',
      header: t('col_amount'),
      primary: !showWho,
      cell: (request) => <Money agorot={request.amount_agorot} format={format.money} />,
    },
    { key: 'source', header: t('col_source'), cell: (request) => tEntries(sourceKey(request.source)) },
    {
      key: 'note',
      header: t('col_note'),
      cell: (request) => (request.note ? <UserText>{request.note}</UserText> : null),
    },
    {
      key: 'age',
      header: t('col_age'),
      cell: (request) => (
        <>
          {request.age_days === 0 ? t('age_today') : t('age_days', { count: request.age_days })}
          {request.approve_by ? (
            <span className={styles.marker}>
              {t('approve_by', {
                day: isolate(String(Number(request.approve_by.slice(8, 10)))),
                month: isolate(formatMonthName(request.approve_by, lang, false)),
              })}
            </span>
          ) : null}
        </>
      ),
    },
  ];

  const approveTarget = (request: DepositRequest) =>
    backTo
      ? `${paths.parentRequestApprove(request.id)}?back=${encodeURIComponent(backTo)}`
      : paths.parentRequestApprove(request.id);

  return (
    <>
      {handled ? <Notice tone="info">{t('handled_notice')}</Notice> : null}
      <DataList
        caption={caption}
        columns={columns}
        rows={requests}
        rowKey={(request) => request.id}
        actionsHeader={t('actions_header')}
        rowAction={(request) => {
          const label = {
            kid: isolate(request.kid_name),
            amount: isolate(format.money(request.amount_agorot)),
          };
          return (
            <>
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
            </>
          );
        }}
      />
      <DeclineDialog
        request={declining}
        onClose={() => setDeclining(null)}
        onChanged={(outcome) => {
          setHandled(outcome === 'already_handled');
          onChanged();
        }}
      />
    </>
  );
}
