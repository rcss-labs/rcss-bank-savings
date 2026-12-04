import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setViewport } from '@/test/viewport';
import { type Column, DataList, type DataListProps } from './DataList';

type Entry = { id: number; kind: string; date: string; amount: string };

const rows: Entry[] = [
  { id: 1, kind: 'Deposit', date: '01/12/2026', amount: '+40.00' },
  { id: 2, kind: 'Interest', date: '02/12/2026', amount: '+0.30' },
];

const columns: Column<Entry>[] = [
  { key: 'kind', header: 'Kind', cell: (row) => row.kind, primary: true },
  { key: 'date', header: 'Date', cell: (row) => row.date },
  { key: 'amount', header: 'Amount', cell: (row) => row.amount, align: 'end' },
];

function renderList(
  overrides: Partial<Pick<DataListProps<Entry>, 'rows' | 'empty' | 'columns' | 'headingLevel'>> = {},
) {
  return render(
    <DataList
      caption="Entries"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowAction={(row) => <button type="button">Reverse {row.kind}</button>}
      actionsHeader="Actions"
      {...overrides}
    />,
  );
}

describe('DataList', () => {
  it('renders a table with a header per column on desktop', () => {
    renderList();
    const table = screen.getByRole('table', { name: 'Entries' });
    expect(within(table).getByText('Entries').tagName).toBe('CAPTION');
    for (const column of columns) {
      const header = within(table).getByRole('columnheader', { name: column.header });
      expect(header).toHaveAttribute('scope', 'col');
    }
    expect(within(table).getAllByRole('row')).toHaveLength(rows.length + 1);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it("renders a list on phone with every column's label and value in each row", () => {
    setViewport('phone');
    renderList();
    expect(screen.queryByRole('table')).toBeNull();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(rows.length);
    rows.forEach((row, index) => {
      const item = items[index] as HTMLElement;
      // The primary column is the heading, the others are label/value pairs.
      expect(within(item).getByRole('heading', { name: row.kind })).toBeInTheDocument();
      for (const column of columns.filter((c) => !c.primary)) {
        const term = within(item).getByText(column.header);
        expect(term.tagName).toBe('DT');
        expect(term.nextElementSibling).toHaveTextContent(String(column.cell(row)));
      }
    });
  });

  it('switches when the viewport changes', async () => {
    renderList();
    expect(screen.getByRole('table')).toBeInTheDocument();
    const { act } = await import('@testing-library/react');
    act(() => setViewport('phone'));
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(rows.length);
    act(() => setViewport('desktop'));
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('shows the empty content with no rows', () => {
    renderList({ rows: [], empty: <p>Nothing here</p> });
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('row actions are reachable in both layouts', () => {
    const desktop = renderList();
    expect(screen.getByRole('button', { name: 'Reverse Deposit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reverse Interest' })).toBeInTheDocument();
    desktop.unmount();

    setViewport('phone');
    renderList();
    const first = screen.getAllByRole('listitem')[0] as HTMLElement;
    expect(within(first).getByRole('button', { name: 'Reverse Deposit' })).toBeInTheDocument();
  });

  it('marks the phone list with an explicit list role', () => {
    setViewport('phone');
    renderList();
    expect(screen.getByRole('list', { name: 'Entries' })).toHaveAttribute('role', 'list');
  });

  it('uses the requested heading level on phones', () => {
    setViewport('phone');
    renderList({ headingLevel: 4 });
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(rows.length);
  });

  it('treats the first column as the heading when none is marked primary', () => {
    setViewport('phone');
    renderList({ columns: columns.map(({ primary: _primary, ...rest }) => rest) });
    expect(screen.getByRole('heading', { name: 'Deposit' })).toBeInTheDocument();
  });
});
