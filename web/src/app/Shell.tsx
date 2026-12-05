import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { useLocation } from '@/lib/router';
import { Notice, UserText, useMediaQuery } from '@/ui';
import { AppLink } from './AppLink';
import { useFlash } from './flash';
import { app } from './messages';
import { MoreIcon, NavIcon } from './NavIcon';
import { isNavCurrent, type NavItem, navItems } from './nav';
import styles from './Shell.module.css';
import { useMe } from './session';

/** The bottom bar holds up to four items; with more, the first three stay and the rest go behind More. */
const BAR_CAPACITY = 4;
const BAR_ITEMS_WITH_MORE = 3;

function Brand() {
  const t = useT(app);
  return (
    <span className={styles.brand}>
      <span className={styles.brandMark} aria-hidden="true">
        ₪
      </span>
      <span>{t('app_name')}</span>
    </span>
  );
}

function NavLinks({ items, pathname }: { items: NavItem[]; pathname: string }) {
  const t = useT(app);
  return items.map((item) => (
    <li key={item.name}>
      <AppLink to={item.to} current={isNavCurrent(item, pathname)} className={styles.link}>
        <NavIcon name={item.icon} />
        <span>{t(item.labelKey)}</span>
      </AppLink>
    </li>
  ));
}

function BottomBar({ items, pathname }: { items: NavItem[]; pathname: string }) {
  const t = useT(app);
  const [open, setOpen] = useState(false);
  const sheetId = useId();
  const navRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const hasMore = items.length > BAR_CAPACITY;
  const barItems = hasMore ? items.slice(0, BAR_ITEMS_WITH_MORE) : items;
  const moreItems = hasMore ? items.slice(BAR_ITEMS_WITH_MORE) : [];
  const moreIsCurrent = moreItems.some((item) => isNavCurrent(item, pathname));

  // Going anywhere closes the sheet; so do Escape and a tap outside it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pathname is the trigger, not a value used inside
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape closes the open More sheet
    <nav
      ref={navRef}
      className={styles.bottomBar}
      aria-label={t('main_navigation')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          moreRef.current?.focus();
        }
      }}
    >
      <ul className={styles.list}>
        <NavLinks items={barItems} pathname={pathname} />
        {hasMore ? (
          <li>
            <button
              ref={moreRef}
              type="button"
              className={styles.moreButton}
              aria-expanded={open}
              aria-controls={sheetId}
              aria-current={moreIsCurrent ? 'true' : undefined}
              onClick={() => setOpen((current) => !current)}
            >
              <MoreIcon />
              <span>{t('more')}</span>
            </button>
          </li>
        ) : null}
      </ul>
      {hasMore && open ? (
        <ul id={sheetId} className={styles.sheet}>
          <NavLinks items={moreItems} pathname={pathname} />
        </ul>
      ) : null}
    </nav>
  );
}

/** The signed-in layout: navigation for the role, the page area (`main`), and a skip link. */
export function Shell({ children, formPage = false }: { children: ReactNode; formPage?: boolean }) {
  const me = useMe();
  const t = useT(app);
  const { pathname } = useLocation();
  const wide = useMediaQuery('(min-width: 1024px)');
  const { flash, settle } = useFlash();
  const items = navItems(me.role).filter((item) => item.enabled);

  // `flash` is a dependency on purpose: a notice shown without navigating must be marked as seen on this page, not the next.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the flash changes
  useEffect(() => settle(pathname), [pathname, flash, settle]);

  return (
    <div className={styles.shell}>
      <a href="#main" className={styles.skip}>
        {t('skip_to_content')}
      </a>
      {wide ? (
        <aside className={styles.sidebar}>
          <Brand />
          <nav aria-label={t('main_navigation')}>
            <ul className={styles.list}>
              <NavLinks items={items} pathname={pathname} />
            </ul>
          </nav>
          <div className={styles.whoBlock}>
            {t('signed_in_as')} <UserText>{me.display_name}</UserText>
          </div>
        </aside>
      ) : null}
      <div className={styles.body}>
        {wide ? null : (
          <header className={styles.topbar}>
            <Brand />
            <span className={styles.who}>
              <UserText>{me.display_name}</UserText>
            </span>
          </header>
        )}
        <main
          id="main"
          tabIndex={-1}
          className={formPage ? `${styles.main} ${styles.mainForm}` : styles.main}
        >
          {flash ? (
            <Notice tone="success" className={styles.flash}>
              {flash.message}
            </Notice>
          ) : null}
          {children}
        </main>
      </div>
      {wide || formPage ? null : <BottomBar items={items} pathname={pathname} />}
    </div>
  );
}

/** Signed-out and forced-password-change layout: the brand and the page, no navigation. */
export function BareShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <div className={styles.body}>
        <header className={styles.topbar}>
          <Brand />
        </header>
        <main className={`${styles.main} ${styles.mainBare}`}>{children}</main>
      </div>
    </div>
  );
}
