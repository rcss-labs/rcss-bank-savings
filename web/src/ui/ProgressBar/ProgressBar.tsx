import { cx } from '../cx';
import styles from './ProgressBar.module.css';

export type ProgressBarProps = {
  value: number;
  max: number;
  label: string;
  className?: string;
};

export function ProgressBar({ value, max, label, className }: ProgressBarProps) {
  const clamped = Math.min(Math.max(value, 0), Math.max(max, 0));
  const percent = max > 0 ? (clamped / max) * 100 : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={clamped}
      aria-valuemax={max}
      className={cx(styles.track, className)}
    >
      <span className={styles.fill} style={{ inlineSize: `${percent}%` }} />
    </div>
  );
}
