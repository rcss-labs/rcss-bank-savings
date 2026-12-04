import type { ReactNode } from 'react';
import type { IconName } from './nav';

const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9H4z" />,
  overview: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  'plan-types': <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />,
  liability: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  people: (
    <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M17 5.5a3 3 0 0 1 0 5.5M18 14c2 .6 3 2.6 3 6" />
  ),
  security: <path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />,
  rewards: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  account: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6" />,
};

export function NavIcon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

export function MoreIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ strokeWidth: 3 }}>
      <path d="M5 12h.1M12 12h.1M19 12h.1" />
    </svg>
  );
}
