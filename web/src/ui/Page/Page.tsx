import { type ComponentProps, type ReactNode, use, useEffect, useLayoutEffect, useRef } from 'react';
import type { Emblem } from '@/art';
import { cx } from '../cx';
import { BackIcon } from '../icons';
import { LinkContext } from '../LinkButton/LinkContext';
import styles from './Page.module.css';

/** Set when the previous page's heading had focus as it unmounted, so the next page's heading takes focus over. */
let headingHadFocus = false;

export type PageProps = Omit<ComponentProps<'div'>, 'title'> & {
  title: string;
  /** The title is typed by a person (a kid or plan name): isolate it so its direction cannot disturb the page. */
  titleIsUserText?: boolean;
  actions?: ReactNode;
  /** Something beside the title and the line under it: a plan's stamp. */
  lead?: ReactNode;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  /** What the top band holds under the title: the page's key figure and its main actions. */
  band?: ReactNode;
  /** The header's colour: the green band, the slim white header, the mint kid header or a plan's family. */
  tone?: 'brand' | 'plain' | 'kid' | Emblem;
  children?: ReactNode;
};

/** A screen's header and body. It renders the page h1, so the shell's `main` must contain it. */
export function Page({
  title,
  titleIsUserText = false,
  actions,
  lead,
  subtitle,
  back,
  band,
  tone = 'plain',
  children,
  ...rest
}: PageProps) {
  const emblem = tone === 'brand' || tone === 'plain' || tone === 'kid' ? undefined : tone;
  const Link = use(LinkContext);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Runs before paint, so focus moves to the new heading before the old one's focus would be lost to the body.
  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (!heading) return;
    if (headingHadFocus) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    headingHadFocus = false;
    return () => {
      headingHadFocus = document.activeElement === heading;
    };
  }, []);

  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <div
      {...rest}
      className={cx(styles.page, rest.className)}
      data-page=""
      data-tone={emblem ? 'emblem' : tone}
      data-emblem={emblem}
    >
      <div className={styles.top} data-surface={tone === 'brand' ? 'brand' : undefined}>
        <div className={styles.inner}>
          {back ? (
            <Link to={back.to} className={styles.back}>
              <BackIcon />
              {back.label}
            </Link>
          ) : null}
          <div className={styles.head}>
            <div className={styles.title}>
              {lead}
              <div>
                <h1 ref={headingRef}>{titleIsUserText ? <bdi dir="auto">{title}</bdi> : title}</h1>
                {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
              </div>
            </div>
            {actions ? <div className={styles.actions}>{actions}</div> : null}
          </div>
          {band ? <div className={styles.band}>{band}</div> : null}
        </div>
      </div>
      <div className={cx(styles.inner, styles.content)}>{children}</div>
    </div>
  );
}
