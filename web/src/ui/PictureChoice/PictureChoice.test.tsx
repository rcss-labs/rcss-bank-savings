import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PictureChoice } from './PictureChoice';

const options = [
  { value: 'star', label: 'Star', picture: <svg data-testid="star-picture" /> },
  { value: 'bolt', label: 'Bolt', picture: <svg data-testid="bolt-picture" /> },
];

describe('PictureChoice', () => {
  it('is a radiogroup named by its legend, with the value checked', () => {
    render(<PictureChoice legend="Icon" options={options} value="bolt" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Icon' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bolt' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Star' })).not.toBeChecked();
  });

  it('reports the chosen value on click and on arrow keys', async () => {
    const onChange = vi.fn();
    render(<PictureChoice legend="Icon" options={options} value="star" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Bolt' }));
    expect(onChange).toHaveBeenLastCalledWith('bolt');
    screen.getByRole('radio', { name: 'Star' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('bolt');
  });

  // The invisible input covers the whole tile, so clicking anywhere on the tile chooses it.
  it('keeps the input above the tile so the whole tile is clickable', () => {
    const css = readFileSync(`${import.meta.dirname}/PictureChoice.module.css`, 'utf8');
    const radioInput = /\.radioInput\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(radioInput).toMatch(/z-index:\s*1\b/);
  });
});
