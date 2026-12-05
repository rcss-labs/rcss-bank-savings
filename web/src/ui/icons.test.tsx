import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { ErrorIcon, InboxIcon } from '.';

function iconPathData(icon: ReactElement): string | null | undefined {
  const { container } = render(icon);
  const svgs = container.querySelectorAll('svg.icon');
  expect(svgs).toHaveLength(1);
  expect(svgs[0]?.getAttribute('aria-hidden')).toBe('true');
  return svgs[0]?.querySelector('path')?.getAttribute('d');
}

describe('icons for redesigned notices and empty states', () => {
  it('ErrorIcon draws the circled exclamation', () => {
    expect(iconPathData(<ErrorIcon />)).toBe('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v6M12 16.5h.1');
  });

  it('InboxIcon draws the tray', () => {
    expect(iconPathData(<InboxIcon />)).toBe('M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5');
  });
});
