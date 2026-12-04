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

  it('describes an option by its description without putting it in the name', () => {
    render(
      <RadioGroup
        legend="Tax"
        options={[{ value: 'a', label: 'Charge tax', description: 'New plan gets less' }]}
        value="a"
        onChange={() => {}}
      />,
    );
    const radio = screen.getByRole('radio', { name: 'Charge tax' });
    expect(radio).toHaveAccessibleDescription('New plan gets less');
  });
});
