import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextInput } from './TextInput';

describe('TextInput', () => {
  it('forwards DOM attributes and reports changes', async () => {
    const onChange = vi.fn();
    render(<TextInput aria-label="Name" maxLength={5} onChange={onChange} className="extra" />);
    const input = screen.getByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'abc');
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(input).toHaveAttribute('maxlength', '5');
    expect(input).toHaveClass('extra');
  });
});
