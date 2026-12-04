import { type ReactNode, useId } from 'react';
import { common, useT } from '@/lib/i18n';
import { Button, Notice, Spinner } from '@/ui';
import { moneyFormMessages } from './messages';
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
  rows: PreviewRow[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** Said before there is a preview. */
  emptyText: string;
  /** Replaces the default heading. */
  title?: string;
  /** A line about this particular preview, shown above the standing note. */
  extraNote?: string;
  /** The refusal, translated; shown instead of the figures. `retry` is set when the failure was not a rule. */
  error?: { message: string; retry?: () => void };
};

/** What will happen, from the dry run: refreshing keeps the last figures dimmed, refused replaces them with the reason. */
export function PreviewPanel({ rows, status, emptyText, error, title, extraNote }: PreviewPanelProps) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const headingId = useId();
  const refused = status === 'error' && error !== undefined;
  const loading = status === 'loading';
  const facts = rows.filter((row) => !row.emphasis);
  const totals = rows.filter((row) => row.emphasis);
  const panelClass = [styles.panel, loading ? styles.refreshing : '', refused ? styles.refused : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={panelClass}
      aria-labelledby={headingId}
      aria-busy={loading}
      {...(refused ? {} : { 'aria-live': 'polite' as const })}
    >
      {loading ? (
        <div className={styles.status}>
          <Spinner label={t('preview_refreshing')} />
        </div>
      ) : null}
      <h2 id={headingId}>{title ?? t('preview_title')}</h2>
      {refused ? (
        <Notice tone="error" title={error.retry ? t('preview_unavailable') : t('preview_refused')}>
          {error.message}
          {error.retry ? (
            <div className={styles.retry}>
              <Button variant="secondary" onClick={error.retry}>
                {tCommon('retry')}
              </Button>
            </div>
          ) : null}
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
      {extraNote && !refused ? <p className={styles.extraNote}>{extraNote}</p> : null}
      <p className={styles.note}>{t('preview_note')}</p>
    </section>
  );
}
