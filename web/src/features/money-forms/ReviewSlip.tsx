import { type ReactNode, type Ref, useId } from 'react';
import styles from './StepFlow.module.css';

export type PreviewRow = {
  label: string;
  value: ReactNode;
  /** A bold total line under a rule. */
  emphasis?: boolean;
  /** A small line of explanation under the label. */
  hint?: string;
};

export type ReviewSlipProps = {
  title: string;
  rows: PreviewRow[];
  /** Receives focus when the step opens. */
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
};

export function Rows({ rows }: { rows: PreviewRow[] }) {
  return (
    <dl className={styles.rows}>
      {rows.map((row) => (
        <div key={row.label} className={row.emphasis ? styles.total : styles.row}>
          <dt>
            {row.label}
            {row.hint ? <span className={styles.hint}>{row.hint}</span> : null}
          </dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What is about to be recorded, as one slip to read before confirming. */
export function ReviewSlip({ title, rows, headingRef, children }: ReviewSlipProps) {
  const id = useId();
  return (
    <section className={styles.slip} aria-labelledby={id}>
      <h2 id={id} ref={headingRef} tabIndex={-1}>
        {title}
      </h2>
      <Rows rows={rows} />
      {children}
    </section>
  );
}
