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

  it('wraps each pair in a row', () => {
    const { container } = render(
      <DefinitionList
        items={[
          { term: 'Rate', description: '4.50%' },
          { term: 'Ends', description: '01/01/2027' },
        ]}
      />,
    );
    const terms = container.querySelectorAll('dt');
    expect(terms).toHaveLength(2);
    terms.forEach((term) => {
      const row = term.parentElement;
      expect(row?.tagName).toBe('DIV');
      expect(row?.className).toMatch(/row/);
      expect(row?.querySelector('dd')).toBe(term.nextElementSibling);
      expect(row).toHaveTextContent(term.textContent ?? '');
    });
  });

  it('marks a total row', () => {
    render(
      <DefinitionList
        items={[
          { term: 'Rate', description: '4.50%' },
          { term: 'Total', description: '£10.00', total: true },
        ]}
      />,
    );
    expect(screen.getByText('Total').parentElement?.className).toMatch(/total/);
    expect(screen.getByText('Rate').parentElement?.className).not.toMatch(/total/);
  });
});
