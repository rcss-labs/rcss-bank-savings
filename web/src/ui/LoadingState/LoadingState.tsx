import { cx } from '../cx';
import styles from './LoadingState.module.css';

export type LoadingStateProps = { label: string; className?: string };

/** Placeholder blocks while a screen loads; the label is announced, the blocks are decoration. */
export function LoadingState({ label, className }: LoadingStateProps) {
  return (
    <div role="status" aria-busy="true" className={cx(styles.loading, className)}>
      <span className="sr-only">{label}</span>
      <div className={cx(styles.bar, styles.title)} aria-hidden="true" />
      <div className={styles.bar} aria-hidden="true" />
      <div className={styles.bar} aria-hidden="true" />
    </div>
  );
}
