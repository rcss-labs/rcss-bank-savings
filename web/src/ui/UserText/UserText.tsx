import { cx } from '../cx';
import styles from './UserText.module.css';

export type UserTextProps = {
  children: string;
  as?: 'span' | 'p' | 'strong';
  className?: string;
};

/** Text typed by a person (names, notes): its direction is its own and long words wrap. */
export function UserText({ children, as: Element = 'span', className }: UserTextProps) {
  return (
    <Element className={cx(styles.userText, className)}>
      <bdi dir="auto" className={styles.userText}>
        {children}
      </bdi>
    </Element>
  );
}
