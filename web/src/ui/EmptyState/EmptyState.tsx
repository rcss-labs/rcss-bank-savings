import type { ReactNode } from 'react';
import { cx } from '../cx';
import styles from './EmptyState.module.css';

export type EmptyStateProps = {
  title: string;
  /** What to do next, in a sentence. */
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cx(styles.state, className)}>
      <h2 className={styles.title}>{title}</h2>
      {children ? <p className={styles.description}>{children}</p> : null}
      {action}
    </div>
  );
}
