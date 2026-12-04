import type { ReactNode } from 'react';
import { cx } from '../cx';
import { useMediaQuery } from '../useMediaQuery';
import styles from './DataList.module.css';

export type Column<T> = {
  key: string;
  header: string;
  cell(row: T): ReactNode;
  align?: 'start' | 'end';
  /** The column that titles a row in the phone layout (the first column when none is marked). */
  primary?: boolean;
};

export type DataListProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey(row: T): string | number;
  caption: string;
  /** Shown instead of the table or list when there are no rows. */
  empty?: ReactNode;
  rowAction?(row: T): ReactNode;
  /** Header text for the actions column (screen readers only); required for a labelled column. */
  actionsHeader?: string;
  className?: string;
};

/** A table from 720 px up, a list of cards below. Only one of them is in the DOM. */
export function DataList<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  rowAction,
  actionsHeader,
  className,
}: DataListProps<T>) {
  const wide = useMediaQuery('(min-width: 720px)');

  if (rows.length === 0) return <>{empty ?? null}</>;

  if (wide) {
    return (
      <table className={cx(styles.table, className)}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.align === 'end' ? styles.end : undefined}>
                {column.header}
              </th>
            ))}
            {rowAction ? (
              <th scope="col">
                <span className="sr-only">{actionsHeader}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.key} className={column.align === 'end' ? styles.end : undefined}>
                  {column.cell(row)}
                </td>
              ))}
              {rowAction ? (
                <td>
                  <div className={styles.actions}>{rowAction(row)}</div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const primary = columns.find((column) => column.primary) ?? columns[0];
  const others = columns.filter((column) => column !== primary);
  return (
    <ul aria-label={caption} className={cx(styles.list, className)}>
      {rows.map((row) => (
        <li key={rowKey(row)} className={styles.item}>
          {primary ? <h3 className={styles.itemTitle}>{primary.cell(row)}</h3> : null}
          <dl className={styles.pairs}>
            {others.map((column) => (
              <div key={column.key} className={styles.pair}>
                <dt>{column.header}</dt>
                <dd>{column.cell(row)}</dd>
              </div>
            ))}
          </dl>
          {rowAction ? <div className={styles.itemActions}>{rowAction(row)}</div> : null}
        </li>
      ))}
    </ul>
  );
}
