import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card';

describe('Card', () => {
  it('renders its children and forwards className', () => {
    render(
      <Card className="extra" data-testid="card">
        Inside
      </Card>,
    );
    expect(screen.getByTestId('card')).toHaveTextContent('Inside');
    expect(screen.getByTestId('card')).toHaveClass('extra');
  });
});
