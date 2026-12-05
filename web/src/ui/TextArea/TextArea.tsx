import { type ComponentProps, useId } from 'react';
import { cx } from '../cx';
import styles from './TextArea.module.css';

export type TextAreaProps = Omit<ComponentProps<'textarea'>, 'value' | 'maxLength'> & {
  value: string;
  maxLength: number;
};

const COUNTER_FROM = 0.8;

/** Shows "n / max" once the text passes 80% of the limit. */
export function TextArea({
  value,
  maxLength,
  className,
  'aria-describedby': describedBy,
  ...rest
}: TextAreaProps) {
  const counterId = useId();
  const showCounter = value.length > maxLength * COUNTER_FROM;
  const ids = [describedBy, showCounter ? counterId : undefined].filter(Boolean).join(' ');
  return (
    <div className={styles.wrap}>
      <textarea
        rows={3}
        {...rest}
        value={value}
        maxLength={maxLength}
        className={cx(styles.textarea, className)}
        {...(ids ? { 'aria-describedby': ids } : {})}
      />
      {showCounter ? (
        <span id={counterId} className={cx(styles.counter, value.length >= maxLength && styles.nearLimit)}>
          {value.length} / {maxLength}
        </span>
      ) : null}
    </div>
  );
}
