import { useId } from 'react';
import type { Overview } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { UserText } from '@/ui';
import { parentRequestsMessages } from './messages';
import styles from './parent-requests.module.css';
import { RequestList } from './RequestList';
import { RequestRows } from './RequestRows';

/** The slot parent-overview-requests: the waiting list, and the kids who have not asked this month. */
export function OverviewRequests({ overview, onChanged }: { overview: Overview; onChanged: () => void }) {
  const t = useT(parentRequestsMessages);
  const waitingId = useId();
  const silentId = useId();
  const silent = overview.kids.filter((kid) => kid.hasnt_asked);

  return (
    <>
      <RequestList>
        {(requests, reload) => (
          <section className={styles.section} aria-labelledby={waitingId}>
            <h2 id={waitingId}>{t('waiting_heading', { count: requests.length })}</h2>
            <RequestRows
              requests={requests}
              showWho
              caption={t('waiting_caption')}
              onChanged={() => {
                reload();
                onChanged();
              }}
            />
          </section>
        )}
      </RequestList>
      {silent.length > 0 ? (
        <section className={styles.section} aria-labelledby={silentId}>
          <h2 id={silentId}>{t('hasnt_asked_heading')}</h2>
          <ul className={styles.names} aria-label={t('hasnt_asked_caption')}>
            {silent.map((kid) => (
              <li key={kid.kid_id}>
                <UserText>{kid.display_name}</UserText>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
