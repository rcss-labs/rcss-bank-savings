import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './LoadingState.module.css';

export type LoadingStateProps = Omit<ComponentProps<'div'>, 'children'> & { label: string };

/** A turning ring with its label beside it; the ring is decoration, the label is announced. */
export function LoadingState({ label, className, ...rest }: LoadingStateProps) {
  return (
    <div {...rest} role="status" aria-busy="true" className={cx(styles.loading, className)}>
      <span className={styles.ring} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
