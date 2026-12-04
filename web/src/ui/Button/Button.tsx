import { type ComponentProps, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../cx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'quiet';

/** The class names a button-looking element needs; LinkButton reuses them. */
export function buttonClassName(
  variant: ButtonVariant = 'primary',
  ...extra: Array<string | undefined>
): string {
  return cx(styles.button, variant !== 'primary' && styles[variant], ...extra);
}

export type ButtonProps = Omit<ComponentProps<'button'>, 'type'> & {
  variant?: ButtonVariant;
  /** While true the button is disabled, announces busy and keeps the width it had. */
  pending?: boolean;
  type?: 'button' | 'submit';
};

export function Button({
  variant = 'primary',
  pending = false,
  type = 'button',
  className,
  children,
  disabled,
  style,
  ref,
  ...rest
}: ButtonProps) {
  const ownRef = useRef<HTMLButtonElement | null>(null);
  const [lockedWidth, setLockedWidth] = useState<number | null>(null);

  // Measure just before the label changes ("Save" to "Saving") so the layout does not jump.
  useLayoutEffect(() => {
    if (!pending) {
      setLockedWidth(null);
      return;
    }
    const width = ownRef.current?.getBoundingClientRect().width ?? 0;
    setLockedWidth(width > 0 ? width : null);
  }, [pending]);

  return (
    <button
      {...rest}
      ref={(node) => {
        ownRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={buttonClassName(variant, pending ? styles.pending : undefined, className)}
      style={lockedWidth === null ? style : { ...style, minInlineSize: lockedWidth }}
    >
      {pending ? <span className={styles.spinner} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
