import type { Emblem } from '@/art';
import { useT } from '@/lib/i18n';
import styles from './GoalTrack.module.css';
import { chartMessages } from './messages';

const STEPS = Array.from({ length: 10 }, (_, index) => index);

/** A goal as ten steps, the one in progress partly filled. Amounts in agorot; whole-number maths only. */
export function GoalTrack({
  balance,
  goal,
  emblem,
}: {
  balance: number;
  goal: number;
  emblem?: Emblem | undefined;
}) {
  const t = useT(chartMessages);
  if (goal <= 0) return null;
  const saved = Math.min(Math.max(balance, 0), goal);
  // Rounded down, so that a goal never reads as reached before it is.
  const percent = (part: number) => Math.floor((part * 100) / goal);
  return (
    <div
      className={styles.track}
      data-emblem={emblem}
      role="progressbar"
      aria-label={t('goal_progress')}
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={saved}
      aria-valuetext={t('goal_percent', { percent: percent(saved) })}
    >
      {STEPS.map((step) => (
        <span key={step} className={styles.step}>
          <span
            className={styles.fill}
            style={{ inlineSize: `${percent(Math.min(Math.max(saved * 10 - step * goal, 0), goal))}%` }}
          />
        </span>
      ))}
    </div>
  );
}
