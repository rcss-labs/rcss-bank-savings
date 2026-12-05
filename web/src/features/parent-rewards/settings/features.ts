import type { FeatureName } from '@/lib/api';
import type { SettingsKey } from './messages';

/** The eight switches, in the order the screen shows them. */
export const FEATURE_NAMES: readonly FeatureName[] = [
  'streaks',
  'challenges',
  'achievements',
  'forecast',
  'simulator',
  'earnings',
  'recap',
  'requests',
];

export const FEATURE_TEXT: Record<FeatureName, { name: SettingsKey; note: SettingsKey }> = {
  streaks: { name: 'streaks_name', note: 'streaks_note' },
  challenges: { name: 'challenges_name', note: 'challenges_note' },
  achievements: { name: 'achievements_name', note: 'achievements_note' },
  forecast: { name: 'forecast_name', note: 'forecast_note' },
  simulator: { name: 'simulator_name', note: 'simulator_note' },
  earnings: { name: 'earnings_name', note: 'earnings_note' },
  recap: { name: 'recap_name', note: 'recap_note' },
  requests: { name: 'requests_name', note: 'requests_note' },
};
