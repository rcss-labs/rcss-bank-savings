import { Fragment, type ReactNode } from 'react';
import { cx } from '../cx';
import styles from './DefinitionList.module.css';

export type DefinitionListProps = {
  items: { term: string; description: ReactNode }[];
  className?: string;
};

/** Two columns from 720 px, stacked below. */
export function DefinitionList({ items, className }: DefinitionListProps) {
  return (
    <dl className={cx(styles.list, className)}>
      {items.map((item) => (
        <Fragment key={item.term}>
          <dt className={styles.term}>{item.term}</dt>
          <dd className={styles.description}>{item.description}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
