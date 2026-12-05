import type { Achievement, AchievementInput, AchievementKind, IconId } from '@/lib/api';
import { BIDI_MARKS } from '@/lib/format/bidi';
import { MAX_NAME_LENGTH } from '../limits';

export const KINDS: readonly AchievementKind[] = [
  'interest_total',
  'balance_multiple',
  'plans_held_to_end',
  'goals_reached',
  'streak_completed',
  'challenges_completed',
  'parent_awarded',
  'requests_deposited',
  'requests_on_time',
];

/** What the form holds while it is open; numbers are typed text until they are checked. */
export type AchievementDraft = {
  name: string;
  description: string;
  icon: IconId;
  kind: AchievementKind;
  /** Agorot of interest, for interest_total. */
  amount: number | null;
  /** The multiple as typed ("2", "2.5"), for balance_multiple. */
  multiple: string;
  /** The typed count, for the count kinds, streak_completed and requests_on_time. */
  count: string;
  /** The typed day of the month (1 to 28), for requests_on_time. */
  day: string;
  /** The chosen streak rule's id as text, or "" when none is chosen. */
  streakRuleId: string;
  /** Agorot of bonus; null when the field is empty. */
  bonus: number | null;
  hidden: boolean;
  active: boolean;
};

export type DraftProblem = 'name' | 'amount' | 'multiple' | 'count' | 'day' | 'streak' | 'bonus';

const MIN_MULTIPLE_PERCENT = 101;
const MAX_MULTIPLE_PERCENT = 10000;
const MAX_COUNT = 1000;
const MAX_DAY = 28;

export function draftFrom(achievement: Achievement | null): AchievementDraft {
  if (achievement === null) {
    return {
      name: '',
      description: '',
      icon: 'star',
      kind: 'interest_total',
      amount: null,
      multiple: '',
      count: '',
      day: '',
      streakRuleId: '',
      bonus: 0,
      hidden: false,
      active: true,
    };
  }
  return {
    name: achievement.name,
    description: achievement.description,
    icon: achievement.icon,
    kind: achievement.kind,
    amount: achievement.threshold_agorot,
    multiple: achievement.multiple_percent === null ? '' : String(achievement.multiple_percent / 100),
    count: achievement.target_count === null ? '' : String(achievement.target_count),
    day: achievement.day_of_month === null ? '' : String(achievement.day_of_month),
    streakRuleId: achievement.streak_rule_id === null ? '' : String(achievement.streak_rule_id),
    bonus: achievement.bonus_agorot,
    hidden: achievement.hidden,
    active: achievement.active,
  };
}

/** A typed multiple such as "2", "2.5" or "× 2.0" as basis points of percent (200, 250, 200). Null when unreadable. */
export function parseMultiple(raw: string): number | null {
  const text = raw
    .replace(BIDI_MARKS, '')
    .trim()
    .replace(/^[×x]\s*/i, '');
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** A typed count from 1 to 1000; null when it is not a whole number in that range. */
export function parseCount(raw: string): number | null {
  const text = raw.replace(BIDI_MARKS, '').trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const count = Number(text);
  return count >= 1 && count <= MAX_COUNT ? count : null;
}

/** A typed day of the month from 1 to 28; null when it is not a whole number in that range. */
export function parseDay(raw: string): number | null {
  const text = raw.replace(BIDI_MARKS, '').trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const day = Number(text);
  return day >= 1 && day <= MAX_DAY ? day : null;
}

/** The multiple in words: 200 is "2", 250 is "2.5". */
export function formatMultiple(percent: number): string {
  return String(percent / 100);
}

export type CountKind =
  | 'plans_held_to_end'
  | 'goals_reached'
  | 'challenges_completed'
  | 'streak_completed'
  | 'requests_deposited';

export function isCountKind(kind: AchievementKind): kind is CountKind {
  return (
    kind === 'plans_held_to_end' ||
    kind === 'goals_reached' ||
    kind === 'challenges_completed' ||
    kind === 'streak_completed' ||
    kind === 'requests_deposited'
  );
}

/** The field each kind takes; the other parameters are sent as null. */
export function parameterFor(
  kind: AchievementKind,
): 'amount' | 'multiple' | 'count' | 'count_day' | 'streak' | 'none' {
  switch (kind) {
    case 'interest_total':
      return 'amount';
    case 'balance_multiple':
      return 'multiple';
    case 'plans_held_to_end':
    case 'goals_reached':
    case 'challenges_completed':
    case 'requests_deposited':
      return 'count';
    case 'requests_on_time':
      return 'count_day';
    case 'streak_completed':
      return 'streak';
    case 'parent_awarded':
      return 'none';
  }
}

export type DraftCheck = { problems: DraftProblem[]; input: AchievementInput | null };

/** Checks the draft and builds the request body; the input is null while any problem is left. */
export function checkDraft(draft: AchievementDraft): DraftCheck {
  const problems: DraftProblem[] = [];
  const name = draft.name.trim();
  if (name === '' || [...name].length > MAX_NAME_LENGTH) problems.push('name');
  if (draft.bonus === null || draft.bonus < 0) problems.push('bonus');

  let thresholdAgorot: number | null = null;
  let multiplePercent: number | null = null;
  let targetCount: number | null = null;
  let streakRuleId: number | null = null;
  let dayOfMonth: number | null = null;
  switch (parameterFor(draft.kind)) {
    case 'amount':
      if (draft.amount === null || draft.amount <= 0) problems.push('amount');
      thresholdAgorot = draft.amount;
      break;
    case 'multiple': {
      const percent = parseMultiple(draft.multiple);
      if (percent === null || percent < MIN_MULTIPLE_PERCENT || percent > MAX_MULTIPLE_PERCENT) {
        problems.push('multiple');
      }
      multiplePercent = percent;
      break;
    }
    case 'count': {
      targetCount = parseCount(draft.count);
      if (targetCount === null) problems.push('count');
      break;
    }
    case 'count_day': {
      targetCount = parseCount(draft.count);
      if (targetCount === null) problems.push('count');
      dayOfMonth = parseDay(draft.day);
      if (dayOfMonth === null) problems.push('day');
      break;
    }
    case 'streak': {
      streakRuleId = draft.streakRuleId === '' ? null : Number(draft.streakRuleId);
      if (streakRuleId === null) problems.push('streak');
      targetCount = parseCount(draft.count);
      if (targetCount === null) problems.push('count');
      break;
    }
    case 'none':
      break;
  }

  if (problems.length > 0) return { problems, input: null };
  return {
    problems,
    input: {
      name,
      description: draft.description.trim(),
      icon: draft.icon,
      kind: draft.kind,
      threshold_agorot: thresholdAgorot,
      multiple_percent: multiplePercent,
      target_count: targetCount,
      streak_rule_id: streakRuleId,
      day_of_month: dayOfMonth,
      bonus_agorot: draft.bonus ?? 0,
      hidden: draft.hidden,
      active: draft.active,
    },
  };
}

/** The progress target the preview bar shows, in the unit of the kind. */
export function previewTarget(draft: AchievementDraft): number {
  switch (parameterFor(draft.kind)) {
    case 'amount':
      return draft.amount ?? 0;
    case 'multiple':
      return parseMultiple(draft.multiple) ?? 0;
    case 'count':
    case 'count_day':
    case 'streak':
      return parseCount(draft.count) ?? 0;
    case 'none':
      return 0;
  }
}
