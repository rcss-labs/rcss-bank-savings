import type { ReactNode } from 'react';
import { type Colours, DRAWINGS, type Emblem, FAMILIES } from '@/art/emblems';
import type { IconId } from '@/lib/api/types';
import styles from './Badge.module.css';

function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? inner : outer;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

type Seal = { family: Emblem; draw: (f: Colours) => ReactNode };

const seal = (family: Emblem, draw: Seal['draw']): Seal => ({ family, draw });

const SEALS: Record<IconId, Seal> = {
  sprout: seal('sprout', DRAWINGS.sprout),
  coins: seal('tent', DRAWINGS.coins),
  'piggy-bank': seal('coins', (f) => (
    <>
      <rect x="13" y="33" width="5.5" height="8" rx="2" fill={f.pale} />
      <rect x="27" y="33" width="5.5" height="8" rx="2" fill={f.pale} />
      <ellipse cx="23" cy="26" rx="15" ry="11" fill="#fff" />
      <path d="M26 17l7-6 1 9z" fill="#fff" />
      <ellipse cx="38" cy="26" rx="4.5" ry="5.5" fill={f.pale} />
      <path d="M15 18.5h8" stroke={f.deep} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="31" cy="23" r="1.7" fill={f.deep} />
      <path d="M8 24c-3 0-3-4 0-4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </>
  )),
  rocket: seal('bike', (f) => (
    <>
      <path d="M15 25l-7 10h9zM33 25l7 10h-9z" fill={f.pale} />
      <path d="M24 5c8 6 10 15 9 26H15c-1-11 1-20 9-26z" fill="#fff" />
      <circle cx="24" cy="18" r="4.5" fill={f.deep} />
      <circle cx="24" cy="18" r="2" fill={f.pale} />
      <path d="M19 33h10l-5 10z" fill={f.deep} />
    </>
  )),
  flag: seal('bike', (f) => (
    <>
      <path d="M15 9h23l-6 8 6 8H15z" fill="#fff" />
      <path d="M15 9h9v16h-9z" fill={f.pale} />
      <path d="M14 7v34" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M8 41h12" stroke={f.deep} strokeWidth="3.2" strokeLinecap="round" />
    </>
  )),
  target: seal('bike', DRAWINGS.target),
  flame: seal('coins', (f) => (
    <>
      <path d="M25 5c1 9 11 12 11 23a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 5 5 5 0-6 0-11 3-16z" fill="#fff" />
      <path d="M24 24c3 3 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z" fill={f.pale} />
      <circle cx="24" cy="35" r="2.6" fill={f.deep} />
    </>
  )),
  trophy: seal('tent', (f) => (
    <>
      <path
        d="M14 12H8c0 7 3 10 8 10M34 12h6c0 7-3 10-8 10"
        fill="none"
        stroke={f.pale}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path d="M13 8h22v10a11 11 0 0 1-22 0z" fill="#fff" />
      <path d="M21.5 27h5v8h-5z" fill="#fff" />
      <path d="M14 41v-2a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v2z" fill={f.pale} />
      <polygon points={starPoints(24, 17, 5.5, 2.4)} fill={f.deep} />
    </>
  )),
  star: seal('tent', (f) => (
    <>
      <polygon points={starPoints(24, 25, 18, 8)} fill="#fff" />
      <polygon points={starPoints(24, 25, 9, 4)} fill={f.pale} />
      <circle cx="24" cy="25" r="2.4" fill={f.deep} />
    </>
  )),
  medal: seal('coins', (f) => (
    <>
      <path d="M10 5h9l5 13h-9zM38 5h-9l-5 13h9z" fill={f.pale} />
      <circle cx="24" cy="29" r="12" fill="#fff" />
      <circle cx="24" cy="29" r="8" fill={f.pale} />
      <polygon points={starPoints(24, 29, 5.5, 2.4)} fill={f.deep} />
    </>
  )),
  gem: seal('sprout', (f) => (
    <>
      <path d="M14 10h20l8 10-18 21L6 20z" fill="#fff" />
      <path d="M18 20l6-10 6 10z" fill={f.pale} />
      <path d="M18 20l6 21 6-21z" fill={f.pale} />
      <path
        d="M6 20h36M14 10l4 10M34 10l-4 10"
        fill="none"
        stroke={f.deep}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </>
  )),
  mountain: seal('sprout', (f) => (
    <>
      <path d="M21 40l12-20 12 20z" fill={f.pale} />
      <path d="M3 40L19 13l16 27z" fill="#fff" />
      <path d="M19 13l-5.5 9.5 3.5 2 2-3 2 3 3.5-2z" fill={f.pale} />
      <path
        d="M19 13V5h7l-2 2.5 2 2.5h-7"
        fill={f.deep}
        stroke={f.deep}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </>
  )),
  calendar: seal('sprout', (f) => (
    <>
      <rect x="8" y="10" width="32" height="31" rx="4" fill="#fff" />
      <path d="M8 14a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v6H8z" fill={f.pale} />
      <path d="M16 6v8M32 6v8" stroke={f.deep} strokeWidth="3.2" strokeLinecap="round" />
      <path
        d="M17 30l5 5 9-10"
        fill="none"
        stroke={f.deep}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  )),
  lock: seal('bike', (f) => (
    <>
      <path d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke={f.pale} strokeWidth="4.2" />
      <rect x="10" y="21" width="28" height="21" rx="4.5" fill="#fff" />
      <circle cx="24" cy="29.5" r="3.4" fill={f.deep} />
      <path d="M24 30v6" stroke={f.deep} strokeWidth="2.8" strokeLinecap="round" />
    </>
  )),
  gift: seal('coins', (f) => (
    <>
      <rect x="9" y="21" width="30" height="20" rx="2.5" fill="#fff" />
      <rect x="6" y="14" width="36" height="9" rx="2.5" fill={f.pale} />
      <path d="M21.5 14h5v27h-5z" fill={f.deep} />
      <path d="M24 14c-2-8-12-8-11-3 .6 3 6 3 11 3zM24 14c2-8 12-8 11-3-.6 3-6 3-11 3z" fill="#fff" />
    </>
  )),
  crown: seal('tent', (f) => (
    <>
      <path d="M9 35L6 14l9 8 9-14 9 14 9-8-3 21z" fill="#fff" />
      <rect x="9" y="34" width="30" height="6.5" rx="2" fill={f.pale} />
      <circle cx="24" cy="26" r="3.2" fill={f.deep} />
      <circle cx="6" cy="14" r="2.8" fill={f.pale} />
      <circle cx="24" cy="8" r="2.8" fill={f.pale} />
      <circle cx="42" cy="14" r="2.8" fill={f.pale} />
    </>
  )),
};

