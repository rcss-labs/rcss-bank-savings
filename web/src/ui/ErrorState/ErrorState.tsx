import type { ComponentProps } from 'react';
import { Button } from '../Button/Button';
import { cx } from '../cx';
import { Notice } from '../Notice/Notice';
import styles from './ErrorState.module.css';

export type ErrorStateProps = Omit<ComponentProps<'div'>, 'title' | 'children'> & {
  title: string;
  detail?: string;
  onRetry?: () => void;
  /** Required with onRetry: the button text. */
  retryLabel?: string;
};

export function ErrorState({ title, detail, onRetry, retryLabel, className, ...rest }: ErrorStateProps) {
  return (
    <div {...rest} data-surface="light" className={cx(styles.state, className)}>
      <Notice tone="error" title={title}>
        {detail}
      </Notice>
      {onRetry && retryLabel ? (
        <div className={styles.retry}>
          <Button variant="secondary" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
