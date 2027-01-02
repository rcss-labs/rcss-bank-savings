import type { CSSProperties, ReactNode } from 'react';
import { EMBLEMS, type Emblem } from './names';

export type { Emblem };

export type Colours = { deep: string; mid: string; pale: string };

const TEAL: Colours = { deep: '#0b5a63', mid: '#0a9aa6', pale: '#dcf2f3' };
const BLUE: Colours = { deep: '#1f3a8a', mid: '#3b5fc4', pale: '#e0e7fa' };
const RED: Colours = { deep: '#8c2a3d', mid: '#d4546a', pale: '#fbe3e7' };
const AMBER: Colours = { deep: '#6f4a00', mid: '#b47a00', pale: '#fbeecb' };

/** The colour family of each emblem; the mid tones pass the palette check against each other on white. */
export const FAMILIES: Record<Emblem, Colours> = {
  sprout: TEAL,
  bike: BLUE,
  coins: RED,
  tent: AMBER,
  target: BLUE,
  plane: TEAL,
  car: RED,
  scooter: AMBER,
  ball: TEAL,
  gamepad: BLUE,
  phone: RED,
  laptop: TEAL,
  headphones: AMBER,
  camera: BLUE,
  guitar: AMBER,
  book: TEAL,
  palette: BLUE,
  paw: AMBER,
  gift: RED,
  rocket: BLUE,
};

