import { type Lang, LOCALE } from '@/lib/i18n/messages';

export type DateStyle = 'short' | 'long' | 'month';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const STYLE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { day: 'numeric', month: 'numeric', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  month: { month: '2-digit', year: 'numeric' },
};

const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(lang: Lang, style: DateStyle): Intl.DateTimeFormat {
  const key = `${lang}|${style}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(LOCALE[lang], { ...STYLE_OPTIONS[style], timeZone: 'UTC' });
    dateFormats.set(key, format);
  }
  return format;
}

/** A calendar date (YYYY-MM-DD) rendered in UTC so the device time zone can never move it by a day. */
export function formatDate(iso: string, lang: Lang, style: DateStyle = 'short'): string {
  const match = ISO_DATE.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  const instant = Date.UTC(Number(year), Number(month) - 1, Number(day));
  // Round-trip so an impossible date (2026-13-45, 2026-02-30) is not silently rolled over.
  const check = new Date(instant);
  if (
    check.getUTCFullYear() !== Number(year) ||
    check.getUTCMonth() !== Number(month) - 1 ||
    check.getUTCDate() !== Number(day)
  ) {
    return iso;
  }
  const format = dateFormat(lang, style);
  if (style !== 'month') return format.format(instant);
  // he-IL ignores the 2-digit option for month and year ("3.2028"), so the month part is padded here.
  return format
    .formatToParts(instant)
    .map((part) => (part.type === 'month' ? part.value.padStart(2, '0') : part.value))
    .join('');
}

/** The month of a YYYY-MM or YYYY-MM-DD string spelled out ("November 2026", or "November" without the year), in UTC. */
export function formatMonthName(month: string, lang: Lang, withYear: boolean): string {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE[lang], {
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(Date.UTC(year, monthNumber - 1, 1));
}

/** A moment in time (RFC 3339), shown in Israel time. */
export function formatDateTime(instant: string, lang: Lang): string {
  const time = Date.parse(instant);
  if (Number.isNaN(time)) return instant;
  return dateTimeFormat(lang).format(time);
}

const dateTimeFormats = new Map<Lang, Intl.DateTimeFormat>();

function dateTimeFormat(lang: Lang): Intl.DateTimeFormat {
  let format = dateTimeFormats.get(lang);
  if (!format) {
    format = new Intl.DateTimeFormat(LOCALE[lang], {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Jerusalem',
    });
    dateTimeFormats.set(lang, format);
  }
  return format;
}
