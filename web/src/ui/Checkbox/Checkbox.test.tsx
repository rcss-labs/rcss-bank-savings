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
});