/** Each emblem is drawn on a 48 x 48 field in white, the family's pale tone and its deep tone. */
export const DRAWINGS: Record<Emblem, (f: Colours) => ReactNode> = {
  sprout: (f) => (
    <>
      <path d="M24 37V20" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 26C13 26 9 19 9 11c10 0 15 6 15 15z" fill="#fff" />
      <path d="M24 21c0-8 5-13 14-13 0 9-5 13-14 13z" fill={f.pale} />
      <path d="M9 41c2-5 8-7 15-7s13 2 15 7z" fill={f.deep} />
    </>
  ),
  bike: (f) => (
    <>
      <g fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 31l7-14h12l5 14M19 17l8 14H12M31 17l-4 14" stroke={f.pale} />
        <g stroke="#fff">
          <circle cx="12" cy="31" r="8.5" />
          <circle cx="36" cy="31" r="8.5" />
          <path d="M15 17h7M29 11h5l2 6" />
        </g>
      </g>
    </>
  ),
  coins: (f) => (
    <>
      <g stroke={f.deep} strokeWidth="1.5">
        <ellipse cx="18" cy="37" rx="12" ry="4.5" fill={f.pale} />
        <ellipse cx="18" cy="32" rx="12" ry="4.5" fill="#fff" />
        <ellipse cx="18" cy="27" rx="12" ry="4.5" fill={f.pale} />
        <ellipse cx="18" cy="22" rx="12" ry="4.5" fill="#fff" />
        <circle cx="34" cy="17" r="10" fill="#fff" />
        <circle cx="34" cy="17" r="6" fill={f.pale} />
      </g>
    </>
  ),
  tent: (f) => (
    <>
      <circle cx="35" cy="13" r="7" fill={f.pale} />
      <path d="M5 40L24 9l19 31z" fill="#fff" />
      <path d="M24 9l-7 31h14z" fill={f.deep} />
      <path d="M24 23l-4.5 17h9z" fill={f.pale} />
      <path d="M3 40h42" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  target: (f) => (
    <>
      <circle cx="23" cy="26" r="16" fill="#fff" />
      <circle cx="23" cy="26" r="11" fill={f.pale} />
      <circle cx="23" cy="26" r="6" fill="#fff" />
      <circle cx="23" cy="26" r="2.6" fill={f.deep} />
      <path
        d="M23 26L39 10M39 10h-6M39 10v6"
        fill="none"
        stroke={f.deep}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  plane: (f) => (
    <g transform="rotate(45 24 24)">
      <path
        d="M24 4c2.8 0 3.8 3 3.8 6v8.5L44 28v5.5l-16.2-4.8v7.8l4.7 3.7V44L24 42l-8.5 2v-3.8l4.7-3.7v-7.8L4 33.5V28l16.2-9.5V10c0-3 1-6 3.8-6z"
        fill="#fff"
      />
      <path d="M21.5 11.5a2.5 3 0 0 1 5 0z" fill={f.deep} />
    </g>
  ),
  car: (f) => (
    <>
      <path
        d="M4 32v-6c0-2 1.3-3.3 3.3-3.8L11 21.3 16 13c.8-1.3 2-2 3.5-2h10c1.5 0 2.7.7 3.5 2l5 8.3 3.2.9c1.8.5 2.8 1.8 2.8 3.8v6c0 1.2-1 2-2 2H6c-1.2 0-2-.8-2-2z"
        fill="#fff"
      />
      <path d="M14.5 21l4-6.5H23V21zM26 14.5h4.5l4 6.5H26z" fill={f.deep} />
      <path d="M40 25h4v4h-4z" fill={f.pale} />
      <g fill={f.deep} stroke="#fff" strokeWidth="2">
        <circle cx="13.5" cy="34" r="5.5" />
        <circle cx="34.5" cy="34" r="5.5" />
      </g>
    </>
  ),
  scooter: (f) => (
    <g fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 35h20" stroke={f.pale} strokeWidth="4" />
      <g stroke="#fff">
        <circle cx="10" cy="37" r="5.5" />
        <circle cx="38" cy="37" r="5.5" />
        <path d="M38 37L31 9h-8M31 35l5-6" />
      </g>
      <path d="M23 9h-2" stroke={f.deep} strokeWidth="5" />
    </g>
  ),
  ball: (f) => (
    <>
      <circle cx="24" cy="25" r="17" fill="#fff" />
      <path d="M24 18l6.7 4.8-2.6 7.9h-8.2l-2.6-7.9z" fill={f.deep} />
      <path
        d="M24 18V9M30.7 22.8l8.5-2.8M28.1 30.7l5.2 7.3M19.9 30.7L14.7 38M17.3 22.8L8.8 20"
        stroke={f.deep}
        strokeWidth="2"
      />
      <path
        d="M19 8.8l5 3.7 5-3.7a17 17 0 0 0-10 0zM40.8 22.5l-5 3.6 2 6a17 17 0 0 0 3-9.6zM7.2 22.5l5 3.6-2 6a17 17 0 0 1-3-9.6zM18 40.9l2-5.9h8l2 5.9a17 17 0 0 1-12 0z"
        fill={f.deep}
      />
    </>
  ),
  gamepad: (f) => (
    <>
      <path
        d="M14 13h20c7 0 10 11 10 18.5 0 4.5-1.8 7.5-5 7.5-4 0-6-6-9.5-7h-11C15 33 13 39 9 39c-3.2 0-5-3-5-7.5C4 24 7 13 14 13z"
        fill="#fff"
      />
      <path d="M15 18v10M10 23h10" stroke={f.deep} strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="32" cy="20" r="3" fill={f.deep} />
      <circle cx="36.5" cy="26" r="3" fill={f.deep} />
    </>
  ),
  phone: (f) => (
    <>
      <rect x="12" y="4" width="24" height="41" rx="5" fill="#fff" />
      <rect x="15.5" y="11" width="17" height="26" rx="1" fill={f.pale} />
      <path d="M20 7.5h8M22 41h4" stroke={f.deep} strokeWidth="2.4" strokeLinecap="round" />
      <g fill={f.deep}>
        <rect x="18" y="14" width="5" height="5" rx="1" />
        <rect x="25" y="14" width="5" height="5" rx="1" />
        <rect x="18" y="21" width="5" height="5" rx="1" />
        <rect x="25" y="21" width="5" height="5" rx="1" />
      </g>
    </>
  ),
  laptop: (f) => (
    <>
      <rect x="8" y="9" width="32" height="25" rx="3" fill="#fff" />
      <rect x="11.5" y="12.5" width="25" height="18" fill={f.deep} />
      <path d="M15 30.5l14-18h6l-14 18z" fill={f.pale} fillOpacity=".35" />
      <path d="M3 35h42v1.5c0 2-1.5 3.5-3.5 3.5h-35C4.5 40 3 38.5 3 36.5z" fill="#fff" />
      <path d="M19 35h10c0 1.3-1 2.2-2.2 2.2h-5.6C20 37.2 19 36.3 19 35z" fill={f.deep} />
    </>
  ),
  headphones: (f) => (
    <>
      <path d="M9 32v-7a15 15 0 0 1 30 0v7" fill="none" stroke="#fff" strokeWidth="4" />
      <g fill="#fff">
        <rect x="5" y="26" width="12" height="16" rx="5" />
        <rect x="31" y="26" width="12" height="16" rx="5" />
      </g>
      <g fill={f.deep}>
        <rect x="13" y="28" width="5" height="12" rx="2" />
        <rect x="30" y="28" width="5" height="12" rx="2" />
      </g>
    </>
  ),
  camera: (f) => (
    <>
      <path
        d="M8 14h8l3-5h10l3 5h8c2.2 0 4 1.8 4 4v18c0 2.2-1.8 4-4 4H8c-2.2 0-4-1.8-4-4V18c0-2.2 1.8-4 4-4z"
        fill="#fff"
      />
      <circle cx="24" cy="27" r="9.5" fill={f.deep} />
      <circle cx="24" cy="27" r="5" fill={f.pale} />
      <circle cx="38" cy="19.5" r="2.2" fill={f.deep} />
    </>
  ),
  guitar: (f) => (
    <g transform="rotate(45 24 24)">
      <rect x="19.5" y="-1" width="9" height="9" rx="2" fill="#fff" />
      <rect x="21.5" y="7" width="5" height="16" fill={f.pale} />
      <g fill="#fff">
        <circle cx="24" cy="23.5" r="7.5" />
        <circle cx="24" cy="36" r="10.5" />
      </g>
      <circle cx="24" cy="29" r="4" fill={f.deep} />
      <path d="M19.5 39.5h9" stroke={f.deep} strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  book: (f) => (
    <>
      <path d="M3 14v26c8-2 16-1.5 21 3 5-4.5 13-5 21-3V14z" fill={f.deep} />
      <path d="M24 13c-5-4-12-4.5-18-2.5v26c6-2 13-1.5 18 2.5z" fill="#fff" />
      <path d="M24 13c5-4 12-4.5 18-2.5v26c-6-2-13-1.5-18 2.5z" fill={f.pale} />
      <path
        d="M10 17c3-.6 6-.3 9 1M10 23c3-.6 6-.3 9 1M10 29c3-.6 6-.3 9 1M29 18c3-1.3 6-1.6 9-1M29 24c3-1.3 6-1.6 9-1M29 30c3-1.3 6-1.6 9-1"
        fill="none"
        stroke={f.deep}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  palette: (f) => (
    <>
      <path
        d="M24 7C12.5 7 4 15 4 25s8.5 17 19 17c4.5 0 5.5-3 4.5-5.5-1.2-3 .5-5.5 4-5.5h5c5 0 7.5-3 7.5-8C44 14 35.5 7 24 7z"
        fill="#fff"
      />
      <g fill={f.deep}>
        <circle cx="12.5" cy="23" r="3.5" />
        <circle cx="32.5" cy="16" r="3.5" />
      </g>
      <g fill={f.mid}>
        <circle cx="21.5" cy="15" r="3.5" />
        <circle cx="15.5" cy="33" r="3.5" />
      </g>
    </>
  ),
  paw: (f) => (
    <>
      <g fill="#fff">
        <ellipse cx="9" cy="23" rx="4.5" ry="6" transform="rotate(-22 9 23)" />
        <ellipse cx="18" cy="12" rx="4.8" ry="6.5" transform="rotate(-7 18 12)" />
        <ellipse cx="30" cy="12" rx="4.8" ry="6.5" transform="rotate(7 30 12)" />
        <ellipse cx="39" cy="23" rx="4.5" ry="6" transform="rotate(22 39 23)" />
        <path d="M24 22c6.5 0 13.5 9 13.5 14.5 0 4.3-3.5 5.8-7 5.2-2.5-.4-4-1.7-6.5-1.7s-4 1.3-6.5 1.7c-3.5.6-7-.9-7-5.2C10.5 31 17.5 22 24 22z" />
      </g>
      <path d="M24 28c3.5 0 7 5 7 7.5s-2.5 2.8-7 1.5c-4.5 1.3-7 1-7-1.5s3.5-7.5 7-7.5z" fill={f.pale} />
    </>
  ),
  gift: (f) => (
    <>
      <rect x="8" y="23" width="32" height="19" rx="2" fill="#fff" />
      <rect x="5" y="16" width="38" height="8" rx="2" fill={f.pale} />
      <path d="M21 16h6v26h-6z" fill={f.deep} />
      <path
        d="M24 15c-3-7-7-9-10-7-3 2.5-.5 7 10 7zm0 0c3-7 7-9 10-7 3 2.5.5 7-10 7z"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </>
  ),
  rocket: (f) => (
    <g transform="rotate(45 24 24)">
      <path d="M17 22L9 31v8l8-5zM31 22l8 9v8l-8-5z" fill={f.pale} />
      <path d="M19 34h10c0 5-3 7-5 10-2-3-5-5-5-10z" fill={f.pale} />
      <path d="M24 2c6 5 8.5 12 8.5 19v14h-17V21C15.5 14 18 7 24 2z" fill="#fff" />
      <circle cx="24" cy="18" r="5" fill={f.deep} />
      <circle cx="24" cy="18" r="2.4" fill={f.pale} />
    </g>
  ),
};

const BIKE = /\b(bike|bicycle)s?\b|אופני/i;
const TENT = /\b(camp|camping|trip|hike)s?\b|קייטנ|מחנה|טיול/i;

/** A stored choice wins. Without one: a clear word in its name or goal, else the target, else a steady pick. */
export function emblemFor(plan: {
  name: string;
  goal_name?: string | null | undefined;
  is_goal: boolean;
  emblem?: Emblem | null | undefined;
}): Emblem {
  // A stored name this build does not know (a newer server) is ignored, not drawn.
  if (plan.emblem && EMBLEMS.includes(plan.emblem)) return plan.emblem;
  for (const text of [plan.name, plan.goal_name ?? '']) {
    if (BIKE.test(text)) return 'bike';
    if (TENT.test(text)) return 'tent';
  }
  if (plan.is_goal) return 'target';
  const seed = [...plan.name].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0);
  return seed % 2 === 0 ? 'sprout' : 'coins';
}

export function emblemVars(emblem: Emblem): CSSProperties {
  const { deep, mid, pale } = FAMILIES[emblem];
  return { '--plan-deep': deep, '--plan-mid': mid, '--plan-pale': pale } as CSSProperties;
}
