/** Every savings stamp, in the order a picker offers them. */
export const EMBLEMS = [
  'sprout',
  'bike',
  'coins',
  'tent',
  'target',
  'plane',
  'car',
  'scooter',
  'ball',
  'gamepad',
  'phone',
  'laptop',
  'headphones',
  'camera',
  'guitar',
  'book',
  'palette',
  'paw',
  'gift',
  'rocket',
] as const;

export type Emblem = (typeof EMBLEMS)[number];
