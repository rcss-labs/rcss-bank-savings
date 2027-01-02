import { type ComponentProps, type ReactNode, use, useEffect, useLayoutEffect, useRef } from 'react';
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
  back?: { to: string; label: string };
  children?: ReactNode;
};

/** A screen's header and body. It renders the page h1, so the shell's `main` must contain it. */
export function Page({ title, titleIsUserText = false, actions, back, children, ...rest }: PageProps) {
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
    <div {...rest}>
      {back ? (
        <Link to={back.to} className={styles.back}>
          <BackIcon />
          {back.label}
        </Link>
      ) : null}
      <div className={styles.head}>
        <h1 ref={headingRef}>{titleIsUserText ? <bdi dir="auto">{title}</bdi> : title}</h1>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}
