import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/lib/i18n/LanguageProvider';
import type { Lang } from '@/lib/i18n/messages';
import { normalize } from '@/test/normalize';
import { useFormat } from './index';

function formatFor(lang: Lang) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LanguageProvider initial={lang}>{children}</LanguageProvider>
  );
  return renderHook(() => useFormat(), { wrapper }).result.current;
}

describe('useFormat', () => {
  it('signedMoney marks gains with a plus and keeps the minus', () => {
    const en = formatFor('en');
    expect(normalize(en.signedMoney(5000))).toBe('+₪50.00');
    expect(normalize(en.signedMoney(-5000))).toBe('-₪50.00');
    expect(normalize(en.signedMoney(0))).toBe('₪0.00');
  });

  it('signedMoney in Hebrew has the same structure for plus and minus, apart from the sign', () => {
    const he = formatFor('he');
    const positive = he.signedMoney(5000);
    const negative = he.signedMoney(-5000);
    expect(positive).toContain('+');
    expect(positive.replace('+', '')).toBe(negative.replace(/[-\u2212]/, ''));
    // A hand-made prefix would sit before any direction mark; the sign must come from Intl.
    expect(positive.startsWith('+')).toBe(false);
  });

  it('months gives the plural form for the language', () => {
    expect(formatFor('en').months(1)).toBe('1 month');
    expect(formatFor('en').months(3)).toBe('3 months');
    expect(formatFor('he').months(1)).toBe('חודש');
    expect(formatFor('he').months(2)).toBe('חודשיים');
    expect(formatFor('he').months(6)).toBe('6 חודשים');
  });
});
