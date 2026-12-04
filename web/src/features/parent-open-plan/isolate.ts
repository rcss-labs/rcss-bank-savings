/** Wraps user-typed text in first-strong isolates so it cannot reorder the sentence around it. Swap for lib/i18n/isolate at integration. */
export const isolate = (text: string): string => `⁨${text}⁩`;
