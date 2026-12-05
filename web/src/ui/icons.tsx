import type { ReactNode } from 'react';

function Icon({ children, flip }: { children: ReactNode; flip?: boolean }) {
  return (
    <svg
      className={flip ? 'icon icon-flip' : 'icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const WarningIcon = () => (
  <Icon>
    <path d="M12 4l9 16H3zM12 10v4M12 17h.1" />
  </Icon>
);
export const ErrorIcon = () => (
  <Icon>
    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v6M12 16.5h.1" />
  </Icon>
);
export const InboxIcon = () => (
  <Icon>
    <path d="M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5" />
  </Icon>
);
export const InfoIcon = () => (
  <Icon>
    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.1" />
  </Icon>
);
export const CheckIcon = () => (
  <Icon>
    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const BackIcon = () => (
  <Icon flip>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
