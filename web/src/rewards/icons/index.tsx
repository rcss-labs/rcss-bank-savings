import type { ReactNode } from 'react';
import type { IconId } from '@/lib/api/types';

export { Badge, type BadgeProps } from './Badge';

/**
 * The 16 achievement icons: single-colour line drawings on a 24 px grid, drawn by the shared
 * `svg.icon` rule (stroke 1.75, round caps and joins, no fill, currentColor). None mirrors in RTL.
 */
export const ICON_IDS = [
  'sprout',
  'coins',
  'piggy-bank',
  'rocket',
  'flag',
  'target',
  'flame',
  'trophy',
  'star',
  'medal',
  'gem',
  'mountain',
  'calendar',
  'lock',
  'gift',
  'crown',
] as const satisfies readonly IconId[];

// Compile-time check that the list above is not missing an id of the API union.
type MissingIconId = Exclude<IconId, (typeof ICON_IDS)[number]>;
const everyIdListed: MissingIconId extends never ? true : never = true;
void everyIdListed;

const DRAWINGS: Record<IconId, ReactNode> = {
  sprout: <path d="M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 15c0-3 2.5-5 7-5 0 3.5-3 5-7 5z" />,
  coins: <path d="M9 14A5 5 0 1 0 9 4a5 5 0 0 0 0 10zM14 10.1a5 5 0 1 1-3.9 3.9" />,
  // Body, snout, ear, eye, coin slot, two legs and a curl of tail.
  'piggy-bank': (
    <path d="M4 13a7.5 5.5 0 1 1 15 0 7.5 5.5 0 1 1-15 0zM19 11.2h2.2v3.6H19M14.5 8L16 5l2.4 2.3M16 11h.01M9.5 10.5h3M8 17.9v2.6M15 17.9v2.6M4.2 12c-1.3-.2-2-1-2.2-2.2" />
  ),
  rocket: (
    <path d="M12 3c3 2 4.5 5 4.5 8.5L14.5 15h-5l-2-3.5C7.5 8 9 5 12 3zM9.5 15l-2 4 3-1.5M14.5 15l2 4-3-1.5M12 9.5h.1" />
  ),
  flag: <path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6" />,
  target: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.1" />,
  flame: <path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-.5-5 1-8.5z" />,
  trophy: (
    <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5c0 3 1.2 4.5 3.2 4.8M16 6h3c0 3-1.2 4.5-3.2 4.8M12 13v4M8.5 20h7M10 17h4" />
  ),
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />,
  medal: <path d="M12 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 11.5L6.5 3h4L12 7l1.5-4h4L15 11.5" />,
  gem: <path d="M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11M7 4l2.5 5M17 4l-2.5 5" />,
  // A tall peak, a lower one in front of it and a snow line on the tall one.
  mountain: <path d="M2 20l7-14 7 14zM14 20l3.5-6.5 4 6.5M7 12.5l2-1.3 2 1.3" />,
  calendar: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  lock: <path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />,
  gift: (
    <path d="M4 10h16v4H4zM5.5 14v6h13v-6M12 10v10M12 10c-2 0-4-1-4-3a2 2 0 0 1 4 0zM12 10c2 0 4-1 4-3a2 2 0 0 0-4 0" />
  ),
  crown: <path d="M4 19h16M4.5 15.5l-1-8.5L8 10.5 12 5l4 5.5L20.5 7l-1 8.5z" />,
};

export type RewardIconProps = {
  id: IconId | string;
  /** Gives the icon an accessible name; without it the icon is decorative. */
  title?: string;
};

function isIconId(id: string): id is IconId {
  return Object.hasOwn(DRAWINGS, id);
}

/** One of the achievement icons; an id the app does not know draws the star, never nothing. */
export function RewardIcon({ id, title }: RewardIconProps) {
  const drawing = DRAWINGS[isIconId(id) ? id : 'star'];
  const accessibility = title
    ? { role: 'img' as const, 'aria-label': title }
    : { 'aria-hidden': true as const };
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative unless a title is given, then named by aria-label
    <svg className="icon" viewBox="0 0 24 24" focusable="false" {...accessibility}>
      {drawing}
    </svg>
  );
}
