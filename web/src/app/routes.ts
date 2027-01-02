import { type ComponentType, lazy } from 'react';
import Account from '@/features/account';
import BonusForm from '@/features/bonus-form';
import ChangePassword from '@/features/change-password';
import KidHome from '@/features/kid-home';
import KidPlan from '@/features/kid-plan';
import { AskForm } from '@/features/kid-requests';
import KidRewards from '@/features/kid-rewards';
import { DepositForm, PayoutForm, ReversalForm, RolloverForm, WithdrawalForm } from '@/features/money-forms';
import ParentKid from '@/features/parent-kid';
import ParentLiability from '@/features/parent-liability';
import ParentOpenPlan from '@/features/parent-open-plan';
import ParentOverview from '@/features/parent-overview';
import ParentPeople from '@/features/parent-people';
import ParentPlan from '@/features/parent-plan';
import { PlanTypeEdit, PlanTypesList } from '@/features/parent-plan-types';
import { ApproveRequest } from '@/features/parent-requests';
import ParentSecurity from '@/features/parent-security';
import SignIn from '@/features/sign-in';

// The largest screen, used by parents only: downloaded on first visit.
const ParentRewards = lazy(() => import('@/features/parent-rewards'));

export type AppRoute = {
  name: string;
  path: string;
  access: 'public' | 'any' | 'kid' | 'parent';
  component: ComponentType;
  /** Money forms: on phones the confirm bar takes the place of the bottom navigation bar. */
  formPage?: boolean;
};

/** First match wins, so `/parent/plan-types/new` comes before `/parent/plan-types/:planTypeId`. */
export const routes: AppRoute[] = [
  { name: 'sign-in', path: '/sign-in', access: 'public', component: SignIn },
  { name: 'change-password', path: '/change-password', access: 'any', component: ChangePassword },
  { name: 'account', path: '/account', access: 'any', component: Account },
  { name: 'kid-home', path: '/', access: 'kid', component: KidHome },
  { name: 'kid-plan', path: '/plans/:planId', access: 'kid', component: KidPlan },
  { name: 'kid-ask', path: '/plans/:planId/ask', access: 'kid', component: AskForm, formPage: true },
  { name: 'kid-rewards', path: '/rewards', access: 'kid', component: KidRewards },
  { name: 'parent-overview', path: '/parent', access: 'parent', component: ParentOverview },
  { name: 'parent-kid', path: '/parent/kids/:kidId', access: 'parent', component: ParentKid },
  { name: 'parent-plan', path: '/parent/plans/:planId', access: 'parent', component: ParentPlan },
  {
    name: 'parent-deposit',
    path: '/parent/plans/:planId/deposit',
    access: 'parent',
    component: DepositForm,
    formPage: true,
  },
  {
    name: 'parent-withdraw',
    path: '/parent/plans/:planId/withdraw',
    access: 'parent',
    component: WithdrawalForm,
    formPage: true,
  },
  {
    name: 'parent-pay-out',
    path: '/parent/plans/:planId/pay-out',
    access: 'parent',
    component: PayoutForm,
    formPage: true,
  },
  {
    name: 'parent-roll-over',
    path: '/parent/plans/:planId/roll-over',
    access: 'parent',
    component: RolloverForm,
    formPage: true,
  },
  {
    name: 'parent-reverse',
    path: '/parent/plans/:planId/entries/:entryId/reverse',
    access: 'parent',
    component: ReversalForm,
    formPage: true,
  },
  { name: 'parent-plan-types', path: '/parent/plan-types', access: 'parent', component: PlanTypesList },
  { name: 'parent-plan-type-new', path: '/parent/plan-types/new', access: 'parent', component: PlanTypeEdit },
  {
    name: 'parent-plan-type',
    path: '/parent/plan-types/:planTypeId',
    access: 'parent',
    component: PlanTypeEdit,
  },
  { name: 'parent-open-plan', path: '/parent/open-plan', access: 'parent', component: ParentOpenPlan },
  { name: 'parent-liability', path: '/parent/liability', access: 'parent', component: ParentLiability },
  { name: 'parent-people', path: '/parent/people', access: 'parent', component: ParentPeople },
  { name: 'parent-security', path: '/parent/security', access: 'parent', component: ParentSecurity },
  { name: 'parent-rewards', path: '/parent/rewards', access: 'parent', component: ParentRewards },
  {
    name: 'parent-request-approve',
    path: '/parent/requests/:requestId/approve',
    access: 'parent',
    component: ApproveRequest,
    formPage: true,
  },
  {
    name: 'parent-bonus',
    path: '/parent/plans/:planId/bonus',
    access: 'parent',
    component: BonusForm,
    formPage: true,
  },
];

export { paths, startPath } from './paths';
