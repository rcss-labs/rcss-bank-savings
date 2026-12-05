import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UserText } from './UserText';

describe('UserText', () => {
  it('wraps long unbroken text and isolates direction', () => {
    const { container } = render(<UserText>{'א'.repeat(70)}</UserText>);
    const bdi = container.querySelector('bdi');
    expect(bdi).not.toBeNull();
    expect(bdi).toHaveAttribute('dir', 'auto');
    expect(bdi?.className).toMatch(/userText/);
    expect(bdi).toHaveTextContent('א'.repeat(70));
  });

  it('renders inside the requested element', () => {
    const { container } = render(<UserText as="strong">Name</UserText>);
    expect(container.querySelector('strong > bdi')).toHaveTextContent('Name');
  });
});
