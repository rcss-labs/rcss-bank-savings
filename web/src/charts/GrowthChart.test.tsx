import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Point } from '@/lib/api/types';
import { formatDate, formatMoney } from '@/lib/format';
import { BIDI_MARKS } from '@/lib/format/bidi';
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

// The chart strips the formatter's direction marks, so both sides of a comparison lose them.
const plain = (text: string | null) => (text ?? '').replace(BIDI_MARKS, '').replace(/\s+/g, ' ');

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
  return screen.getByRole('slider', { name: lang === 'he' ? 'גרף הצמיחה של הכסף' : 'Growth of the money' });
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

  it('shows only the legend entries it is given, and a custom description', () => {
    renderChart(lang, { legend: { projection: 'Chosen deposit' }, description: 'A what-if line' });
    const legend = screen.getByTestId('chart-legend');
    expect(legend.textContent).toBe('Chosen deposit');
    expect(legend.textContent).not.toMatch(/History|היסטוריה/);
    expect(document.querySelector('svg desc')?.textContent).toBe('A what-if line');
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

  it('describes today as the current balance, not a projection', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    chartGroup(lang).focus();
    await user.keyboard('{ArrowLeft}{ArrowRight}');
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-12-04', lang)));
    expect(readout().textContent).toMatch(lang === 'he' ? /יתרה נוכחית/ : /current balance/);
    expect(readout().textContent).not.toMatch(lang === 'he' ? /תחזית/ : /projection/i);
  });

  it('a matured plan describes its only post-history point as the current balance', async () => {
    const user = userEvent.setup();
    renderChart(lang, { projection: [{ date: '2026-12-04', balance: 31260 }], goal: undefined });
    chartGroup(lang).focus();
    await user.keyboard('{End}');
    expect(readout().textContent).toMatch(lang === 'he' ? /יתרה נוכחית/ : /current balance/);
  });

  it('exposes the chart as a slider whose value text is the read-out', async () => {
    const user = userEvent.setup();
    renderChart(lang);
    const slider = chartGroup(lang);
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '6');
    expect(slider).toHaveAttribute('aria-valuenow', '4');
    slider.focus();
    await user.keyboard('{End}');
    expect(slider).toHaveAttribute('aria-valuenow', '6');
    expect(slider.getAttribute('aria-valuetext')).toBe(readout().textContent);
  });

  it('keeps the selected date when the data changes', async () => {
    const user = userEvent.setup();
    const view = renderChart(lang);
    chartGroup(lang).focus();
    await user.keyboard('{Home}');
    view.rerender(
      <GrowthChart
        history={[{ date: '2026-05-01', balance: 1000 }, ...history]}
        projection={projection}
        goal={goal}
        maturesOn={maturesOn}
      />,
    );
    expect(plain(readout().textContent)).toContain(plain(formatDate('2026-06-05', lang)));
    expect(view.container.querySelector('[data-selected-marker]')).not.toBeNull();
  });

  it('measures its container once data arrives after an empty first render', () => {
    const observed: Element[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(element: Element) {
          observed.push(element);
        }
        disconnect() {}
      },
    );
    try {
      const view = renderWithLang(<GrowthChart history={[]} projection={[]} />, lang);
      expect(observed).toHaveLength(0);
      view.rerender(<GrowthChart history={history} projection={projection} />);
      expect(observed.map((element) => element.getAttribute('role'))).toContain('slider');
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('leaves out the axis number that would sit on the goal line', () => {
    // 500 shekels is a gridline, and also the goal.
    const { svg } = renderChart(lang, { goal: 50000 });
    const texts = [...svg.querySelectorAll('text')].map((text) => text.textContent);
    expect(texts).not.toContain('500');
    expect(texts).toContain('0');
  });

  it('never repeats a month on the time axis of a plan a few days long', () => {
    const { svg } = renderChart(lang, {
      history: [{ date: '2026-12-01', balance: 100 }],
      projection: [{ date: '2026-12-04', balance: 100 }],
      maturesOn: '2026-12-08',
    });
    const months = [...svg.querySelectorAll('text[data-time-label]')].map((text) => text.textContent);
    expect(months).toHaveLength(1);
  });

  it('draws on a sheet by default and on the dark band when asked, in the plan colours', () => {
    const sheet = renderChart(lang);
    expect(sheet.container.querySelector('[data-tone="sheet"]')).not.toBeNull();
    sheet.unmount();
    const band = renderChart(lang, { tone: 'band', emblem: 'bike' });
    // data-surface is what makes the shared buttons and table readable on the dark green.
    expect(
      band.container.querySelector('[data-tone="band"][data-emblem="bike"][data-surface="brand"]'),
    ).not.toBeNull();
  });

  it('draws the pace as the dashed main line and renames the projection', () => {
    const pace: Point[] = [
      { date: '2026-12-04', balance: 31260 },
      { date: '2027-03-04', balance: 80000 },
      { date: '2027-06-05', balance: 130000 },
    ];
    const { svg } = renderChart(lang, { pace });
    const drawn = svg.querySelector('path[data-series="pace"]');
    expect(drawn?.getAttribute('stroke-dasharray')).toBe('7 5');
    const legend = [...screen.getByTestId('chart-legend').children].map((item) => item.textContent);
    expect(legend).toEqual(
      lang === 'he'
        ? ['היסטוריה', 'בקצב שלך', 'בלי הפקדות נוספות']
        : ['History', 'At your pace', 'If nothing is added'],
    );
    // The scale reaches the pace: 1,300 shekels is above the goal and every other point.
    const ticks = [...svg.querySelectorAll('text')].map((text) => Number(text.textContent?.replace(',', '')));
    expect(Math.max(...ticks.filter(Number.isFinite))).toBeGreaterThanOrEqual(1300);
  });

  it('puts the goal label under its line when the money ends above the goal', () => {
    const y = (svg: SVGSVGElement, selector: string, name: string) =>
      Number(svg.querySelector(selector)?.getAttribute(name));
    const below = renderChart(lang, { goal: 30000 });
    expect(y(below.svg, '[data-goal-label]', 'y')).toBeGreaterThan(y(below.svg, '[data-goal-line]', 'y1'));
    below.unmount();
    const above = renderChart(lang);
    expect(y(above.svg, '[data-goal-label]', 'y')).toBeLessThan(y(above.svg, '[data-goal-line]', 'y1'));
  });

  it('lists the pace points in the table, by date', async () => {
    const user = userEvent.setup();
    renderChart(lang, {
      pace: [
        { date: '2026-12-04', balance: 31260 },
        { date: '2027-03-04', balance: 80000 },
      ],
    });
    await user.click(screen.getByText(lang === 'he' ? 'הצגה כטבלה' : 'Show as a table'));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    // Today is listed once: 4 recorded, 3 projected, 1 at the pace.
    expect(rows).toHaveLength(1 + 4 + 3 + 1);
    const atPace = rows.filter((row) =>
      row.textContent?.includes(lang === 'he' ? 'בקצב שלך' : 'At your pace'),
    );
    expect(atPace).toHaveLength(1);
    expect(plain(atPace[0]?.textContent ?? null)).toContain(plain(formatMoney(80000, lang)));
  });

  it('writes amounts in its sentences without the marks that move the shekel sign', () => {
    const { svg } = renderChart(lang);
    expect(readout().textContent).not.toMatch(/\u200f/);
    expect(svg.querySelector('[data-goal-label]')?.textContent).not.toMatch(/\u200f/);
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
