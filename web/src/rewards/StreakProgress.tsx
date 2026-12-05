import type { StreakView } from '@/lib/api/types';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Card, UserText } from '@/ui';
import { rewardMessages } from './messages';
import styles from './StreakProgress.module.css';

type MarkState = 'counted' | 'now' | 'nowCounts' | 'todo';

const MARK_CLASS: Record<MarkState, string> = {
  counted: styles.counted ?? '',
  now: styles.now ?? '',
  nowCounts: `${styles.now ?? ''} ${styles.full ?? ''}`,
  todo: styles.todo ?? '',
};

const MARK_TEXT = {
  counted: 'mark_counted',
  now: 'mark_now',
  nowCounts: 'mark_now_counts',
  todo: 'mark_todo',
} as const;

function Tick() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

/** Which of the streak's months is counted, which is this month, and which are still to go. */
function markStates(streak: StreakView): MarkState[] {
  const thisMonthCounts = streak.needed_agorot <= 0;
  return Array.from({ length: streak.months }, (_, index) => {
    if (index < streak.run) return 'counted';
    if (index === streak.run) return thisMonthCounts ? 'nowCounts' : 'now';
    return 'todo';
  });
}

/** One streak: the rule, a row of month marks and the sentence that says where it stands. */
export function StreakProgress({ streak }: { streak: StreakView }) {
  const t = useT(rewardMessages);
  const format = useFormat();
  const share = streak.amount_agorot > 0 ? Math.min(streak.month_so_far_agorot / streak.amount_agorot, 1) : 0;
  const thisMonthCounts = streak.needed_agorot <= 0;
  const neededKey = streak.run === 0 ? 'streak_needed_first' : 'streak_needed';
  return (
    <Card role="article" className={styles.streak}>
      <h3 className={styles.name}>
        <UserText>{streak.name}</UserText>
      </h3>
      <ol className={styles.marks}>
        {markStates(streak).map((state, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed-length list that never reorders
          <li key={index} className={`${styles.mark} ${MARK_CLASS[state]}`}>
            {state === 'now' && (
              <i className={styles.fill} style={{ blockSize: `${Math.round(share * 100)}%` }} />
            )}
            {(state === 'counted' || state === 'nowCounts') && <Tick />}
            <span className="sr-only">{t(MARK_TEXT[state], { n: index + 1 })}</span>
          </li>
        ))}
      </ol>
      <p className={styles.sentence}>
        {t('streak_sentence', {
          run: streak.run,
          months: t('months_count', { count: streak.months }),
          amount: format.money(streak.amount_agorot),
        })}
      </p>
      <p>
        <span>{t('streak_so_far', { soFar: format.money(streak.month_so_far_agorot) })}</span>{' '}
        <span>
          {thisMonthCounts
            ? t('streak_counts')
            : t(neededKey, { needed: format.money(streak.needed_agorot) })}
        </span>
      </p>
      {(streak.bonus_agorot > 0 || streak.completions > 0) && (
        <div className={styles.pays}>
          {streak.bonus_agorot > 0 && (
            <span>{t('streak_pays', { bonus: format.money(streak.bonus_agorot) })}</span>
          )}
          {streak.completions > 0 && <span>{t('streak_completed', { count: streak.completions })}</span>}
        </div>
      )}
    </Card>
  );
}

/** A small key that names the three kinds of month mark in words; shown once under a list of streaks. */
export function StreakMarksKey() {
  const t = useT(rewardMessages);
  return (
    <p className={styles.key}>
      <span>
        <span className={`${styles.mark} ${styles.counted} ${styles.keyMark}`} aria-hidden="true">
          <Tick />
        </span>
        {t('key_counted')}
      </span>
      <span>
        <span className={`${styles.mark} ${styles.now} ${styles.keyMark}`} aria-hidden="true">
          <i className={styles.fill} style={{ blockSize: '60%' }} />
        </span>
        {t('key_now')}
      </span>
      <span>
        <span className={`${styles.mark} ${styles.now} ${styles.full} ${styles.keyMark}`} aria-hidden="true">
          <Tick />
        </span>
        {t('key_now_counts')}
      </span>
      <span>
        <span className={`${styles.mark} ${styles.todo} ${styles.keyMark}`} aria-hidden="true" />
        {t('key_todo')}
      </span>
    </p>
  );
}
