import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Point } from '@/lib/api/types';
import { formatDate, formatMoney } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { DIR } from '@/lib/i18n';
import { renderWithLang } from '@/test/render';
import { GrowthChart } from './GrowthChart';

const history: Point[] = [
  { date: '2026-06-05', balance: 8000 },
  { date: '2026-09-01', balance: 15710 },
  { date: '2026-11-01', balance: 23710 },
  { date: '2026-12-02', balance: 31260 },
];
const projection: Point[] = [
  { date: '2026-12-04', balance: 31260 },
  { date: '2027-03-04', balance: 52000 },
  { date: '2027-06-05', balance: 71000 },
];
const goal = 90000;
const maturesOn = '2027-06-05';

const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ');

function renderChart(lang: Lang, props: Partial<Parameters<typeof GrowthChart>[0]> = {}) {
  const view = renderWithLang(
    <GrowthChart history={history} projection={projection} goal={goal} maturesOn={maturesOn} {...props} />,
    lang,
  );
  const svg = view.container.querySelector('svg') as SVGSVGElement;
  svg.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 328,
    height: 220,
    right: 328,
    bottom: 220,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  return { ...view, svg };
}

function chartGroup(lang: Lang) {
  return screen.getByRole('group', { name: lang === 'he' ? 'גרף הצמיחה של הכסף' : 'Growth of the money' });
}

function readout() {
  return screen.getByTestId('chart-readout');
}

describe.each(['he', 'en'] as const)('GrowthChart (%s)', (lang) => {
  it('draws a solid history path and a dashed projection path', () => {
    const { svg } = renderChart(lang);
    const solid = svg.querySelector('path[data-series="history"]');
    const dashed = svg.querySelector('path[data-series="projection"]');
    expect(solid).not.toBeNull();
    expect(solid?.getAttribute('stroke-dasharray')).toBeNull();
    expect(dashed?.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('names both series in a legend', () => {
    renderChart(lang);
    const legend = screen.getByTestId('chart-legend');
    expect(legend.textContent).toMatch(lang === 'he' ? /היסטוריה/ : /History/);
    expect(legend.textContent).toMatch(lang === 'he' ? /תחזית/ : /Projection/);
  });

  it("the read-out shows today's balance at first", () => {
    renderChart(lang);
    expect(plain(readout().textContent)).toContain(plain(formatMoney(31260, lang)));
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-12-04', lang)));
    expect(readout()).toHaveAttribute('aria-live', 'polite');
  });

  it('clicking the plot selects the nearest point and the read-out describes it', () => {
    const { svg } = renderChart(lang);
    // The plot spans 328 px; the far left is the first point.
    fireEvent.pointerDown(svg, { clientX: 0, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(svg, { clientX: 0, clientY: 100, pointerId: 1 });
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-06-05', lang)));
    expect(plain(readout().textContent)).toContain(plain(formatMoney(8000, lang)));
    expect(svg.querySelector('[data-selected-marker]')).not.toBeNull();
    expect(svg.querySelector('[data-selected-guide]')).not.toBeNull();
  });

  it('dragging moves the selection and it stays after the finger lifts', () => {
    const { svg } = renderChart(lang);
    fireEvent.pointerDown(svg, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 328, pointerId: 1 });
    fireEvent.pointerUp(svg, { clientX: 328, pointerId: 1 });
    expect(plain(readout().textContent)).toContain(plain(formatDate('2027-06-05', lang)));
  });

  it('arrow keys move the selection and End jumps to the maturity point', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    const group = chartGroup(lang);
    group.focus();
    await user.keyboard('{ArrowLeft}');
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-12-02', lang)));
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(plain(readout().textContent)).toContain(plain(formatDate('2027-03-04', lang)));
    await user.keyboard('{End}');
    expect(plain(readout().textContent)).toContain(plain(formatDate('2027-06-05', lang)));
    await user.keyboard('{Home}');
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-06-05', lang)));
  });

  it('the earlier and later buttons move the selection', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    const buttons = within(screen.getByTestId('chart-stepper')).getAllByRole('button');
    await user.click(buttons[0] as HTMLElement);
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-12-02', lang)));
    await user.click(buttons[1] as HTMLElement);
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-12-04', lang)));
  });

  it('a projected point is described as a projection', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    chartGroup(lang).focus();
    await user.keyboard('{End}');
    expect(readout().textContent).toMatch(lang === 'he' ? /תחזית/ : /projection/i);
    await user.keyboard('{Home}');
    expect(readout().textContent).toMatch(lang === 'he' ? /שנרשמה/ : /recorded/i);
  });

  it('the table lists every point with its date and balance', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    await user.click(screen.getByText(lang === 'he' ? 'הצגה כטבלה' : 'Show as a table'));
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 4 + 3);
    expect(plain(table.textContent)).toContain(plain(formatMoney(71000, lang)));
    expect(plain(table.textContent)).toContain(plain(formatDate('2026-06-05', lang)));
  });

  it('renders a goal line with its amount', () => {
    const { svg } = renderChart(lang);
    const label = svg.querySelector('text[data-goal-label]');
    expect(plain(label?.textContent ?? null)).toContain(plain(formatMoney(goal, lang)));
    expect(svg.querySelector('line[data-goal-line]')).not.toBeNull();
  });

  it('one point and no projection renders without NaN', () => {
    const { container } = renderChart(lang, {
      history: [{ date: '2026-12-04', balance: 0 }],
      projection: [],
      goal: undefined,
      maturesOn: undefined,
    });
    expectNoNaN(container);
  });

  it('a plan with a goal, a matured projection and a balance above the goal renders without NaN', () => {
    const { container } = renderChart(lang, {
      projection: [{ date: '2026-12-04', balance: 31260 }],
      goal: 20000,
    });
    expectNoNaN(container);
  });

  it('all-zero balances render a flat line on the zero axis', () => {
    const { svg, container } = renderChart(lang, {
      history: [
        { date: '2026-11-01', balance: 0 },
        { date: '2026-12-04', balance: 0 },
      ],
      projection: [],
      goal: undefined,
      maturesOn: undefined,
    });
    expectNoNaN(container);
    const path = svg.querySelector('path[data-series="history"]')?.getAttribute('d') ?? '';
    const ys = [...path.matchAll(/[ML]\s*[\d.]+[ ,]([\d.]+)/g)].map((match) => match[1]);
    expect(new Set(ys).size).toBe(1);
    const zeroLabel = [...svg.querySelectorAll('text')].find((text) => text.textContent === '0');
    expect(zeroLabel).toBeDefined();
    expect(zeroLabel?.getAttribute('y')).not.toBeNull();
  });

  it('amounts and dates follow the language while the axis stays left to right', () => {
    const { container, svg } = renderChart(lang);
    expect(document.documentElement.dir).toBe(DIR[lang]);
    expect(container.querySelector('[dir="ltr"]')?.contains(svg)).toBe(true);
    expect(plain(screen.getByTestId('chart-readout').textContent)).toContain(plain(formatMoney(31260, lang)));
    expect(svg.querySelector('title')?.textContent).toBe(
      lang === 'he' ? 'גרף יתרה לאורך זמן' : 'Balance over time',
    );
  });

  it('sizes the svg in real pixels so text is not scaled', () => {
    const { svg } = renderChart(lang);
    const width = svg.getAttribute('width');
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${width} ${svg.getAttribute('height')}`);
  });
});

function expectNoNaN(container: HTMLElement) {
  for (const element of container.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      expect(attribute.value, `${element.tagName}@${attribute.name}`).not.toMatch(/NaN|undefined|Infinity/);
    }
  }
}
