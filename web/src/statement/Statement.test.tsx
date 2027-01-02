import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { renderWithLang } from '@/test/render';
import { Statement } from './Statement';

const entry = (overrides: Partial<Entry>): Entry => ({
  id: 1,
  plan_id: 1,
  kind: 'deposit',
  amount_agorot: 5000,
  source: 'pocket_money',
  effective_date: '2026-06-01',
  interest_month: null,
  reverses_entry_id: null,
  group_id: null,
  profit_part_agorot: null,
  tax_rate_bp: null,
  tax_waived: false,
  note: '',
  created_by: 7,
  created_at: '2026-06-01T10:00:00Z',
  reversed: false,
  ...overrides,
});

const list: Entry[] = [
  entry({ id: 1, note: '<b>birthday</b>' }),
  entry({
    id: 2,
    kind: 'interest',
    amount_agorot: 25,
    source: null,
    created_by: null,
    interest_month: '2026-06-01',
    effective_date: '2026-07-01',
  }),
  entry({ id: 3, amount_agorot: 700, effective_date: '2026-07-02', reversed: true }),
  entry({
    id: 4,
    kind: 'reversal',
    amount_agorot: -700,
    source: null,
    reverses_entry_id: 3,
    effective_date: '2026-07-03',
  }),
];

const plain = (text: string | null) => (text ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\s‎‏]+/g, ' ');
const money = (agorot: number) => plain(formatMoney(agorot, 'en'));
const rowOf = (text: string | RegExp) => screen.getByText(text).closest('tr') as HTMLElement;
const cellsOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => plain(cell.textContent));

describe('Statement', () => {
  it('says so when the plan has no entries', () => {
    renderWithLang(<Statement entries={[]} audience="kid" />, 'en');
    expect(screen.getByText('There are no entries in this plan yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('is a table with column headers, a row group per month and the money that came in', () => {
    renderWithLang(<Statement entries={list} audience="kid" />, 'en');
    const table = screen.getByRole('table', { name: 'Plan entries, newest first' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Date', 'Description', 'Money in', 'Money out', 'Balance']);
    // thead, July, June, tfoot
    expect(within(table).getAllByRole('rowgroup')).toHaveLength(4);
    expect(plain(rowOf('July 2026').textContent)).toContain(`${money(25)} in`);
    expect(plain(rowOf('June 2026').textContent)).toContain(`${money(5000)} in`);
  });

  it('puts money in or out and the running balance on each row', () => {
    renderWithLang(<Statement entries={list} audience="kid" />, 'en');
    expect(cellsOf(rowOf('<b>birthday</b>')).slice(2, 5)).toEqual([money(5000), '', money(5000)]);
    expect(cellsOf(rowOf(/for June/)).slice(2, 5)).toEqual([money(25), '', money(5025)]);
    expect(cellsOf(rowOf('Reversal')).slice(2, 5)).toEqual(['', money(-700), money(5025)]);
    expect(screen.getByText(/for June/)).toBeInTheDocument();
  });

  it('ends with totals that add up to the balance, leaving reversed entries out', () => {
    renderWithLang(<Statement entries={list} audience="kid" />, 'en');
    const total = (label: string) =>
      plain(screen.getByRole('rowheader', { name: label }).nextElementSibling?.textContent ?? '');
    expect(total('Deposits')).toBe(money(5000));
    expect(total('Interest')).toBe(money(25));
    expect(total('Balance')).toBe(money(5025));
    expect(screen.queryByRole('rowheader', { name: 'Bonuses' })).toBeNull();
    expect(screen.getByText(/cancel each other/)).toBeInTheDocument();
  });

  it('tells a parent who recorded each entry, and a kid nothing about it', () => {
    const nameOf = (id: number) => (id === 7 ? 'Dana' : undefined);
    const parent = renderWithLang(<Statement entries={list} audience="parent" nameOf={nameOf} />, 'en');
    expect(plain(rowOf('<b>birthday</b>').textContent)).toMatch(/Recorded by Dana/);
    expect(plain(rowOf(/for June/).textContent)).toMatch(/Recorded by The bank/);
    parent.unmount();
    renderWithLang(<Statement entries={list} audience="kid" nameOf={nameOf} />, 'en');
    expect(screen.queryByText(/Recorded by|Dana/)).toBeNull();
  });

  it('adds an action column only when actions are given', () => {
    renderWithLang(
      <Statement
        entries={list}
        audience="parent"
        actionFor={(e) => (e.id === 1 ? <button type="button">Reverse it</button> : null)}
      />,
      'en',
    );
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(within(rowOf('<b>birthday</b>')).getByRole('button', { name: 'Reverse it' })).toBeInTheDocument();
  });

  it('dims reversed entries without striking them, and tags the one that was reversed', () => {
    const { container } = renderWithLang(<Statement entries={list} audience="kid" />, 'en');
    expect(container.querySelector('s')).toBeNull();
    expect(screen.getAllByText('Reversed')).toHaveLength(1);
    // The tag follows the description on its line.
    expect(screen.getByText('Reversed').parentElement).toHaveTextContent('Deposit, pocket money Reversed');
  });

  it.each([
    ['en', 'Deposit, pocket money'],
    ['he', 'הפקדה, דמי כיס'],
  ] as const)('joins the kind and source with a comma (%s)', (lang, text) => {
    const { container } = renderWithLang(<Statement entries={[entry({})]} audience="kid" />, lang);
    expect(container.textContent).toContain(text);
    expect(container.textContent).not.toContain('·');
  });

  it('keeps the shekel sign after the number inside the Hebrew month line', () => {
    renderWithLang(<Statement entries={[entry({})]} audience="kid" />, 'he');
    expect(screen.getByText(/נכנסו/).textContent).toBe(`נכנסו ${formatMoney(5000, 'he')}`);
  });

  it('speaks Hebrew', () => {
    renderWithLang(<Statement entries={list} audience="kid" />, 'he');
    expect(screen.getByRole('table', { name: 'הרשומות של התוכנית, מהחדשה לישנה' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'זכות' })).toBeInTheDocument();
  });
});
