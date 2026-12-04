import { type ComponentProps, Fragment, type ReactNode } from 'react';
import { cx } from '../cx';
import styles from './DefinitionList.module.css';

export type DefinitionListProps = Omit<ComponentProps<'dl'>, 'children'> & {
  items: { term: string; description: ReactNode }[];
};

/** Two columns from 720 px, stacked below. */
export function DefinitionList({ items, className, ...rest }: DefinitionListProps) {
  return (
    <dl {...rest} className={cx(styles.list, className)}>
      {items.map((item) => (
        <Fragment key={item.term}>
          <dt className={styles.term}>{item.term}</dt>
          <dd className={styles.description}>{item.description}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
