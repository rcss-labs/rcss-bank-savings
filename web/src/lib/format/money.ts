import { type Lang, LOCALE } from '@/lib/i18n/messages';
import { BIDI_MARKS } from './bidi';

export const MAX_AGOROT = 10_000_000_000;
const WHITESPACE = /\s/g;
const GROUPED_OR_PLAIN_INTEGER = /^(?:\d{1,3}(?:,\d{3})+|\d+)$/;
const WITH_DOT = /^(\d{1,3}(?:,\d{3})+|\d+)\.(\d{1,2})$/;
const WITH_DECIMAL_COMMA = /^(\d+),(\d{1,2})$/;

/** Display only: the one place an amount is divided, handed straight to Intl. */
export function formatMoney(agorot: number, lang: Lang): string {
  return inSentence(currencyFormat(lang, 'auto').format(agorot / 100), lang);
}

/** Like formatMoney but gains carry a plus sign. */
export function formatSignedMoney(agorot: number, lang: Lang): string {
  return inSentence(currencyFormat(lang, 'exceptZero').format(agorot / 100), lang);
}

// Hebrew writes "190.00 ₪", left to right. Intl's right-to-left marks would move the sign to the other side,
// so they go, and the isolate keeps the words around the amount from reordering it. English needs neither.
function inSentence(amount: string, lang: Lang): string {
  return lang === 'he' ? `\u2066${amount.replace(BIDI_MARKS, '')}\u2069` : amount;
}

const currencyFormats = new Map<string, Intl.NumberFormat>();

function currencyFormat(lang: Lang, signDisplay: 'auto' | 'exceptZero'): Intl.NumberFormat {
  const key = `${lang}|${signDisplay}`;
  let format = currencyFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE[lang], {
      style: 'currency',
      currency: 'ILS',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay,
    });
    currencyFormats.set(key, format);
  }
  return format;
}

/** Amount text with two decimals ("412.60", "-0.05") by string work on minor units; no division, so no float drift. */
export function amountText(minorUnits: number): string {
  const digits = String(Math.abs(minorUnits)).padStart(3, '0');
  return `${minorUnits < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function toAgorot(wholePart: string, fractionPart: string): number | null {
  const digits = wholePart.replaceAll(',', '');
  if (digits.length > 12) return null; // far above the limit, and keeps Number() exact
  const agorot = Number(digits + fractionPart.padEnd(2, '0'));
  return agorot > MAX_AGOROT ? null : agorot;
}

/** Typed text to whole agorot using string work only; null when the text is not a clean amount. */
export function parseMoney(raw: string): number | null {
  // The shekel sign may only wrap the amount; spaces inside the number are ignored.
  const trimmed = raw.replace(BIDI_MARKS, '').trim();
  const withoutSign = trimmed.startsWith('₪')
    ? trimmed.slice(1)
    : trimmed.endsWith('₪')
      ? trimmed.slice(0, -1)
      : trimmed;
  const text = withoutSign.replace(WHITESPACE, '');
  if (text === '') return null;

  if (GROUPED_OR_PLAIN_INTEGER.test(text)) return toAgorot(text, '');
  const withDot = WITH_DOT.exec(text);
  if (withDot) return toAgorot(withDot[1] ?? '', withDot[2] ?? '');
  const withComma = WITH_DECIMAL_COMMA.exec(text);
  if (withComma) return toAgorot(withComma[1] ?? '', withComma[2] ?? '');
  return null;
}
