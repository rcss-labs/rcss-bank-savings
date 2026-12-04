import type { MouseEvent } from 'react';
import { useLocation, useNavigate } from '@/lib/router';
import type { LinkComponentProps } from '@/ui';

/** The router link as `ui/` expects it: keeps className and other anchor attributes; `current` overrides aria-current. */
export function AppLink({ to, current, onClick, ...rest }: LinkComponentProps & { current?: boolean }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isCurrent = current ?? to.split(/[?#]/)[0] === pathname;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const plainLeftClick =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    const opensHere = !rest.target || rest.target === '_self';
    if (event.defaultPrevented || !plainLeftClick || !opensHere) return;
    event.preventDefault();
    navigate(to);
  };

  return <a {...rest} href={to} onClick={handleClick} aria-current={isCurrent ? 'page' : undefined} />;
}
