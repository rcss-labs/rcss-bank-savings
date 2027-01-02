// The explicit roles are needed: on narrow widths the rows are laid out with grid, and WebKit drops the
// implicit table roles then.
/** biome-ignore-all lint/a11y/noRedundantRoles: see above */
/** biome-ignore-all lint/a11y/useSemanticElements: see above */
import { type ReactNode, useId, useMemo } from 'react';
import type { Entry } from '@/lib/api';
import { buildStatement, type StatementRow } from '@/lib/entries/statement';
import { type Formatter, formatMonthName, useFormat } from '@/lib/format';
import { entries as entriesCatalog, entryKindKey, sourceKey, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Money, Tag, UserText } from '@/ui';
import { statementMessages } from './messages';
import styles from './Statement.module.css';

export type StatementProps = {
  /** Every entry of one plan, as `listEntries` returns them; the balance is computed from them. */
  entries: Entry[];
  /** Parents also see who recorded each entry. */
  audience: 'parent' | 'kid';
  /** What can be done with an entry; an actions column appears when this is given. */
  actionFor?: ((entry: Entry) => ReactNode) | undefined;
  /** The display name of a user, for "recorded by". */
  nameOf?: ((userId: number) => string | undefined) | undefined;
};

export function Statement({ entries, audience, actionFor, nameOf }: StatementProps) {
  const t = useT(statementMessages);
  const f = useFormat();
  const { lang } = useLanguage();
  const captionId = useId();
  const statement = useMemo(() => buildStatement(entries), [entries]);

  if (entries.length === 0) return <p className={styles.empty}>{t('empty')}</p>;

  const { totals } = statement;
  const footer = [
    { label: t('total_deposits'), amount: totals.deposits },
    { label: t('total_interest'), amount: totals.interest },
    { label: t('total_bonuses'), amount: totals.bonuses },
    { label: t('total_out'), amount: totals.takenOut },
  ].filter((line) => line.amount !== 0);
  const columns = [t('col_date'), t('col_description'), t('col_in'), t('col_out'), t('col_balance')];

  return (
    <div className={styles.statement}>
      <table className={styles.table} role="table" aria-labelledby={captionId}>
        <caption id={captionId} className="sr-only">
          {t('caption')}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((header, index) => (
              <th key={header} role="columnheader" scope="col" className={index > 1 ? styles.end : undefined}>
                {index > 1 ? <Figure>{header}</Figure> : header}
              </th>
            ))}
            {actionFor ? (
              <th role="columnheader" scope="col">
                <span className="sr-only">{t('col_actions')}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        {statement.months.map((month) => (
          <tbody key={month.rows[0]?.entry.id} role="rowgroup">
            <tr role="row" className={styles.month}>
              <th role="rowheader" scope="rowgroup" colSpan={2}>
                {formatMonthName(month.month, lang, true)}
              </th>
              <td role="cell" colSpan={actionFor ? 4 : 3} className={styles.end}>
                {t('month_in', { amount: f.money(month.cameIn) })}
              </td>
            </tr>
            {month.rows.map((row) => (
              <Row
                key={row.entry.id}
                row={row}
                f={f}
                audience={audience}
                actionFor={actionFor}
                nameOf={nameOf}
              />
            ))}
          </tbody>
        ))}
        <tfoot role="rowgroup">
          {[...footer, { label: t('col_balance'), amount: statement.balance }].map((line, index) => (
            <tr key={line.label} role="row" className={index === footer.length ? styles.total : undefined}>
              <th role="rowheader" scope="row" colSpan={4}>
                {line.label}
              </th>
              <td role="cell" className={styles.end}>
                <Figure>
                  <Money agorot={line.amount} format={f.money} tone="plain" />
                </Figure>
              </td>
              {actionFor ? <td role="cell" /> : null}
            </tr>
          ))}
        </tfoot>
      </table>
      {statement.hasReversals ? <p className={styles.note}>{t('reversed_note')}</p> : null}
    </div>
  );
}

/**
 * A box of one width for every amount and amount header. Inside it text ends on the right in both languages,
 * so that decimal points and shekel signs line up down a column.
 */
function Figure({ children }: { children: ReactNode }) {
  return <span className={styles.figure}>{children}</span>;
}

function Row({
  row: { entry, balance },
  f,
  audience,
  actionFor,
  nameOf,
}: { row: StatementRow; f: Formatter } & Omit<StatementProps, 'entries'>) {
  const t = useT(statementMessages);
  const tEntries = useT(entriesCatalog);
  const { lang } = useLanguage();
  const cancelled = entry.reversed || entry.kind === 'reversal';
  // Plain ink and no plus sign: the money in and money out columns already say which way it went.
  const amount = (
    <Figure>
      <Money agorot={entry.amount_agorot} format={f.money} tone="plain" />
    </Figure>
  );
  // Built here, not in a shared message: "Deposit, pocket money".
  const source =
    entry.kind === 'deposit' && entry.source
      ? `, ${tEntries(sourceKey(entry.source)).toLocaleLowerCase(lang)}`
      : '';
  const name = entry.created_by === null ? t('by_bank') : (nameOf?.(entry.created_by) ?? t('by_unknown'));

  return (
    <tr role="row" className={cancelled ? styles.cancelled : undefined}>
      <td role="cell" className={styles.date}>
        {f.date(entry.effective_date)}
      </td>
      <td role="cell" className={styles.description}>
        <span>
          {tEntries(entryKindKey(entry.kind))}
          {source}
          {entry.interest_month
            ? ` ${t('interest_for', { month: formatMonthName(entry.interest_month, lang, false) })}`
            : ''}
        </span>
        {entry.reversed ? (
          <>
            {' '}
            <Tag tone="neutral">{tEntries('reversed')}</Tag>
          </>
        ) : null}
        {entry.tax_waived ? (
          <>
            {' '}
            <Tag tone="accent">{tEntries('tax_waived')}</Tag>
          </>
        ) : null}
        {entry.note ? <UserText className={styles.sub}>{entry.note}</UserText> : null}
        {audience === 'parent' ? (
          <span className={styles.sub}>
            {t('recorded_by', { name: isolate(name) })}
            {', '}
            <bdi className={styles.moment}>{f.dateTime(entry.created_at)}</bdi>
          </span>
        ) : null}
      </td>
      <td role="cell" className={styles.in}>
        {entry.amount_agorot >= 0 ? amount : null}
      </td>
      <td role="cell" className={styles.out}>
        {entry.amount_agorot < 0 ? amount : null}
      </td>
      <td role="cell" className={styles.balance} data-label={t('col_balance')}>
        <Figure>
          <Money agorot={balance} format={f.money} tone="plain" />
        </Figure>
      </td>
      {actionFor ? (
        <td role="cell" className={styles.action}>
          {actionFor(entry)}
        </td>
      ) : null}
    </tr>
  );
}
