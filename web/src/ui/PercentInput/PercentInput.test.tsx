import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PercentInput } from './PercentInput';

// Stand-in for a percent parser: "4.5" -> 450 basis points.
function parse(raw: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

// Stand-in for lib/format amountText: 4000 -> "40.00".
const toText = (minorUnits: number) =>
  `${Math.trunc(minorUnits / 100)}.${String(minorUnits % 100).padStart(2, '0')}`;

describe('PercentInput', () => {
  it('reports parsed basis points with the raw text', async () => {
    const onChange = vi.fn();
    render(<PercentInput aria-label="Rate" value={null} parse={parse} toText={toText} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Rate'), '4');
    expect(onChange).toHaveBeenLastCalledWith(400, '4');
  });

  it('has a decimal keyboard hint, a percent adornment and shows an outside value', () => {
    render(<PercentInput aria-label="Rate" value={450} parse={parse} toText={toText} onChange={() => {}} />);
    const input = screen.getByLabelText('Rate');
    expect(input).toHaveAttribute('inputmode', 'decimal');
    expect(input).toHaveValue('4.50');
    expect(screen.getByText('%')).toBeInTheDocument();
  });
});
