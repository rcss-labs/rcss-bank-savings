import {
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Emblem } from '@/art';
import type { Point } from '@/lib/api/types';
import { useFormat } from '@/lib/format';
import { LOCALE, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, DataList, Money } from '@/ui';
import styles from './GrowthChart.module.css';
import { chartMessages } from './messages';
import { dayNumber, linearScale, niceTicks } from './scale';

export type GrowthChartProps = {
  /** Recorded balances in agorot, oldest first. */
  history: Point[];
  /** Forecast balances in agorot; the first point is today. */
  projection: Point[];
  /**
   * Forecast balances if deposits go on as they have; the first point is today. Drawn as the dashed main
   * line, and the projection is then called "If nothing is added".
   */
  pace?: Point[] | undefined;
  /** Goal amount in agorot. */
  goal?: number | undefined;
  /** Date the plan ends (YYYY-MM-DD); the time axis runs to it. */
  maturesOn?: string | undefined;
  /** Chart height in pixels; by default 220 on phones and 320 on wider screens. */
  height?: number | undefined;
  /**
   * Replaces the default legend: only the entries given are listed (a projection-only chart leaves
   * `history` out).
   */
  legend?: { history?: string; projection?: string } | undefined;
  /** Replaces the default description read out for the drawing. */
  description?: string | undefined;
  /** Where it is drawn: on a white sheet (default) or on the dark top band. */
  tone?: 'band' | 'sheet' | undefined;
  /** The plan's emblem, for its colours. */
  emblem?: Emblem | undefined;
};

type ChartPoint = Point & { kind: 'history' | 'projection' | 'pace'; day: number };

const FALLBACK_WIDTH = 328; // a 360 px screen less its padding; used before the first measurement
const PHONE_MAX_WIDTH = 480;
const MARGIN = { top: 26, right: 12, bottom: 46 };
const POINT_DOT_LIMIT = 40;

/**
 * The rendered width of an element, tracked with a ResizeObserver; 0 until measured. The element is held in
 * state (a callback ref) so the observer attaches whenever the element appears, even after an empty render.
 */
function useElementWidth(): [(element: HTMLDivElement | null) => void, number] {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width];
}

function isoFromDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

function toChartPoints(history: Point[], projection: Point[]): ChartPoint[] {
  const lastHistoryDate = history.at(-1)?.date ?? '';
  const merged: ChartPoint[] = [
    ...history.map((point) => ({ ...point, kind: 'history' as const, day: dayNumber(point.date) })),
    // The projection's first point is today and may repeat the last recorded day.
    ...projection
      .filter((point) => point.date > lastHistoryDate)
      .map((point) => ({ ...point, kind: 'projection' as const, day: dayNumber(point.date) })),
  ];
  return merged.filter((point) => Number.isFinite(point.day) && Number.isFinite(point.balance));
}

const line = (coordinates: Array<[number, number]>) =>
  coordinates.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

