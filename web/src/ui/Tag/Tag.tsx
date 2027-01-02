import type { ComponentProps, ReactElement } from 'react';
import { cx } from '../cx';
import { CheckIcon, CloseIcon, WarningIcon } from '../icons';
import styles from './Tag.module.css';

export type TagTone = 'neutral' | 'accent' | 'positive' | 'warning' | 'negative';

export type TagProps = ComponentProps<'span'> & { tone?: TagTone };

const ICONS: Partial<Record<TagTone, () => ReactElement>> = {
  positive: CheckIcon,
  warning: WarningIcon,
  negative: CloseIcon,
};

/** A short status label; always text, so the colour never carries the meaning alone. */
export function Tag({ tone = 'neutral', className, children, ...rest }: TagProps) {
  const Icon = ICONS[tone];
  return (
    <span {...rest} data-surface="light" className={cx(styles.tag, styles[tone], className)}>
      {Icon ? <Icon /> : null}
      {children}
    </span>
  );
}
