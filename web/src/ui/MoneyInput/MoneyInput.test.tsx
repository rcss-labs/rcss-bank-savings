import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MoneyInput } from './MoneyInput';

// A tiny stand-in for lib/format parseMoney: "12.5" -> 1250, anything else -> null.
function parse(raw: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function Harness({ onChange }: { onChange: (value: number | null, raw: string) => void }) {
  const [value, setValue] = useState<number | null>(null);
  return (
    <MoneyInput
      aria-label="Amount"
      value={value}
      parse={parse}
      toText={toText}
      onChange={(next, raw) => {
        onChange(next, raw);
        setValue(next);
      }}
    />
  );
}

// Stand-in for lib/format amountText: 4000 -> "40.00".
const toText = (minorUnits: number) =>
  `${Math.trunc(minorUnits / 100)}.${String(minorUnits % 100).padStart(2, '0')}`;

describe('MoneyInput', () => {
  it('reports parsed agorot and keeps what was typed', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText('Amount');
    await userEvent.type(input, '12.5');
    expect(onChange).toHaveBeenLastCalledWith(1250, '12.5');
    expect(input).toHaveValue('12.5');
  });

  it('reports null for text the parser refuses', async () => {
    const onChange = vi.fn();
    render(<MoneyInput aria-label="Amount" value={null} parse={parse} toText={toText} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Amount'), 'abc');
    expect(onChange).toHaveBeenLastCalledWith(null, 'abc');
  });

  it('has a decimal keyboard hint and a shekel adornment', () => {
    render(<MoneyInput aria-label="Amount" value={null} parse={parse} toText={toText} onChange={() => {}} />);
    expect(screen.getByLabelText('Amount')).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByText('₪')).toBeInTheDocument();
  });

  it('shows an amount supplied from outside', () => {
    render(<MoneyInput aria-label="Amount" value={4000} parse={parse} toText={toText} onChange={() => {}} />);
    expect(screen.getByLabelText('Amount')).toHaveValue('40.00');
  });
});