export function GrowthChart({
  history,
  projection,
  pace,
  goal,
  maturesOn,
  height,
  legend,
  description,
  tone = 'sheet',
  emblem,
}: GrowthChartProps) {
  const t = useT(chartMessages);
  const { lang } = useLanguage();
  const format = useFormat();
  const pressed = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const [plotRef, measured] = useElementWidth();
  // The selection is kept as a date so it stays on the same point when the data changes.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const points = useMemo(() => toChartPoints(history, projection), [history, projection]);
  const todayDate = projection[0]?.date ?? history.at(-1)?.date ?? '';
  const pacePoints = useMemo(
    () => (pace ?? []).map((point): ChartPoint => ({ ...point, kind: 'pace', day: dayNumber(point.date) })),
    [pace],
  );
  const hasPace = pacePoints.length > 1;
  const todayIndex = Math.max(
    0,
    points.findLastIndex((point) => point.date <= todayDate),
  );

  if (points.length === 0) return null;

  const width = measured > 0 ? measured : FALLBACK_WIDTH;
  const phone = width < PHONE_MAX_WIDTH;
  const chartHeight = height ?? (phone ? 220 : 320);
  const lastIndex = points.length - 1;
  const selectedFound = selectedDate === null ? -1 : points.findIndex((point) => point.date === selectedDate);
  const selected = selectedFound < 0 ? null : selectedFound;
  const select = (index: number) =>
    setSelectedDate(points[Math.min(lastIndex, Math.max(0, index))]?.date ?? null);
  const current = points[selected ?? todayIndex] as ChartPoint;

  // Y axis: whole shekels, always from zero.
  const highest =
    Math.max(0, goal ?? 0, ...points.map((point) => point.balance), ...pacePoints.map((p) => p.balance)) /
    100;
  const yTicks = niceTicks(0, highest, phone ? 3 : 5);
  const yTop = yTicks.at(-1) ?? 1;
  const numberFormat = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 });
  const yLabels = yTicks.map((tick) => numberFormat.format(tick));
  const marginStart = Math.max(28, 14 + Math.max(...yLabels.map((label) => label.length)) * 7);
  const plotLeft = marginStart;
  const plotRight = Math.max(plotLeft + 1, width - MARGIN.right);
  const plotTop = MARGIN.top;
  const plotBottom = chartHeight - MARGIN.bottom;

  // X axis: time from the first point to the maturity date (or the last point).
  const firstDay = points[0]?.day ?? 0;
  const lastPointDay = Math.max(points[lastIndex]?.day ?? firstDay, pacePoints.at(-1)?.day ?? firstDay);
  const maturityDay = maturesOn ? dayNumber(maturesOn) : Number.NaN;
  const lastDay = Number.isFinite(maturityDay) ? Math.max(maturityDay, lastPointDay) : lastPointDay;
  const xOf = linearScale([firstDay, lastDay], [plotLeft, plotRight]);
  const yOf = linearScale([0, yTop], [plotBottom, plotTop]);
  const xs = points.map((point) => xOf(point.day));
  const ys = points.map((point) => yOf(point.balance / 100));

  const historyIndexes = points.flatMap((point, index) => (point.kind === 'history' ? [index] : []));
  const historyCoordinates = historyIndexes.map((index): [number, number] => [
    xs[index] ?? 0,
    ys[index] ?? 0,
  ]);
  const projectionStart = historyIndexes.at(-1) ?? 0;
  const projectionCoordinates = points
    .map((point, index): [number, number, boolean] => [
      xs[index] ?? 0,
      ys[index] ?? 0,
      point.kind === 'projection',
    ])
    .filter(([, , isProjected], index) => isProjected || index === projectionStart)
    .map(([x, y]): [number, number] => [x, y]);
  const hasProjection = points.some((point) => point.kind === 'projection');
  const historyPath = line(historyCoordinates);
  const areaPath =
    historyCoordinates.length > 1
      ? `${historyPath} L${(historyCoordinates.at(-1)?.[0] ?? 0).toFixed(1)},${plotBottom} L${(historyCoordinates[0]?.[0] ?? 0).toFixed(1)},${plotBottom} Z`
      : null;

  const timeTicks = (() => {
    const count = lastDay === firstDay ? 1 : phone ? 3 : 5;
    const ticks = Array.from({ length: count }, (_, index) => {
      const day =
        count === 1 ? firstDay : Math.round(firstDay + ((lastDay - firstDay) * index) / (count - 1));
      const anchor = index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle';
      return { day, anchor, label: format.date(isoFromDay(day), 'month') } as const;
    });
    // A short plan would print one month several times over.
    return ticks.filter((tick, index) => ticks.findIndex((other) => other.label === tick.label) === index);
  })();

  const todayX = xs[todayIndex] ?? plotLeft;
  const showEnds = lastDay > (points[todayIndex]?.day ?? lastDay);
  // "Today" stays labelled near maturity: it moves to sit end-aligned just before "Ends".
  const endsLabelWidth = t('axis_ends').length * 7 + 12;
  const todayCollides = showEnds && plotRight - todayX < endsLabelWidth + 40;
  const todayLabelX = todayCollides ? plotRight - endsLabelWidth : todayX;
  const todayAnchor = todayCollides
    ? 'end'
    : todayX - plotLeft < 30
      ? 'start'
      : plotRight - todayX < 30
        ? 'end'
        : 'middle';

  const goalY = goal === undefined ? null : yOf(goal / 100);
  // The label sits at the right end, so it goes under the goal line when the money ends above it.
  const endBalance = (hasPace ? pacePoints : points).at(-1)?.balance ?? 0;
  const goalLabelOffset = goal !== undefined && endBalance >= goal ? 16 : -6;

  function selectAt(clientX: number, element: SVGSVGElement) {
    const x = clientX - element.getBoundingClientRect().left;
    const day = linearScale(
      [plotLeft, plotRight],
      [firstDay, lastDay],
    )(Math.min(Math.max(x, plotLeft), plotRight));
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(point.day - day) < Math.abs((points[nearest]?.day ?? 0) - day)) nearest = index;
    });
    select(nearest);
  }

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    pressed.current = true;
    if ('setPointerCapture' in event.currentTarget) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is only a convenience for dragging outside the chart.
      }
    }
    selectAt(event.clientX, event.currentTarget);
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    if (pressed.current) selectAt(event.clientX, event.currentTarget);
  }

  function step(delta: number) {
    select((selected ?? todayIndex) + delta);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      Home: () => select(0),
      End: () => select(lastIndex),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    move();
  }

  const historyLabel = legend ? legend.history : t('legend_history');
  const projectionLabel = legend
    ? legend.projection
    : t(hasPace ? 'legend_no_deposits' : 'legend_projection');
  // Today's point carries the current balance, so it is not called a projection.
  const describe = (point: ChartPoint) => {
    if (point.kind === 'history') return t('kind_history');
    if (point.kind === 'pace') return t('legend_pace');
    if (point.date === todayDate) return t('kind_today');
    return hasPace ? t('legend_no_deposits') : t('kind_projection');
  };
  // The table also lists the pace after today, by date; today itself is already there.
  const tableRows = hasPace
    ? [...points, ...pacePoints.filter((point) => point.date > todayDate)].sort((a, b) => a.day - b.day)
    : points;
  const currentAmount = format.money(current.balance);
  const readoutText =
    selected === null
      ? t('readout_today', {
          date: isolate(format.date(current.date)),
          amount: currentAmount,
        })
      : t('readout_selected', {
          date: isolate(format.date(current.date)),
          amount: currentAmount,
          kind: describe(current),
        });

  const selectedX = xs[selected ?? -1];
  const selectedY = ys[selected ?? -1];
  return (
    <div
      className={styles.chart}
      data-tone={tone}
      data-emblem={emblem}
      data-surface={tone === 'band' ? 'brand' : undefined}
    >
      <ul className={styles.legend} data-testid="chart-legend">
        {historyLabel ? (
          <li className={styles.legendItem}>
            <span className={styles.swatch} aria-hidden="true" />
            {historyLabel}
          </li>
        ) : null}
        {hasPace ? (
          <li className={styles.legendItem}>
            <span className={`${styles.swatch} ${styles.swatchDashed}`} aria-hidden="true" />
            {t('legend_pace')}
          </li>
        ) : null}
        {projectionLabel ? (
          <li className={styles.legendItem}>
            <span
              className={`${styles.swatch} ${hasPace ? styles.swatchDotted : styles.swatchDashed}`}
              aria-hidden="true"
            />
            {projectionLabel}
          </li>
        ) : null}
      </ul>

      <div
        ref={plotRef}
        className={styles.plot}
        dir="ltr"
        role="slider"
        aria-label={t('group_label')}
        aria-valuemin={0}
        aria-valuemax={lastIndex}
        aria-valuenow={selected ?? todayIndex}
        aria-valuetext={readoutText}
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <svg
          className={styles.svg}
          width={width}
          height={chartHeight}
          viewBox={`0 0 ${width} ${chartHeight}`}
          role="img"
          aria-labelledby={`${titleId} ${descriptionId}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => {
            pressed.current = false;
          }}
          onPointerCancel={() => {
            pressed.current = false;
          }}
        >
          <title id={titleId}>{t('title')}</title>
          <desc id={descriptionId}>{description ?? t(hasPace ? 'description_pace' : 'description')}</desc>

          {yTicks.map((tick, index) => {
            const y = yOf(tick);
            return (
              <g key={tick}>
                <line className={styles.gridLine} x1={plotLeft} x2={plotRight} y1={y} y2={y} />
                {/* No axis number on the goal line: the goal has its own label. */}
                {goalY !== null && Math.abs(y - goalY) < 12 ? null : (
                  <text className={styles.text} x={plotLeft - 6} y={y + 4} textAnchor="end">
                    {yLabels[index]}
                  </text>
                )}
              </g>
            );
          })}
          <line className={styles.axis} x1={plotLeft} x2={plotRight} y1={plotBottom} y2={plotBottom} />

          {timeTicks.map(({ day, anchor, label }) => (
            <text
              key={label}
              data-time-label=""
              className={styles.text}
              x={xOf(day)}
              y={plotBottom + 18}
              textAnchor={anchor}
            >
              {label}
            </text>
          ))}
          <text className={styles.text} x={todayLabelX} y={plotBottom + 36} textAnchor={todayAnchor}>
            {t('axis_today')}
          </text>
          {showEnds ? (
            <text className={styles.text} x={plotRight} y={plotBottom + 36} textAnchor="end">
              {t('axis_ends')}
            </text>
          ) : null}

          {goalY === null ? null : (
            <g>
              <line
                data-goal-line=""
                className={styles.goalLine}
                x1={plotLeft}
                x2={plotRight}
                y1={goalY}
                y2={goalY}
                strokeDasharray="2 4"
              />
            </g>
          )}

          {areaPath ? <path className={styles.area} d={areaPath} /> : null}
          {hasProjection ? (
            <path
              data-series="projection"
              className={hasPace ? styles.flat : styles.projection}
              d={line(projectionCoordinates)}
              strokeDasharray={hasPace ? '3 4' : '8 6'}
            />
          ) : null}
          {hasPace ? (
            <path
              data-series="pace"
              className={styles.pace}
              d={line(pacePoints.map((point) => [xOf(point.day), yOf(point.balance / 100)]))}
              strokeDasharray="7 5"
            />
          ) : null}
          {historyCoordinates.length > 0 ? (
            <path data-series="history" className={styles.history} d={historyPath} />
          ) : null}
          {historyIndexes.length <= POINT_DOT_LIMIT
            ? historyIndexes.map((index) => (
                <circle key={index} className={styles.dot} cx={xs[index]} cy={ys[index]} r={3.5} />
              ))
            : null}

          {/* After the lines, with a halo, so that a line crossing the goal does not strike the words out. */}
          {goalY === null ? null : (
            <text
              data-goal-label=""
              className={`${styles.text} ${styles.goalLabel} ${styles.isolate}`}
              x={plotRight}
              y={goalY + goalLabelOffset}
              // In a right-to-left sentence "start" is the right edge, so the label ends at the plot edge.
              direction={lang === 'he' ? 'rtl' : 'ltr'}
              textAnchor={lang === 'he' ? 'start' : 'end'}
            >
              {`${t('goal')} ${format.money(goal ?? 0)}`}
            </text>
          )}

          {selected === null ? null : (
            <g>
              <line
                data-selected-guide=""
                className={styles.guide}
                x1={selectedX}
                x2={selectedX}
                y1={plotTop}
                y2={plotBottom}
              />
              <circle
                data-selected-marker=""
                className={styles.selected}
                cx={selectedX}
                cy={selectedY}
                r={7}
              />
            </g>
          )}
        </svg>
      </div>

      <div className={styles.readoutRow}>
        <p className={styles.readout} data-testid="chart-readout" aria-live="polite">
          {readoutText}
        </p>
        <div className={styles.stepper} dir="ltr" data-testid="chart-stepper">
          <Button
            variant="secondary"
            aria-label={t('earlier')}
            disabled={(selected ?? todayIndex) <= 0}
            onClick={() => step(-1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Button>
          <Button
            variant="secondary"
            aria-label={t('later')}
            disabled={(selected ?? todayIndex) >= lastIndex}
            onClick={() => step(1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </Button>
        </div>
      </div>

      <details className={styles.tableDisclosure}>
        <summary>{t('show_table')}</summary>
        <DataList
          caption={t('table_caption')}
          rows={tableRows}
          rowKey={(point) => `${point.kind}-${point.date}`}
          columns={[
            {
              key: 'date',
              header: t('column_date'),
              cell: (point) => format.date(point.date),
              primary: true,
            },
            {
              key: 'balance',
              header: t('column_balance'),
              align: 'end',
              cell: (point) => <Money agorot={point.balance} format={format.money} tone="plain" />,
            },
            { key: 'kind', header: t('column_kind'), cell: describe },
          ]}
        />
      </details>
    </div>
  );
}
