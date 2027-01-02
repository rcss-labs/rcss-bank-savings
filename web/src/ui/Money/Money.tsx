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
  /** Set the shekel sign and the agorot at half size; the text is unchanged. */
  figure?: boolean;
};

const FIGURE_PIECES = /(₪|[.,]\d{2}(?!\d))/;

function renderFigure(text: string) {
  return text.split(FIGURE_PIECES).map((piece, index) => {
    if (piece === '₪')
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one formatted amount never reorder
        <span key={index} className={styles.unit}>
          {piece}
        </span>
      );
    if (/^[.,]\d{2}$/.test(piece))
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one formatted amount never reorder
        <span key={index} className={styles.minor}>
          {piece}
        </span>
      );
    return piece;
  });
}

export function Money({
  agorot,
  format,
  signed = false,
  tone = 'auto',
  figure = false,
  className,
  ...rest
}: MoneyProps) {
  const text = signed && agorot > 0 ? `+${format(agorot)}` : format(agorot);
  return (
    <bdi
      {...rest}
      className={cx(
        styles.amount,
        figure && styles.figure,
        tone === 'auto' && agorot < 0 && styles.negative,
        tone === 'auto' &&
          agorot > 0 &&
          (signed || text.replace(BIDI_MARKS, '').startsWith('+')) &&
          styles.positive,
        className,
      )}
    >
      {figure ? renderFigure(text) : text}
    </bdi>
  );
}
