import { useMemo, useState } from 'react';
import { listRecaps, type Recap } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, type Lang, LOCALE, useLanguage, useT } from '@/lib/i18n';
import { RecapView } from '@/rewards';
import { Button, Dialog, ErrorState, LoadingState } from '@/ui';
import styles from './kid-rewards.module.css';
import { kidRewardsMessages } from './messages';
import { SectionEmpty } from './SectionEmpty';

/** "November 2026", or "November" without the year, in the page language. */
export function monthName(month: string, lang: Lang, withYear: boolean): string {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE[lang], {
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(Date.UTC(year, monthNumber - 1, 1));
}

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
  const opened = newestFirst.find((recap) => recap.month === openMonth) ?? null;

  return (
    <section className={[styles.section, styles.recaps].join(' ')} aria-labelledby="kid-rewards-recaps">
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
        <ul className={styles.card}>
          {newestFirst.map((recap) => {
            const name = monthName(recap.month, lang, true);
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
      <RecapDialog recap={opened} lang={lang} onClose={() => setOpenMonth(null)} />
    </section>
  );
}

/** Kept mounted so the dialog can return focus to its opener when it closes. */
function RecapDialog({ recap, lang, onClose }: { recap: Recap | null; lang: Lang; onClose: () => void }) {
  const t = useT(kidRewardsMessages);
  const title = recap ? t('recap_dialog_title', { month: monthName(recap.month, lang, true) }) : '';
  return (
    <Dialog
      open={recap !== null}
      onClose={onClose}
      title={title}
      closeLabel={t('recap_close')}
      footer={<Button onClick={onClose}>{t('recap_got_it')}</Button>}
    >
      {recap ? <RecapView recap={recap} /> : null}
    </Dialog>
  );
}
