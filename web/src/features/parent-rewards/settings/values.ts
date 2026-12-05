import type { BankRewardSettings, Features, KidRewardSettings, KidRewardSettingsInput } from '@/lib/api';

/** What a card's form holds: the switches, the limit in agorot (null while empty or unreadable) and the bank's forecast fields. */
export type BankValues = {
  features: Features;
  limit: number | null;
  window: string;
  extra: number | null;
  /** The reminder start day as typed; reminderStartDay turns it into a number when saved. */
  startDay: string;
};

export type KidValues = {
  features: Features;
  limit: number | null;
};

export const FORECAST_WINDOW_MIN = 1;
export const FORECAST_WINDOW_MAX = 12;
export const REMINDER_START_DAY_MIN = 1;
export const REMINDER_START_DAY_MAX = 28;

function featuresOf(source: Features): Features {
  return {
    streaks: source.streaks,
    challenges: source.challenges,
    achievements: source.achievements,
    forecast: source.forecast,
    simulator: source.simulator,
    earnings: source.earnings,
    recap: source.recap,
    requests: source.requests,
  };
}

export function bankValues(bank: BankRewardSettings): BankValues {
  return {
    features: featuresOf(bank),
    limit: bank.default_monthly_bonus_limit_agorot,
    window: String(bank.forecast_window_months),
    extra: bank.forecast_extra_agorot,
    startDay: String(bank.reminder_start_day),
  };
}

export function kidValues(kid: KidRewardSettings): KidValues {
  return { features: featuresOf(kid), limit: kid.monthly_bonus_limit_agorot };
}

/** The window in whole months, or null when the text is not a whole number from 1 to 12. */
export function forecastWindow(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const months = Number(trimmed);
  return months >= FORECAST_WINDOW_MIN && months <= FORECAST_WINDOW_MAX ? months : null;
}

/** The reminder start day in whole days from 1 to 28, or null when the text is not such a whole number. */
export function reminderStartDay(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const day = Number(trimmed);
  return day >= REMINDER_START_DAY_MIN && day <= REMINDER_START_DAY_MAX ? day : null;
}

export function isLimit(limit: number | null): limit is number {
  return limit !== null && limit >= 0;
}

export function isExtra(extra: number | null): extra is number {
  return extra !== null && extra > 0;
}

/** The request body for the bank card, or null when a field would be refused. */
export function bankRequest(values: BankValues): BankRewardSettings | null {
  const window = forecastWindow(values.window);
  const startDay = reminderStartDay(values.startDay);
  if (!isLimit(values.limit) || window === null || !isExtra(values.extra) || startDay === null) return null;
  return {
    ...values.features,
    default_monthly_bonus_limit_agorot: values.limit,
    forecast_window_months: window,
    forecast_extra_agorot: values.extra,
    reminder_start_day: startDay,
  };
}

/** The request body for one kid's card, or null when the limit would be refused. */
/** A kid without a settings row starts with every switch on and the bank's default limit, as the server does. */
export function defaultKidSettings(kidId: number, bank: BankRewardSettings): KidRewardSettings {
  return {
    kid_id: kidId,
    streaks: true,
    challenges: true,
    achievements: true,
    forecast: true,
    simulator: true,
    earnings: true,
    recap: true,
    requests: true,
    monthly_bonus_limit_agorot: bank.default_monthly_bonus_limit_agorot,
  };
}

export function kidRequest(values: KidValues): KidRewardSettingsInput | null {
  if (!isLimit(values.limit)) return null;
  return { ...values.features, monthly_bonus_limit_agorot: values.limit };
}
