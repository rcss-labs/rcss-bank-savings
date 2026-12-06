import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../cx';
import { InboxIcon } from '../icons';
import styles from './EmptyState.module.css';

export type EmptyStateProps = Omit<ComponentProps<'div'>, 'title' | 'children'> & {
  title: string;
  /** What to do next, in a sentence. */
  children?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({ title, children, action, className, ...rest }: EmptyStateProps) {
  return (
    <div {...rest} className={cx(styles.state, className)}>
      <InboxIcon />
      <h2 className={styles.title}>{title}</h2>
      {children ? <p className={styles.description}>{children}</p> : null}
      {action}
    </div>
  );
}