const GREY: Colours = { deep: '#7d8782', mid: '#c3cbc6', pale: '#e6eae7' };

const BUMPS = Array.from({ length: 18 }, (_, i) => ({
  cx: (36 + 30.5 * Math.cos((i * Math.PI) / 9)).toFixed(1),
  cy: (36 + 30.5 * Math.sin((i * Math.PI) / 9)).toFixed(1),
}));

function isIconId(id: string): id is IconId {
  return Object.hasOwn(SEALS, id);
}

export type BadgeProps = { icon: string; earned: boolean; size?: number };

/** The drawn seal of an achievement, grey until earned. Decorative: the state is told in words beside it. */
export function Badge({ icon, earned, size = 64 }: BadgeProps) {
  const { family, draw } = SEALS[isIconId(icon) ? icon : 'star'];
  const colours = earned ? FAMILIES[family] : GREY;
  return (
    <svg className={styles.seal} width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <g fill={colours.mid}>
        {BUMPS.map((bump) => (
          <circle key={`${bump.cx} ${bump.cy}`} {...bump} r="5.4" />
        ))}
        <circle cx="36" cy="36" r="31" />
      </g>
      <circle cx="36" cy="36" r="27" fill="none" stroke="#fff" strokeOpacity=".55" />
      <g transform="translate(12 12)">{draw(colours)}</g>
    </svg>
  );
}
