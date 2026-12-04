import { Button } from '../Button/Button';
import { Notice } from '../Notice/Notice';
import styles from './ErrorState.module.css';

export type ErrorStateProps = {
  title: string;
  detail?: string;
  onRetry?: () => void;
  /** Required with onRetry: the button text. */
  retryLabel?: string;
};

export function ErrorState({ title, detail, onRetry, retryLabel }: ErrorStateProps) {
  return (
    <div>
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
