import type { CSSProperties } from 'react';
import type { StreakView } from '@/lib/api/types';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { UserText } from '@/ui';
import { rewardMessages } from './messages';
import styles from './StreakProgress.module.css';

type MarkState = 'counted' | 'now' | 'nowCounts' | 'todo';

const MARK_CLASS: Record<MarkState, string> = {
  counted: styles.counted ?? '',
  now: styles.now ?? '',
  nowCounts: styles.nowCounts ?? '',
  todo: styles.todo ?? '',
};

const MARK_TEXT = {
  counted: 'mark_counted',
  now: 'mark_now',
  nowCounts: 'mark_now_counts',
  todo: 'mark_todo',
} as const;

const KEY_TEXT = {
  counted: 'key_counted',
  now: 'key_now',
  nowCounts: 'key_now_counts',
  todo: 'key_todo',
} as const;

function Tick() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

export type StreakMarksProps = {
  months: number;
  /** Months already counted. */
  run: number;
  /** The month in progress: how far it is (0 to 1) and whether it already counts. Left out for a closed month. */
  current?: { share: number; counts: boolean };
};

/** One round stamp per required month: counted, this month so far (when `current` is given) or still to go. */
export function StreakMarks({ months, run, current }: StreakMarksProps) {
  const t = useT(rewardMessages);
  const states = Array.from({ length: months }, (_, index): MarkState => {
    if (index < run) return 'counted';
    if (index === run && current) return current.counts ? 'nowCounts' : 'now';
    return 'todo';
  });
  return (
    <ol className={styles.marks}>
      {states.map((state, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed-length list that never reorders
        <li key={index} className={MARK_CLASS[state]}>
          <span
            className={styles.dot}
            style={
              state === 'now' ? ({ '--share': (current?.share ?? 0) * 100 } as CSSProperties) : undefined
            }
          >
            {(state === 'counted' || state === 'nowCounts') && <Tick />}
          </span>
          <span className="sr-only">{t(MARK_TEXT[state], { n: index + 1 })}</span>
        </li>
      ))}
    </ol>
  );
}

/** A one-time rule that has paid is finished for this kid: nothing more to count. */
export const isFinishedOnce = (streak: StreakView) => !streak.repeats && streak.completions > 0;

/** One streak: the rule, a row of month marks and the sentence that says where it stands. `compact` shrinks the marks and drops the bonus line. */
export function StreakProgress({ streak, compact = false }: { streak: StreakView; compact?: boolean }) {
  const t = useT(rewardMessages);
  const format = useFormat();
  const finished = isFinishedOnce(streak);
  const share = streak.amount_agorot > 0 ? Math.min(streak.month_so_far_agorot / streak.amount_agorot, 1) : 0;
  const thisMonthCounts = streak.needed_agorot <= 0;
  const neededKey = streak.run === 0 ? 'streak_needed_first' : 'streak_needed';
  return (
    <article className={`${styles.streak} ${compact ? styles.compact : ''}`}>
      <h3 className={styles.name}>
        <UserText>{streak.name}</UserText>
      </h3>
      {finished ? (
        <p className={styles.sentence}>{t('streak_done')}</p>
      ) : (
        <>
          <StreakMarks months={streak.months} run={streak.run} current={{ share, counts: thisMonthCounts }} />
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
        </>
      )}
      {!compact && (streak.bonus_agorot > 0 || streak.completions > 0) && (
        <div className={styles.pays}>
          {streak.bonus_agorot > 0 && (
            <span>{t('streak_pays', { bonus: format.money(streak.bonus_agorot) })}</span>
          )}
          {streak.completions > 0 && <span>{t('streak_completed', { count: streak.completions })}</span>}
        </div>
      )}
    </article>
  );
}

/** A small key that names the three kinds of month mark in words; shown once under a list of streaks. */
export function StreakMarksKey() {
  const t = useT(rewardMessages);
  return (
    <p className={styles.key}>
      {(['counted', 'now', 'nowCounts', 'todo'] as const).map((state) => (
        <span key={state}>
          <span className={MARK_CLASS[state]} aria-hidden="true">
            <span
              className={styles.dot}
              style={state === 'now' ? ({ '--share': 60 } as CSSProperties) : undefined}
            >
              {(state === 'counted' || state === 'nowCounts') && <Tick />}
            </span>
          </span>
          {t(KEY_TEXT[state])}
        </span>
      ))}
    </p>
  );
}
