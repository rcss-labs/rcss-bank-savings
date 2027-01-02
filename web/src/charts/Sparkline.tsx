import type { Emblem } from '@/art';
import styles from './Sparkline.module.css';
import { linearScale } from './scale';

const WIDTH = 96;
const HEIGHT = 28;
const PAD = 3; // room for the end dot

/** The trend of a balance, oldest first. Decorative: the balance itself is always shown as text beside it. */
export function Sparkline({ values, emblem }: { values: number[]; emblem: Emblem }) {
  if (values.length === 0) return null;
  const x = linearScale([0, values.length - 1], [PAD, WIDTH - PAD]);
  const y = linearScale([Math.min(...values), Math.max(...values)], [HEIGHT - PAD, PAD]);
  const points = values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`);
  return (
    <svg
      className={styles.spark}
      data-emblem={emblem}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.line} d={`M${points.join(' L')}`} />
      <circle className={styles.end} cx={x(values.length - 1)} cy={y(values.at(-1) ?? 0)} r={PAD} />
    </svg>
  );
}
