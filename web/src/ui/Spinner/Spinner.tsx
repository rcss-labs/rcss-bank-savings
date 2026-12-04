import { cx } from '../cx';
import styles from './Spinner.module.css';

export type SpinnerProps = { label: string; className?: string };

/** A turning ring with its text, so a stopped animation still says what is happening. */
export function Spinner({ label, className }: SpinnerProps) {
  return (
    <span role="status" className={cx(styles.spinner, className)}>
      <span className={styles.ring} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
