const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Maps a value from the domain onto the range; a zero-width domain maps to the middle of the range. */
export function linearScale(domain: [number, number], range: [number, number]): (value: number) => number {
  const [domainStart, domainEnd] = domain;
  const [rangeStart, rangeEnd] = range;
  const span = domainEnd - domainStart;
  if (span === 0) return () => (rangeStart + rangeEnd) / 2;
  return (value) => rangeStart + ((value - domainStart) / span) * (rangeEnd - rangeStart);
}

const STEP_FACTORS = [1, 2, 2.5, 5, 10];

/**
 * Round tick values covering [min, max], with at most `count + 1` ticks. The smallest step from
 * 1, 2, 2.5, 5 times a power of ten that fits is used, so the top tick stays close to the data. Steps are
 * whole numbers (whole shekels) whenever the range is at least one; a flat range still gets two ticks.
 */
export function niceTicks(min: number, max: number, count: number): number[] {
  const range = max - min;
  const wholeOnly = range >= 1 || range === 0;
  const raw = range > 0 ? range / Math.max(1, count - 1) : 1;
  const startMagnitude = 10 ** (Math.floor(Math.log10(raw)) - 1);
  let step = 1;
  for (let magnitude = startMagnitude; ; magnitude *= 10) {
    const fitting = STEP_FACTORS.map((factor) => Number((factor * magnitude).toFixed(6))).find(
      (candidate) => {
        if (wholeOnly && (candidate < 1 || !Number.isInteger(candidate))) return false;
        const tickCount = Math.ceil(max / candidate) - Math.floor(min / candidate) + 1;
        return tickCount <= count + 1;
      },
    );
    if (fitting !== undefined) {
      step = fitting;
      break;
    }
  }
  const first = Math.floor(min / step) * step;
  const last = Math.max(Math.ceil(max / step) * step, first + step);
  const ticks: number[] = [];
  for (let index = 0; first + index * step <= last + step / 1e6; index += 1) {
    // Rounding keeps 0.1 + 0.2 style drift out of tick labels.
    ticks.push(Number((first + index * step).toFixed(6)));
  }
  return ticks;
}

/** Days since 1970-01-01 for a YYYY-MM-DD date, counted in UTC so no time zone can move it. */
export function dayNumber(iso: string): number {
  const match = ISO_DATE.exec(iso);
  if (!match) return Number.NaN;
  return Math.round(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY);
}
