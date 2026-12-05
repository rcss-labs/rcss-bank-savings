import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithLang } from '@/test/render';
import { BonusStatusTag } from './BonusStatusTag';

describe('BonusStatusTag', () => {
  it('says the status in words, in both languages', () => {
    const cases: [Parameters<typeof BonusStatusTag>[0]['status'], 'en' | 'he', string][] = [
      ['paid', 'en', 'Paid into your savings'],
      ['waiting', 'en', 'Waiting for a parent'],
      ['declined', 'en', 'Not paid'],
      ['paid', 'he', 'שולם לחיסכון שלך'],
      ['waiting', 'he', 'ממתין להורה'],
      ['declined', 'he', 'לא שולם'],
    ];
    for (const [status, lang, phrase] of cases) {
      const { unmount } = renderWithLang(<BonusStatusTag status={status} />, lang);
      expect(screen.getByText(phrase)).toBeTruthy();
      unmount();
    }
  });

  it('renders nothing for none', () => {
    const { container } = renderWithLang(<BonusStatusTag status="none" />, 'en');
    expect(container.textContent).toBe('');
  });

  it('a reversed bonus says so instead of its status', () => {
    renderWithLang(<BonusStatusTag status="paid" reversed />, 'en');
    expect(screen.getByText('Bonus reversed')).toBeTruthy();
    expect(screen.queryByText('Paid into your savings')).toBeNull();
  });
});
