/** A typed builder per route, so no screen writes a URL by hand. */
export const paths = {
  signIn: (next?: string) => (next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in'),
  changePassword: () => '/change-password',
  account: () => '/account',
  kidHome: () => '/',
  kidPlan: (planId: number) => `/plans/${planId}`,
  kidRewards: () => '/rewards',
  parentOverview: () => '/parent',
  parentKid: (kidId: number) => `/parent/kids/${kidId}`,
  parentPlan: (planId: number) => `/parent/plans/${planId}`,
  parentDeposit: (planId: number) => `/parent/plans/${planId}/deposit`,
  parentWithdraw: (planId: number) => `/parent/plans/${planId}/withdraw`,
  parentPayOut: (planId: number) => `/parent/plans/${planId}/pay-out`,
  parentRollOver: (planId: number) => `/parent/plans/${planId}/roll-over`,
  parentReverse: (planId: number, entryId: number) => `/parent/plans/${planId}/entries/${entryId}/reverse`,
  parentPlanTypes: () => '/parent/plan-types',
  parentPlanTypeNew: () => '/parent/plan-types/new',
  parentPlanType: (planTypeId: number) => `/parent/plan-types/${planTypeId}`,
  parentOpenPlan: (kidId?: number) =>
    kidId === undefined ? '/parent/open-plan' : `/parent/open-plan?kid=${kidId}`,
  parentLiability: () => '/parent/liability',
  parentPeople: () => '/parent/people',
  parentSecurity: () => '/parent/security',
  parentRewards: (tab?: string) =>
    tab ? `/parent/rewards?tab=${encodeURIComponent(tab)}` : '/parent/rewards',
  parentPlanBonus: (planId: number) => `/parent/plans/${planId}/bonus`,
} as const;

export const startPath = (role: 'kid' | 'parent'): string =>
  role === 'parent' ? paths.parentOverview() : paths.kidHome();
