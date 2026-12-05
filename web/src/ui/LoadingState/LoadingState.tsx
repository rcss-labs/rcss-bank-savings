import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './LoadingState.module.css';

export type LoadingStateProps = Omit<ComponentProps<'div'>, 'children'> & { label: string };

/** Placeholder blocks while a screen loads; the label is announced, the blocks are decoration. */
export function LoadingState({ label, className, ...rest }: LoadingStateProps) {
  return (
    <div {...rest} role="status" aria-busy="true" className={cx(styles.loading, className)}>
      <span className="sr-only">{label}</span>
      <div className={cx(styles.bar, styles.title)} aria-hidden="true" />
      <div className={styles.bar} aria-hidden="true" />
      <div className={styles.bar} aria-hidden="true" />
    </div>
  );
}
