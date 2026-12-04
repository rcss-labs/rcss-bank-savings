import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './Tag.module.css';

export type TagTone = 'neutral' | 'accent' | 'positive' | 'warning' | 'negative';

export type TagProps = ComponentProps<'span'> & { tone?: TagTone };

/** A short status label; always text, so the colour never carries the meaning alone. */
export function Tag({ tone = 'neutral', className, ...rest }: TagProps) {
  return <span {...rest} className={cx(styles.tag, styles[tone], className)} />;
}
