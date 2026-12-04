import { cx } from '../cx';
import styles from './Money.module.css';

export type MoneyProps = {
  agorot: number;
  format: (agorot: number) => string;
  /** Show "+" before a positive amount. */
  signed?: boolean;
  /** 'auto' tints negative amounts; the sign carries the meaning, the colour only supports it. */
  tone?: 'auto' | 'plain';
  className?: string;
};

export function Money({ agorot, format, signed = false, tone = 'auto', className }: MoneyProps) {
  const text = signed && agorot > 0 ? `+${format(agorot)}` : format(agorot);
  return (
    <bdi className={cx(styles.amount, tone === 'auto' && agorot < 0 && styles.negative, className)}>
      {text}
    </bdi>
  );
}
