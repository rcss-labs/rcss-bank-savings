import type { ReactNode, Ref } from 'react';
import type { PreviewRow } from './ReviewSlip';
import { Rows } from './ReviewSlip';
import styles from './StepFlow.module.css';

export type ReceiptProps = {
  title: string;
  rows: PreviewRow[];
  /** The one large figure at the foot, for example the new balance. */
  totalLabel: string;
  /** Left out, label and all, when the figure is not known. */
  total: ReactNode | undefined;
  foot?: ReactNode;
  /** The plan's stamp, in the top corner. */
  stamp?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
};

/** The record of what was done, on paper with a torn edge. */
export function Receipt({ title, rows, totalLabel, total, foot, stamp, headingRef }: ReceiptProps) {
  return (
    <div className={styles.receiptShadow}>
      <section className={styles.receipt}>
        {stamp ? <div className={styles.stamp}>{stamp}</div> : null}
        <h2 ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        <Rows rows={rows} />
        <div className={styles.end}>
          {total === undefined ? null : (
            <>
              <p className={styles.small}>{totalLabel}</p>
              <p className={styles.receiptFigure}>{total}</p>
            </>
          )}
          {foot ? <div className={styles.small}>{foot}</div> : null}
        </div>
      </section>
    </div>
  );
}
