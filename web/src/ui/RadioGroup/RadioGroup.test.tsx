import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup } from './RadioGroup';

const options = [
  { value: 'charge', label: 'Charge tax' },
  { value: 'waive', label: 'Waive the tax' },
];

describe('RadioGroup', () => {
  it('is a labelled group with the selected option checked', () => {
    render(<RadioGroup legend="Tax" options={options} value="waive" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Tax' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Waive the tax' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Charge tax' })).not.toBeChecked();
  });

  it('reports the chosen value', async () => {
    const onChange = vi.fn();
    render(<RadioGroup legend="Tax" options={options} value="waive" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Charge tax' }));
    expect(onChange).toHaveBeenCalledWith('charge');
  });
});
