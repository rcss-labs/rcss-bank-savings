import { request } from './client';
import type {
  DepositResult,
  Entry,
  Home,
  Lang,
  Liability,
  Me,
  Overview,
  Plan,
  PlanSummary,
  PlanType,
  Policy,
  Role,
  Series,
  Source,
  TakeOutResult,
  Terms,
  User,
} from './types';

type Signal = { signal?: AbortSignal };

/** A money call is either a preview (dry run) or a real write that carries an Idempotency-Key. */
export type MoneyMode = { dryRun: true } | { idempotencyKey: string };

function moneyOptions(mode: MoneyMode, body: unknown) {
  return 'dryRun' in mode
    ? { body, query: { dry_run: true } }
    : { body, idempotencyKey: mode.idempotencyKey };
}

export type PlanTypeInput = { name: string; description: string; offered?: boolean } & Terms;
export type PlanTypeUpdate = Partial<PlanTypeInput>;
export type PlanInput = {
  kid_id: number;
  plan_type_id: number;
  name: string;
  goal_name?: string;
  goal_amount_agorot?: number;
  term_overrides?: Partial<Terms>;
};
export type PlanUpdate = {
  name?: string;
  goal_name?: string | null;
  goal_amount_agorot?: number | null;
};
export type UserInput = { role: Role; username: string; display_name: string; password: string };
export type UserUpdate = Partial<
  Pick<User, 'display_name' | 'language' | 'pocket_money_agorot' | 'min_saving_agorot' | 'active'>
>;
export type DepositInput = {
  amount_agorot: number;
  source: Source;
  effective_date?: string;
  note: string;
};
export type TakeOutInput = { amount_agorot: number; note: string };
export type RollOverInput = {
  target_plan_id: number;
  amount_agorot: number;
  charge_tax: boolean;
  note: string;
};

// Session
export const login = (input: { username: string; password: string }) =>
  request<Me>('POST', '/auth/login', { body: input });
export const logout = () => request<undefined>('POST', '/auth/logout');
export const getMe = (signal?: AbortSignal) => request<Me>('GET', '/auth/me', withSignal(signal));
export const changeOwnPassword = (input: { current_password: string; new_password: string }) =>
  request<undefined>('POST', '/me/password', { body: input });
export const setOwnLanguage = (language: Lang) =>
  request<{ language: Lang }>('PATCH', '/me', { body: { language } });

// Password policy
export const getOwnPolicy = (signal?: AbortSignal) =>
  request<Policy>('GET', '/security/password-policy', withSignal(signal));
export const listPolicies = (signal?: AbortSignal) =>
  request<Policy[]>('GET', '/security/password-policies', withSignal(signal));
export const savePolicy = (role: Role, policy: Omit<Policy, 'role'>) =>
  request<Policy>('PUT', `/security/password-policies/${role}`, { body: policy });

// Users
export const listUsers = (signal?: AbortSignal) => request<User[]>('GET', '/users', withSignal(signal));
export const createUser = (input: UserInput) => request<User>('POST', '/users', { body: input });
export const updateUser = (id: number, input: UserUpdate) =>
  request<User>('PATCH', `/users/${id}`, { body: input });
export const resetPassword = (id: number, password: string) =>
  request<undefined>('POST', `/users/${id}/password`, { body: { password } });

// Plan types
export const listPlanTypes = (signal?: AbortSignal) =>
  request<PlanType[]>('GET', '/plan-types', withSignal(signal));
export const getPlanType = (id: number, signal?: AbortSignal) =>
  request<PlanType>('GET', `/plan-types/${id}`, withSignal(signal));
export const createPlanType = (input: PlanTypeInput) =>
  request<PlanType>('POST', '/plan-types', { body: input });
export const updatePlanType = (id: number, input: PlanTypeUpdate) =>
  request<PlanType>('PATCH', `/plan-types/${id}`, { body: input });

// Plans
export const listPlans = (kidId?: number, signal?: AbortSignal) =>
  request<Plan[]>('GET', '/plans', { query: { kid_id: kidId }, ...signalOption(signal) });
export const getPlan = (id: number, signal?: AbortSignal) =>
  request<Plan>('GET', `/plans/${id}`, withSignal(signal));
export const openPlan = (input: PlanInput, idempotencyKey: string) =>
  request<Plan>('POST', '/plans', { body: input, idempotencyKey });
export const updatePlan = (id: number, input: PlanUpdate) =>
  request<Plan>('PATCH', `/plans/${id}`, { body: input });
export const getSummary = (planId: number, signal?: AbortSignal) =>
  request<PlanSummary>('GET', `/plans/${planId}/summary`, withSignal(signal));
export const listEntries = (planId: number, signal?: AbortSignal) =>
  request<Entry[]>('GET', `/plans/${planId}/entries`, withSignal(signal));
export const getSeries = (planId: number, signal?: AbortSignal) =>
  request<Series>('GET', `/plans/${planId}/series`, withSignal(signal));

// Reports
export const getHome = (signal?: AbortSignal) => request<Home>('GET', '/home', withSignal(signal));
export const getKidHome = (kidId: number, signal?: AbortSignal) =>
  request<Home>('GET', `/kids/${kidId}/home`, withSignal(signal));
export const getOverview = (signal?: AbortSignal) =>
  request<Overview>('GET', '/overview', withSignal(signal));
export const getLiability = (signal?: AbortSignal) =>
  request<Liability>('GET', '/liability', withSignal(signal));

// Money
export const deposit = (planId: number, input: DepositInput, mode: MoneyMode) =>
  request<DepositResult>('POST', `/plans/${planId}/deposits`, moneyOptions(mode, input));
export const withdraw = (planId: number, input: TakeOutInput, mode: MoneyMode) =>
  request<TakeOutResult>('POST', `/plans/${planId}/withdrawals`, moneyOptions(mode, input));
export const payOut = (planId: number, input: TakeOutInput, mode: MoneyMode) =>
  request<TakeOutResult>('POST', `/plans/${planId}/payouts`, moneyOptions(mode, input));
export const rollOver = (planId: number, input: RollOverInput, mode: MoneyMode) =>
  request<TakeOutResult>('POST', `/plans/${planId}/rollovers`, moneyOptions(mode, input));
export const reverse = (entryId: number, input: { note: string }, mode: MoneyMode) =>
  request<Entry[]>('POST', `/entries/${entryId}/reversal`, moneyOptions(mode, input));

function signalOption(signal: AbortSignal | undefined): Signal {
  return signal ? { signal } : {};
}
function withSignal(signal: AbortSignal | undefined): Signal {
  return signalOption(signal);
}
