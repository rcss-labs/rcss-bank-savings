import type { Achievement, StreakRule } from '@/lib/api';
import type { Formatter } from '@/lib/format';
import type { Translator } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { formatMultiple } from './draft';
import type { AchievementMessageKey } from './messages';

/** The condition in one sentence, in the words of the active language. */
export function conditionText(
  achievement: Achievement,
  streakRules: StreakRule[],
  t: Translator<AchievementMessageKey>,
  format: Formatter,
): string {
  const count = achievement.target_count ?? 0;
  switch (achievement.kind) {
    case 'interest_total':
      return t('cond_interest_total', { amount: format.money(achievement.threshold_agorot ?? 0) });
    case 'balance_multiple':
      return t('cond_balance_multiple', { multiple: formatMultiple(achievement.multiple_percent ?? 0) });
    case 'plans_held_to_end':
      return t('cond_plans_held_to_end', { count });
    case 'goals_reached':
      return t('cond_goals_reached', { count });
    case 'challenges_completed':
      return t('cond_challenges_completed', { count });
    case 'streak_completed': {
      const rule = streakRules.find((candidate) => candidate.id === achievement.streak_rule_id);
      return rule
        ? t('cond_streak_completed', { count, rule: isolate(rule.name) })
        : t('cond_streak_missing', { count });
    }
    case 'requests_deposited':
      return t('cond_requests_deposited', { count });
    case 'requests_on_time':
      return t('cond_requests_on_time', { count, day: achievement.day_of_month ?? 0 });
    case 'parent_awarded':
      return t('cond_parent_awarded');
  }
}
