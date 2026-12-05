import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DateInput } from './DateInput';

describe('DateInput', () => {
  it('is a native date input carrying min and max', () => {
    render(
      <DateInput
        aria-label="Date"
        value="2026-12-04"
        min="2026-12-01"
        max="2026-12-31"
        onChange={() => {}}
      />,
    );
    const input = screen.getByLabelText('Date');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('min', '2026-12-01');
    expect(input).toHaveAttribute('max', '2026-12-31');
    expect(input).toHaveValue('2026-12-04');
  });

  it('reports the new value as a string', () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Date" value="2026-12-04" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-10' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-10');
  });
});
