import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './ConfirmBar.module.css';

export type ConfirmBarProps = ComponentProps<'div'>;

/** Cancel then confirm. Fixed to the bottom on phones, an inline row on desktop. */
export function ConfirmBar({ className, ...rest }: ConfirmBarProps) {
  return <div {...rest} data-surface="light" className={cx(styles.bar, className)} />;
}
