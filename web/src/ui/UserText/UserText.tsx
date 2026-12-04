import type { HTMLAttributes } from 'react';
import { cx } from '../cx';
import styles from './UserText.module.css';

export type UserTextProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
  children: string;
  as?: 'span' | 'p' | 'strong';
};

/** Text typed by a person (names, notes): its direction is its own and long words wrap. */
export function UserText({ children, as: Element = 'span', className, ...rest }: UserTextProps) {
  return (
    <Element {...rest} className={cx(styles.userText, className)}>
      <bdi dir="auto" className={styles.userText}>
        {children}
      </bdi>
    </Element>
  );
}
