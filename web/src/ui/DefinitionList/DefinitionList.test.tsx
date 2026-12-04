import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DefinitionList } from './DefinitionList';

describe('DefinitionList', () => {
  it('renders each term with its description in a dl', () => {
    const { container } = render(
      <DefinitionList
        items={[
          { term: 'Rate', description: '4.50%' },
          { term: 'Ends', description: <strong>01/01/2027</strong> },
        ]}
      />,
    );
    expect(container.querySelector('dl')).not.toBeNull();
    expect(container.querySelectorAll('dt')).toHaveLength(2);
    expect(screen.getByText('Rate').tagName).toBe('DT');
    expect(screen.getByText('4.50%').tagName).toBe('DD');
    expect(screen.getByText('01/01/2027').closest('dd')).not.toBeNull();
  });
});
