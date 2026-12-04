import { type Lang, LOCALE } from '@/lib/i18n/messages';

const MAX_AGOROT = 10_000_000_000;
// Left-to-right and right-to-left marks, embeddings, overrides and isolates.
const BIDI_MARKS = /[‎‏‪-‮⁦-⁩]/g;
const WHITESPACE = /\s/g;
const GROUPED_OR_PLAIN_INTEGER = /^(?:\d{1,3}(?:,\d{3})+|\d+)$/;
const WITH_DOT = /^(\d{1,3}(?:,\d{3})+|\d+)\.(\d{1,2})$/;
const WITH_DECIMAL_COMMA = /^(\d+),(\d{1,2})$/;

/** Display only: the one place an amount is divided, handed straight to Intl. */
export function formatMoney(agorot: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALE[lang], {
    style: 'currency',
    currency: 'ILS',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(agorot / 100);
}

function toAgorot(wholePart: string, fractionPart: string): number | null {
  const digits = wholePart.replaceAll(',', '');
  if (digits.length > 12) return null; // far above the limit, and keeps Number() exact
  const agorot = Number(digits + fractionPart.padEnd(2, '0'));
  return agorot > MAX_AGOROT ? null : agorot;
}

/** Typed text to whole agorot using string work only; null when the text is not a clean amount. */
export function parseMoney(raw: string): number | null {
  const text = raw.replace(BIDI_MARKS, '').replace(WHITESPACE, '').replace('₪', '');
  if (text === '') return null;

  if (GROUPED_OR_PLAIN_INTEGER.test(text)) return toAgorot(text, '');
  const withDot = WITH_DOT.exec(text);
  if (withDot) return toAgorot(withDot[1] ?? '', withDot[2] ?? '');
  const withComma = WITH_DECIMAL_COMMA.exec(text);
  if (withComma) return toAgorot(withComma[1] ?? '', withComma[2] ?? '');
  return null;
}
