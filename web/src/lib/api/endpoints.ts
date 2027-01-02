import type { Emblem } from '@/art';
import { request } from './client';
import type {
  Achievement,
  Award,
  AwardStatus,
  BankRewardSettings,
  Challenge,
  DepositRequest,
  DepositRequestStatus,
  DepositResult,
  Earnings,
  Entry,
  Forecast,
  Home,
  IconId,
  KidRewardSettings,
  KidRewards,
  Lang,
  Liability,
  ManualBonusResult,
  Me,
  Overview,
  Plan,
  PlanSummary,
  PlanType,
  Policy,
  Recap,
  Reminder,
  RequestOptions,
  RequestSource,
  RewardSettings,
  Role,
  Series,
  Simulation,
  Source,
  StreakRule,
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
  emblem?: Emblem;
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
export const getMe = (signal?: AbortSignal) => request<Me>('GET', '/auth/me', signalOption(signal));
export const changeOwnPassword = (input: { current_password: string; new_password: string }) =>
  request<undefined>('POST', '/me/password', { body: input });
export const setOwnLanguage = (language: Lang) =>
  request<{ language: Lang }>('PATCH', '/me', { body: { language } });

// Password policy
export const getOwnPolicy = (signal?: AbortSignal) =>
  request<Policy>('GET', '/security/password-policy', signalOption(signal));
export const listPolicies = (signal?: AbortSignal) =>
  request<Policy[]>('GET', '/security/password-policies', signalOption(signal));
export const savePolicy = (role: Role, policy: Omit<Policy, 'role'>) =>
  request<Policy>('PUT', `/security/password-policies/${role}`, { body: policy });

// Users
export const listUsers = (signal?: AbortSignal) => request<User[]>('GET', '/users', signalOption(signal));
export const createUser = (input: UserInput) => request<User>('POST', '/users', { body: input });
export const updateUser = (id: number, input: UserUpdate) =>
  request<User>('PATCH', `/users/${id}`, { body: input });
export const resetPassword = (id: number, password: string) =>
  request<undefined>('POST', `/users/${id}/password`, { body: { password } });

// Plan types
export const listPlanTypes = (signal?: AbortSignal) =>
  request<PlanType[]>('GET', '/plan-types', signalOption(signal));
export const getPlanType = (id: number, signal?: AbortSignal) =>
  request<PlanType>('GET', `/plan-types/${id}`, signalOption(signal));
export const createPlanType = (input: PlanTypeInput) =>
  request<PlanType>('POST', '/plan-types', { body: input });
export const updatePlanType = (id: number, input: PlanTypeUpdate) =>
  request<PlanType>('PATCH', `/plan-types/${id}`, { body: input });

// Plans
export const listPlans = (kidId?: number, signal?: AbortSignal) =>
  request<Plan[]>('GET', '/plans', { query: { kid_id: kidId }, ...signalOption(signal) });
export const getPlan = (id: number, signal?: AbortSignal) =>
  request<Plan>('GET', `/plans/${id}`, signalOption(signal));
export const openPlan = (input: PlanInput, idempotencyKey: string) =>
  request<Plan>('POST', '/plans', { body: input, idempotencyKey });
export const updatePlan = (id: number, input: PlanUpdate) =>
  request<Plan>('PATCH', `/plans/${id}`, { body: input });
export const setPlanEmblem = (id: number, emblem: Emblem | null) =>
  request<Plan>('PUT', `/plans/${id}/emblem`, { body: { emblem } });
export const getSummary = (planId: number, signal?: AbortSignal) =>
  request<PlanSummary>('GET', `/plans/${planId}/summary`, signalOption(signal));
export const listEntries = (planId: number, signal?: AbortSignal) =>
  request<Entry[]>('GET', `/plans/${planId}/entries`, signalOption(signal));
export const getSeries = (planId: number, signal?: AbortSignal) =>
  request<Series>('GET', `/plans/${planId}/series`, signalOption(signal));

// Reports
export const getHome = (signal?: AbortSignal) => request<Home>('GET', '/home', signalOption(signal));
export const getKidHome = (kidId: number, signal?: AbortSignal) =>
  request<Home>('GET', `/kids/${kidId}/home`, signalOption(signal));
export const getOverview = (signal?: AbortSignal) =>
  request<Overview>('GET', '/overview', signalOption(signal));
export const getLiability = (signal?: AbortSignal) =>
  request<Liability>('GET', '/liability', signalOption(signal));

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

export type KidRewardSettingsInput = Omit<KidRewardSettings, 'kid_id'>;
export type StreakRuleInput = Omit<StreakRule, 'id' | 'counts_from' | 'below_minimum_kid_ids' | 'active'> & {
  active?: boolean;
};
export type StreakRuleUpdate = Partial<StreakRuleInput>;
/** `day_of_month` may be left out; the server then stores null (every kind but requests_every_month). */
export type ChallengeInput = Omit<Challenge, 'id' | 'active' | 'day_of_month'> & {
  active?: boolean;
  day_of_month?: number | null;
};
export type ChallengeUpdate = Partial<ChallengeInput>;
export type AchievementInput = Omit<Achievement, 'id' | 'active' | 'day_of_month'> & {
  active?: boolean;
  day_of_month?: number | null;
};
export type AchievementUpdate = Partial<AchievementInput>;
export type AwardFilter = { status?: AwardStatus; kidId?: number };
export type BonusInput = { amount_agorot: number; note: string };

// Reward settings
export const getRewardSettings = (signal?: AbortSignal) =>
  request<RewardSettings>('GET', '/rewards/settings', signalOption(signal));
export const saveBankRewardSettings = (input: BankRewardSettings) =>
  request<BankRewardSettings>('PUT', '/rewards/settings', { body: input });
export const saveKidRewardSettings = (kidId: number, input: KidRewardSettingsInput) =>
  request<KidRewardSettings>('PUT', `/rewards/settings/kids/${kidId}`, { body: input });

// Streak rules
export const listStreakRules = (signal?: AbortSignal) =>
  request<StreakRule[]>('GET', '/rewards/streak-rules', signalOption(signal));
export const createStreakRule = (input: StreakRuleInput, idempotencyKey: string) =>
  request<StreakRule>('POST', '/rewards/streak-rules', { body: input, idempotencyKey });
export const updateStreakRule = (id: number, input: StreakRuleUpdate) =>
  request<StreakRule>('PATCH', `/rewards/streak-rules/${id}`, { body: input });
export const deleteStreakRule = (id: number) => request<undefined>('DELETE', `/rewards/streak-rules/${id}`);

// Challenges
export const listChallenges = (signal?: AbortSignal) =>
  request<Challenge[]>('GET', '/rewards/challenges', signalOption(signal));
export const createChallenge = (input: ChallengeInput, idempotencyKey: string) =>
  request<Challenge>('POST', '/rewards/challenges', { body: input, idempotencyKey });
export const updateChallenge = (id: number, input: ChallengeUpdate) =>
  request<Challenge>('PATCH', `/rewards/challenges/${id}`, { body: input });
export const deleteChallenge = (id: number) => request<undefined>('DELETE', `/rewards/challenges/${id}`);
export const markChallengeCompleted = (challengeId: number, kidId: number) =>
  request<Award>('POST', `/rewards/challenges/${challengeId}/completions`, { body: { kid_id: kidId } });

// Achievements
export const listAchievements = (signal?: AbortSignal) =>
  request<Achievement[]>('GET', '/rewards/achievements', signalOption(signal));
export const createAchievement = (input: AchievementInput, idempotencyKey?: string) =>
  request<Achievement>('POST', '/rewards/achievements', {
    body: input,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });
export const updateAchievement = (id: number, input: AchievementUpdate) =>
  request<Achievement>('PATCH', `/rewards/achievements/${id}`, { body: input });
export const deleteAchievement = (id: number) => request<undefined>('DELETE', `/rewards/achievements/${id}`);
export const grantAchievement = (achievementId: number, kidId: number, idempotencyKey?: string) =>
  request<Award>('POST', `/rewards/achievements/${achievementId}/grants`, {
    body: { kid_id: kidId },
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });
export const listIcons = (signal?: AbortSignal) =>
  request<IconId[]>('GET', '/rewards/icons', signalOption(signal));

// Awards and bonuses
export const listAwards = (filter: AwardFilter = {}, signal?: AbortSignal) =>
  request<Award[]>('GET', '/rewards/awards', {
    query: { status: filter.status, kid_id: filter.kidId },
    ...signalOption(signal),
  });
/** A waiting award with no plan must be approved with the plan to pay into. */
export const approveAward = (awardId: number, planId?: number) =>
  request<Award>('POST', `/rewards/awards/${awardId}/approve`, {
    body: planId === undefined ? {} : { plan_id: planId },
  });
export const declineAward = (awardId: number) => request<Award>('POST', `/rewards/awards/${awardId}/decline`);
export const recordBonus = (planId: number, input: BonusInput, mode: MoneyMode) =>
  request<ManualBonusResult>('POST', `/plans/${planId}/bonuses`, moneyOptions(mode, input));

// Kid rewards, recaps and insights
export const getKidRewards = (kidId: number, signal?: AbortSignal) =>
  request<KidRewards>('GET', `/kids/${kidId}/rewards`, signalOption(signal));
export const listRecaps = (kidId: number, signal?: AbortSignal) =>
  request<Recap[]>('GET', `/kids/${kidId}/recaps`, signalOption(signal));
/** `month` is `YYYY-MM`. */
export const markRecapSeen = (kidId: number, month: string) =>
  request<undefined>('POST', `/kids/${kidId}/recaps/${month}/seen`);
export const getForecast = (planId: number, signal?: AbortSignal) =>
  request<Forecast>('GET', `/plans/${planId}/forecast`, signalOption(signal));
export const getSimulation = (
  planId: number,
  monthlyDepositAgorot: number,
  months: number,
  signal?: AbortSignal,
) =>
  request<Simulation>('GET', `/plans/${planId}/simulation`, {
    query: { monthly_deposit_agorot: monthlyDepositAgorot, months },
    ...signalOption(signal),
  });
export const getEarnings = (kidId: number, signal?: AbortSignal) =>
  request<Earnings>('GET', `/kids/${kidId}/earnings`, signalOption(signal));

export type CreateDepositRequestInput = {
  plan_id: number;
  amount_agorot: number;
  source: RequestSource;
  note: string;
};
export type KidRequestFilter = { status?: DepositRequestStatus; planId?: number };
export type RequestFilter = KidRequestFilter & { kidId?: number };

// Deposit requests and reminders
export const createDepositRequest = (input: CreateDepositRequestInput, idempotencyKey: string) =>
  request<DepositRequest>('POST', '/deposit-requests', { body: input, idempotencyKey });
export const cancelDepositRequest = (id: number) =>
  request<DepositRequest>('POST', `/deposit-requests/${id}/cancel`);
export const listKidDepositRequests = (kidId: number, filter: KidRequestFilter = {}, signal?: AbortSignal) =>
  request<DepositRequest[]>('GET', `/kids/${kidId}/deposit-requests`, {
    query: { status: filter.status, plan_id: filter.planId },
    ...signalOption(signal),
  });
export const listDepositRequests = (filter: RequestFilter = {}, signal?: AbortSignal) =>
  request<DepositRequest[]>('GET', '/deposit-requests', {
    query: { status: filter.status, kid_id: filter.kidId, plan_id: filter.planId },
    ...signalOption(signal),
  });
/** Approval is exactly as asked: the amount, plan and source come from the request, never from the body. */
export const approveDepositRequest = (id: number, mode: MoneyMode) =>
  request<DepositResult>('POST', `/deposit-requests/${id}/approve`, moneyOptions(mode, undefined));
export const declineDepositRequest = (id: number, reason: string) =>
  request<DepositRequest>('POST', `/deposit-requests/${id}/decline`, { body: { reason } });
export const getRequestOptions = (planId: number, signal?: AbortSignal) =>
  request<RequestOptions>('GET', `/plans/${planId}/deposit-request-options`, signalOption(signal));
export const getReminder = (kidId: number, signal?: AbortSignal) =>
  request<Reminder>('GET', `/kids/${kidId}/reminder`, signalOption(signal));

function signalOption(signal: AbortSignal | undefined): Signal {
  return signal ? { signal } : {};
}
