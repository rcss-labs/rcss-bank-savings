import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox';

describe('Checkbox', () => {
  it('is named by its label, and clicking the label toggles it', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="Keep me signed in" onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Keep me signed in' });
    await userEvent.click(screen.getByText('Keep me signed in'));
    expect(box).toBeChecked();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  // Layout is not computed in jsdom, so the rule is read from the stylesheet: a phone touch-target check in the
  // browser measures the input, not its label, so the input itself must be at least 44px.
  it('draws the input itself at the minimum touch-target size', () => {
    const css = readFileSync(`${import.meta.dirname}/Checkbox.module.css`, 'utf8');
    const box = /\.box\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(box).toMatch(/inline-size:\s*var\(--target-min\)/);
    expect(box).toMatch(/block-size:\s*var\(--target-min\)/);
  });
});
