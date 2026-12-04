import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select';

describe('Select', () => {
  it('renders a native select with the given options and reports the choice', async () => {
    const onChange = vi.fn();
    render(
      <Select
        aria-label="Kid"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Avi' },
          { value: 'b', label: 'Bat' },
        ]}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Kid' });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Avi', 'Bat']);
    await userEvent.selectOptions(select, 'b');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(select).toHaveValue('b');
  });
});
