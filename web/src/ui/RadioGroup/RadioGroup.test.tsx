import { readFileSync } from 'node:fs';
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

  // Layout is not computed in jsdom, so the rule is read from the stylesheet: a phone touch-target check in the
  // browser measures the input, not its label, so the input itself must be at least 44px.
  it('draws the radio input itself at the minimum touch-target size', () => {
    const css = readFileSync(`${import.meta.dirname}/RadioGroup.module.css`, 'utf8');
    const radio = /\.radio\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(radio).toMatch(/inline-size:\s*var\(--target-min\)/);
    expect(radio).toMatch(/block-size:\s*var\(--target-min\)/);
  });

  // In forced-colors mode author colours are dropped, so the checked state must be drawn with system colours.
  it('keeps the checked state visible in forced-colors mode', () => {
    const css = readFileSync(`${import.meta.dirname}/RadioGroup.module.css`, 'utf8');
    const forced = /@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
    expect(forced).toMatch(/forced-color-adjust:\s*none/);
    expect(forced).toMatch(/Highlight\b/);
    expect(forced).toMatch(/HighlightText/);
  });

  it('stacks options by default', () => {
    const { container } = render(
      <RadioGroup legend="Tax" options={options} value="waive" onChange={() => {}} />,
    );
    const optionList = container.querySelector('.options');
    expect(optionList).toHaveClass('options');
    expect(optionList).not.toHaveClass('row');
  });

  it('lays options side by side when layout is row', () => {
    const { container } = render(
      <RadioGroup legend="Tax" options={options} value="waive" onChange={() => {}} layout="row" />,
    );
    expect(container.querySelector('.options')).toHaveClass('row');
  });

  it('shows a disabled radio as unavailable', () => {
    const css = readFileSync(`${import.meta.dirname}/RadioGroup.module.css`, 'utf8');
    expect(css).toMatch(/\.radio:disabled[^{]*\{[^}]*cursor:\s*not-allowed[^}]*opacity:/);
  });
});
