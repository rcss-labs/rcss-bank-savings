/** Strips bidi marks and turns non-breaking spaces into spaces so Intl output can be asserted on. */
export function normalize(text: string): string {
  return text.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/[\u00A0\u202F]/g, ' ');
}
