import { useMemo, useState } from 'react';
import { listRecaps } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { formatMonthName } from '@/lib/format';
import { common, errorMessage, errors, useLanguage, useT } from '@/lib/i18n';
import { Button, ErrorState, LoadingState } from '@/ui';
import { RecapDialog } from '../kid-home-strip/RecapDialog';
import styles from './kid-rewards.module.css';
import { kidRewardsMessages } from './messages';
import { SectionEmpty } from './SectionEmpty';

/** The monthly recap list (newest first) and the recap dialog it opens. Reading a recap never marks it seen. */
export function Recaps({ kidId }: { kidId: number }) {
  const t = useT(kidRewardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const { lang } = useLanguage();
  const recaps = useLoad((signal) => listRecaps(kidId, signal), [kidId]);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const newestFirst = useMemo(
    () => [...(recaps.data ?? [])].sort((a, b) => b.month.localeCompare(a.month)),
    [recaps.data],
  );
  const opened = newestFirst.find((recap) => recap.month === openMonth);

  return (
    <section className={styles.section} aria-labelledby="kid-rewards-recaps">
      <h2 id="kid-rewards-recaps">{t('section_recaps')}</h2>
      {recaps.status === 'loading' && !recaps.data ? <LoadingState label={tCommon('loading')} /> : null}
      {recaps.status === 'error' && recaps.error ? (
        <ErrorState
          title={errorMessage(tErrors, recaps.error)}
          onRetry={recaps.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {recaps.data && newestFirst.length === 0 ? (
        <SectionEmpty title={t('no_recaps_title')} hint={t('no_recaps_hint')} />
      ) : null}
      {newestFirst.length > 0 ? (
        <ul className={styles.recapList}>
          {newestFirst.map((recap) => {
            const name = formatMonthName(recap.month, lang, true);
            return (
              <li key={recap.month} className={styles.recapRow}>
                <span className={styles.strong}>{name}</span>
                <Button
                  variant="secondary"
                  aria-label={t('recap_open_named', { month: name })}
                  onClick={() => setOpenMonth(recap.month)}
                >
                  {t('recap_open')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <RecapDialog recap={opened} open={opened !== undefined} onDismiss={() => setOpenMonth(null)} />
    </section>
  );
}
