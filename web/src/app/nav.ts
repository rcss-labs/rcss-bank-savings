import type { Role } from '@/lib/api';
import type { AppKey } from './messages';
import { paths } from './paths';

export type IconName =
  | 'home'
  | 'overview'
  | 'plan-types'
  | 'liability'
  | 'people'
  | 'security'
  | 'rewards'
  | 'account';

export type NavItem = {
  name: string;
  to: string;
  labelKey: Extract<AppKey, `nav_${string}`>;
  icon: IconName;
  /** Reserved items (Rewards, plan 3) stay in the list but are not rendered until enabled. */
  enabled: boolean;
};

const kidItems: NavItem[] = [
  { name: 'home', to: paths.kidHome(), labelKey: 'nav_home', icon: 'home', enabled: true },
  { name: 'rewards', to: paths.kidRewards(), labelKey: 'nav_rewards', icon: 'rewards', enabled: false },
  { name: 'account', to: paths.account(), labelKey: 'nav_account', icon: 'account', enabled: true },
];

const parentItems: NavItem[] = [
  { name: 'overview', to: paths.parentOverview(), labelKey: 'nav_overview', icon: 'overview', enabled: true },
  {
    name: 'plan-types',
    to: paths.parentPlanTypes(),
    labelKey: 'nav_plan_types',
    icon: 'plan-types',
    enabled: true,
  },
  {
    name: 'liability',
    to: paths.parentLiability(),
    labelKey: 'nav_liability',
    icon: 'liability',
    enabled: true,
  },
  { name: 'people', to: paths.parentPeople(), labelKey: 'nav_people', icon: 'people', enabled: true },
  { name: 'security', to: paths.parentSecurity(), labelKey: 'nav_security', icon: 'security', enabled: true },
  { name: 'rewards', to: paths.parentRewards(), labelKey: 'nav_rewards', icon: 'rewards', enabled: false },
  { name: 'account', to: paths.account(), labelKey: 'nav_account', icon: 'account', enabled: true },
];

/** The navigation for a role in display order; direction.md fixes the order. */
export function navItems(role: Role): NavItem[] {
  return (role === 'parent' ? parentItems : kidItems).map((item) => ({ ...item }));
}

// Pages that belong to a section without living under its own path.
const SECTION_PREFIXES: Record<string, string[]> = {
  home: ['/plans/'],
  account: ['/change-password'],
  overview: ['/parent/kids/', '/parent/plans/', '/parent/open-plan'],
};

/** Whether the page at `pathname` is inside the item's section (the item gets `aria-current`). */
export function isNavCurrent(item: NavItem, pathname: string): boolean {
  if (pathname === item.to) return true;
  if (SECTION_PREFIXES[item.name]?.some((prefix) => pathname.startsWith(prefix))) return true;
  return item.to !== '/' && item.to !== '/parent' && pathname.startsWith(`${item.to}/`);
}
