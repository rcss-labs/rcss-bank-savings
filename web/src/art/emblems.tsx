import type { CSSProperties, ReactNode } from 'react';

export type Emblem = 'sprout' | 'bike' | 'coins' | 'tent' | 'target';

export type Colours = { deep: string; mid: string; pale: string };

const BLUE: Colours = { deep: '#1f3a8a', mid: '#3b5fc4', pale: '#e0e7fa' };

/** The colour family of each emblem; the mid tones pass the palette check against each other on white. */
export const FAMILIES: Record<Emblem, Colours> = {
  sprout: { deep: '#0b5a63', mid: '#0a9aa6', pale: '#dcf2f3' },
  bike: BLUE,
  coins: { deep: '#8c2a3d', mid: '#d4546a', pale: '#fbe3e7' },
  tent: { deep: '#6f4a00', mid: '#b47a00', pale: '#fbeecb' },
  target: BLUE,
};

/** Each emblem is drawn on a 48 x 48 field in white, the family's pale tone and its deep tone. */
export const EMBLEMS: Record<Emblem, (f: Colours) => ReactNode> = {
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
};

const BIKE = /\b(bike|bicycle)s?\b|אופני/i;
const TENT = /\b(camp|camping|trip|hike)s?\b|קייטנ|מחנה|טיול/i;

/** A plan has no emblem of its own: a clear word in its name or goal, else the target, else a steady pick. */
export function emblemFor(plan: {
  name: string;
  goal_name?: string | null | undefined;
  is_goal: boolean;
}): Emblem {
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
