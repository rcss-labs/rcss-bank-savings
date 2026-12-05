import type { ComponentProps } from 'react';
import { BIDI_MARKS } from '@/lib/format/bidi';
import { cx } from '../cx';
import styles from './Money.module.css';

export type MoneyProps = Omit<ComponentProps<'bdi'>, 'children'> & {
  agorot: number;
  format: (agorot: number) => string;
  /** Show "+" before a positive amount. */
  signed?: boolean;
  /** 'auto' tints negative amounts; the sign carries the meaning, the colour only supports it. */
  tone?: 'auto' | 'plain';
};

export function Money({ agorot, format, signed = false, tone = 'auto', className, ...rest }: MoneyProps) {
  const text = signed && agorot > 0 ? `+${format(agorot)}` : format(agorot);
  return (
    <bdi
      {...rest}
      className={cx(
        styles.amount,
        tone === 'auto' && agorot < 0 && styles.negative,
        tone === 'auto' &&
          agorot > 0 &&
          (signed || text.replace(BIDI_MARKS, '').startsWith('+')) &&
          styles.positive,
        className,
      )}
    >
      {text}
    </bdi>
  );
}
