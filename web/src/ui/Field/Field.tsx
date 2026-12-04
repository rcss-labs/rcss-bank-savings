import { cloneElement, type ReactElement, useId } from 'react';
import { cx } from '../cx';
import { WarningIcon } from '../icons';
import styles from './Field.module.css';

type ControlProps = {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false' | 'grammar' | 'spelling';
};

export type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  /** Exactly one control; Field wires its id, description and invalid state. */
  children: ReactElement<ControlProps>;
};

export function Field({ label, hint, error, className, children }: FieldProps) {
  const generatedId = useId();
  const controlId = children.props.id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [
    children.props['aria-describedby'],
    hint ? hintId : undefined,
    error ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  const control = cloneElement(children, {
    id: controlId,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(error ? { 'aria-invalid': true } : {}),
  });

  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={controlId} className={styles.label}>
        {label}
      </label>
      {hint ? (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
      {control}
      {error ? (
        <div id={errorId} role="alert" className={styles.error}>
          <WarningIcon />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
