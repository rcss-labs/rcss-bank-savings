import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../cx';
import styles from './DefinitionList.module.css';

export type DefinitionListProps = Omit<ComponentProps<'dl'>, 'children'> & {
  items: { term: string; description: ReactNode; total?: boolean }[];
};

/** A ledger: each term, dotted leader, then its description. A total item is set off as the last line. */
export function DefinitionList({ items, className, ...rest }: DefinitionListProps) {
  return (
    <dl {...rest} className={cx(styles.list, className)}>
      {items.map((item) => (
        <div key={item.term} className={cx(styles.row, item.total && styles.total)}>
          <dt className={styles.term}>{item.term}</dt>
          <dd className={styles.description}>{item.description}</dd>
        </div>
      ))}
    </dl>
  );
}
