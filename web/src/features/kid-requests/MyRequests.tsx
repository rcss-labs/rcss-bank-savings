import { useState } from 'react';
import { useMe } from '@/app/session';
import { type DepositRequest, listKidDepositRequests } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { type Column, DataList, Money, Notice, Tag, UserText } from '@/ui';
import { CancelRequest } from './CancelRequest';
import styles from './kid-requests.module.css';
import { kidRequestsMessages } from './messages';
import { sourceMessageKey, statusView } from './status';

/** Newest first: by the instant it was made, then by id for requests made in the same second. */
const newestFirst = (a: DepositRequest, b: DepositRequest) =>
  b.created_at.localeCompare(a.created_at) || b.id - a.id;

/** The slot kid-rewards-requests: "My requests", the last section of the Rewards screen. */
export function MyRequests() {
  const t = useT(kidRequestsMessages);
  const format = useFormat();
  const me = useMe();
  const [answered, setAnswered] = useState(false);
  const requests = useLoad((signal) => listKidDepositRequests(me.id, {}, signal), [me.id]);

  const rows = [...(requests.data ?? [])].sort(newestFirst);
  if (rows.length === 0) return null;

  const columns: Column<DepositRequest>[] = [
    { key: 'date', header: t('col_date'), cell: (row) => format.date(row.created_on) },
    {
      key: 'plan',
      header: t('col_plan'),
      primary: true,
      cell: (row) => <UserText>{row.plan_name}</UserText>,
    },
    {
      key: 'amount',
      header: t('col_amount'),
      align: 'end',
      cell: (row) => <Money agorot={row.amount_agorot} format={format.money} tone="plain" />,
    },
    { key: 'source', header: t('col_source'), cell: (row) => t(sourceMessageKey(row.source)) },
    {
      key: 'status',
      header: t('col_status'),
      cell: (row) => {
        const view = statusView(row);
        return (
          <span className={styles.status}>
            <Tag tone={view.tone}>{t(view.key)}</Tag>
            {row.status === 'declined' && row.decline_reason ? (
              <UserText className={styles.muted}>{row.decline_reason}</UserText>
            ) : null}
          </span>
        );
      },
    },
  ];

  return (
    <section className={styles.mine} aria-labelledby="kid-rewards-requests-heading">
      <h2 id="kid-rewards-requests-heading" className={styles.heading}>
        {t('my_heading')}
      </h2>
      {answered ? <Notice tone="info">{t('answered')}</Notice> : null}
      <DataList
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        caption={t('my_caption')}
        headingLevel={3}
        actionsHeader={t('col_actions')}
        rowAction={(row) =>
          row.status === 'pending' ? (
            <CancelRequest
              request={row}
              onDone={(outcome) => {
                setAnswered(outcome === 'answered');
                requests.reload();
              }}
            />
          ) : null
        }
      />
    </section>
  );
}
