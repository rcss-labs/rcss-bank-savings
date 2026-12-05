import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './ProgressBar.module.css';

export type ProgressBarTone = 'accent' | 'goal' | 'done';

export type ProgressBarProps = Omit<ComponentProps<'div'>, 'role' | 'children'> & {
  value: number;
  max: number;
  label: string;
  tone?: ProgressBarTone;
};

export function ProgressBar({ value, max, label, tone = 'accent', className, ...rest }: ProgressBarProps) {
  const clamped = Math.min(Math.max(value, 0), Math.max(max, 0));
  const percent = max > 0 ? (clamped / max) * 100 : 0;
  return (
    <div
      {...rest}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={clamped}
      aria-valuemax={max}
      className={cx(styles.track, tone !== 'accent' && styles[tone], className)}
    >
      <span className={styles.fill} style={{ inlineSize: `${percent}%` }} />
    </div>
  );
}
