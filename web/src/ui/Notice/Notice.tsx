import type { ComponentProps } from 'react';
import { cx } from '../cx';
import { CheckIcon, ErrorIcon, InfoIcon, WarningIcon } from '../icons';
import styles from './Notice.module.css';

export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

export type NoticeProps = Omit<ComponentProps<'div'>, 'title'> & {
  tone: NoticeTone;
  title?: string;
};

const ICONS = { info: InfoIcon, success: CheckIcon, warning: WarningIcon, error: ErrorIcon } as const;

/** An icon, a border and text: colour is never the only signal. Errors interrupt (role alert). */
export function Notice({ tone, title, className, children, ...rest }: NoticeProps) {
  const Icon = ICONS[tone];
  return (
    <div
      {...rest}
      data-surface="light"
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(styles.notice, styles[tone], className)}
    >
      <Icon />
      <div className={styles.body}>
        {title ? <div className={styles.title}>{title}</div> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}
