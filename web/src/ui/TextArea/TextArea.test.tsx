import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TextArea } from './TextArea';

describe('TextArea', () => {
  it('shows no counter below 80% of the limit', () => {
    render(<TextArea aria-label="Note" maxLength={100} value={'x'.repeat(80)} onChange={() => {}} />);
    expect(screen.queryByText(/\/ 100/)).toBeNull();
  });

  it('shows "n / max" once past 80% of the limit', () => {
    render(<TextArea aria-label="Note" maxLength={100} value={'x'.repeat(81)} onChange={() => {}} />);
    expect(screen.getByText('81 / 100')).toBeInTheDocument();
  });

  it('describes the textarea with the counter', () => {
    render(<TextArea aria-label="Note" maxLength={10} value="123456789" onChange={() => {}} />);
    const describedBy = screen.getByRole('textbox').getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)).toHaveTextContent('9 / 10');
  });
});
