import styles from './kid-rewards.module.css';

/** The short "nothing here yet" text inside a section; the section heading is already above it. */
export function SectionEmpty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className={styles.empty}>
      <h3>{title}</h3>
      <p className={styles.muted}>{hint}</p>
    </div>
  );
}
