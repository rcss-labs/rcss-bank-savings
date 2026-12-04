import { type Lang, LOCALE } from '@/lib/i18n/messages';

export type DateStyle = 'short' | 'long' | 'month';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

const STYLE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { day: 'numeric', month: 'numeric', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  month: { month: 'numeric', year: 'numeric' },
};

/** A calendar date (YYYY-MM-DD) rendered in UTC so the device time zone can never move it by a day. */
export function formatDate(iso: string, lang: Lang, style: DateStyle = 'short'): string {
  const match = ISO_DATE.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  const instant = Date.UTC(Number(year), Number(month) - 1, Number(day));
  return new Intl.DateTimeFormat(LOCALE[lang], { ...STYLE_OPTIONS[style], timeZone: 'UTC' }).format(instant);
}

/** A moment in time (RFC 3339), shown in Israel time. */
export function formatDateTime(instant: string, lang: Lang): string {
  const time = Date.parse(instant);
  if (Number.isNaN(time)) return instant;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jerusalem',
  }).format(time);
}
