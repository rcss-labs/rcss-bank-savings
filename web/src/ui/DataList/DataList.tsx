import type { HTMLAttributes, ReactNode } from 'react';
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

type RowActions<T> =
  | { rowAction?: undefined; actionsHeader?: undefined }
  | {
      rowAction(row: T): ReactNode;
      /** Header text for the actions column (screen readers only). */
      actionsHeader: string;
    };

export type DataListProps<T> = Omit<HTMLAttributes<HTMLElement>, 'children'> &
  RowActions<T> & {
    columns: Column<T>[];
    rows: T[];
    rowKey(row: T): string | number;
    caption: string;
    /** Shown instead of the table or list when there are no rows. */
    empty?: ReactNode;
    /** Level of the row heading in the phone layout; pick the one that follows the screen's headings. */
    headingLevel?: 2 | 3 | 4;
    /** The width in px from which the table fits; a table with many wide columns needs more than the default. */
    tableFrom?: number;
  };

/** A table from `tableFrom` (720 px) up, a list of cards below. Only one of them is in the DOM. */
export function DataList<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  rowAction,
  actionsHeader,
  headingLevel = 3,
  tableFrom = 720,
  className,
  ...rest
}: DataListProps<T>) {
  const wide = useMediaQuery(`(min-width: ${tableFrom}px)`);

  if (rows.length === 0) return <>{empty ?? null}</>;

  if (wide) {
    return (
      <div className={styles.tableWrap}>
        <table {...rest} className={cx(styles.table, className)}>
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
      </div>
    );
  }

  const Heading = `h${headingLevel}` as const;
  const primary = columns.find((column) => column.primary) ?? columns[0];
  const others = columns.filter((column) => column !== primary);
  return (
    // biome-ignore lint/a11y/noRedundantRoles: list-style: none makes WebKit drop the implicit list role
    <ul {...rest} role="list" aria-label={caption} className={cx(styles.list, className)}>
      {rows.map((row) => (
        <li key={rowKey(row)} className={styles.item}>
          {primary ? <Heading className={styles.itemTitle}>{primary.cell(row)}</Heading> : null}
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
