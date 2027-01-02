import { useId } from 'react';
import styles from './art.module.css';
import { DRAWINGS, type Emblem, FAMILIES } from './emblems';

export { type Emblem, emblemFor, emblemVars } from './emblems';
export { EMBLEMS } from './names';

const WIDTH = 60;
const HEIGHT = 72;

// The perforation: half circles bitten out of all four edges, 8 units apart.
const HOLES = [
  ...[6, 14, 22, 30, 38, 46, 54].flatMap((x) => [
    [x, 0],
    [x, HEIGHT],
  ]),
  ...[4, 12, 20, 28, 36, 44, 52, 60, 68].flatMap((y) => [
    [0, y],
    [WIDTH, y],
  ]),
];

/** A plan's perforated savings stamp; `size` is its width in pixels. Decorative. */
export function Stamp({ emblem, size = 44 }: { emblem: Emblem; size?: number }) {
  const mask = useId();
  const family = FAMILIES[emblem];
  return (
    <svg
      className={styles.stamp}
      data-emblem={emblem}
      width={size}
      height={(size * HEIGHT) / WIDTH}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
    >
      <mask id={mask}>
        <rect width={WIDTH} height={HEIGHT} fill="#fff" />
        {HOLES.map(([cx, cy]) => (
          <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r="2.6" />
        ))}
      </mask>
      <g mask={`url(#${mask})`}>
        <rect width={WIDTH} height={HEIGHT} fill="#fff" />
        <rect x="5" y="5" width={WIDTH - 10} height={HEIGHT - 10} fill={family.mid} />
        <rect
          x="7.5"
          y="7.5"
          width={WIDTH - 15}
          height={HEIGHT - 15}
          fill="none"
          stroke="#fff"
          strokeOpacity=".5"
        />
        <g transform="translate(6 12)">{DRAWINGS[emblem](family)}</g>
      </g>
    </svg>
  );
}

/** A kid's first letter in an ink circle. Decorative: the name is written beside it. */
export function Monogram({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <span
      className={styles.monogram}
      style={{ inlineSize: size, blockSize: size, fontSize: Math.round(size / 2) }}
      aria-hidden="true"
    >
      {Array.from(name.trim())[0]}
    </span>
  );
}
