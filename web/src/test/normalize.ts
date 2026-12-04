/** Strips bidi marks and turns non-breaking spaces into spaces so Intl output can be asserted on. */
export function normalize(text: string): string {
  return text.replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/ /g, ' ');
}
