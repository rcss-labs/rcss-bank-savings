import type { ReactNode } from 'react';
import { cx } from '../cx';
import { CheckIcon, InfoIcon, WarningIcon } from '../icons';
import styles from './Notice.module.css';

export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

export type NoticeProps = {
  tone: NoticeTone;
  title?: string;
  className?: string;
  children?: ReactNode;
};

const ICONS = { info: InfoIcon, success: CheckIcon, warning: WarningIcon, error: WarningIcon } as const;

/** An icon, a border and text: colour is never the only signal. Errors interrupt (role alert). */
export function Notice({ tone, title, className, children }: NoticeProps) {
  const Icon = ICONS[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx(styles.notice, styles[tone], className)}>
      <Icon />
      <div className={styles.body}>
        {title ? <div className={styles.title}>{title}</div> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}
