import { useMemo } from 'react';
import { common } from '@/lib/i18n/common';
import { useLanguage } from '@/lib/i18n/LanguageProvider';
import { translate } from '@/lib/i18n/messages';
import { type DateStyle, formatDate, formatDateTime } from './date';
import { formatMoney, formatSignedMoney } from './money';
import { formatPercentBP } from './percent';

export { type DateStyle, formatDate, formatDateTime, formatMonthName } from './date';
export { amountText, formatMoney, formatSignedMoney, MAX_AGOROT, parseMoney } from './money';
export { formatPercentBP, goalPercent, parsePercentToBP } from './percent';

export type Formatter = {
  money(agorot: number): string;
  signedMoney(agorot: number): string;
  percent(bp: number): string;
  date(iso: string, style?: DateStyle): string;
  dateTime(instant: string): string;
  months(count: number): string;
};

/** Formatters bound to the current language. */
export function useFormat(): Formatter {
  const { lang } = useLanguage();
  return useMemo(
    () => ({
      money: (agorot) => formatMoney(agorot, lang),
      signedMoney: (agorot) => formatSignedMoney(agorot, lang),
      percent: (bp) => formatPercentBP(bp, lang),
      date: (iso, style) => formatDate(iso, lang, style),
      dateTime: (instant) => formatDateTime(instant, lang),
      months: (count) => translate(common, lang, 'months', { count }),
    }),
    [lang],
  );
}
