import { type ReactNode, useId } from 'react';
import { Notice, Spinner } from '@/ui';
import styles from './PreviewPanel.module.css';

export type PreviewRow = {
  label: string;
  value: ReactNode;
  /** A bold total line under a rule. */
  emphasis?: boolean;
  /** A small line of explanation under the label. */
  hint?: string;
};

export type PreviewPanelProps = {
  title: string;
  rows: PreviewRow[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** Said before there is a preview. */
  emptyText: string;
  refreshingText: string;
  /** The refusal, translated; shown instead of the figures. */
  error?: { title: string; message: string };
  note?: string;
};

/** What will happen, from the dry run: refreshing keeps the last figures dimmed, refused replaces them with the reason. */
export function PreviewPanel({
  title,
  rows,
  status,
  emptyText,
  refreshingText,
  error,
  note,
}: PreviewPanelProps) {
  const headingId = useId();
  const refused = status === 'error' && error !== undefined;
  const loading = status === 'loading';
  const facts = rows.filter((row) => !row.emphasis);
  const totals = rows.filter((row) => row.emphasis);
  const panelClass = [styles.panel, loading ? styles.refreshing : '', refused ? styles.refused : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section className={panelClass} aria-labelledby={headingId} aria-live="polite" aria-busy={loading}>
      {loading ? (
        <div className={styles.status}>
          <Spinner label={refreshingText} />
        </div>
      ) : null}
      <h2 id={headingId}>{title}</h2>
      {refused ? (
        <Notice tone="error" title={error.title}>
          {error.message}
        </Notice>
      ) : rows.length === 0 ? (
        loading ? null : (
          <p>{emptyText}</p>
        )
      ) : (
        <div className={`${styles.figures} ${loading ? styles.stale : ''}`}>
          <dl className={styles.facts}>
            {facts.map((row) => (
              <div key={row.label} className={styles.pair}>
                <dt>
                  {row.label}
                  {row.hint ? <span className={styles.hint}>{row.hint}</span> : null}
                </dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          {totals.map((row) => (
            <div key={row.label} className={styles.total}>
              <span>{row.label}</span>
              <span>{row.value}</span>
            </div>
          ))}
        </div>
      )}
      {note ? <p className={styles.note}>{note}</p> : null}
    </section>
  );
}
