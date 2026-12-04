import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './Card.module.css';

export type CardProps = ComponentProps<'div'>;

export function Card({ className, ...rest }: CardProps) {
  return <div {...rest} className={cx(styles.card, className)} />;
}
