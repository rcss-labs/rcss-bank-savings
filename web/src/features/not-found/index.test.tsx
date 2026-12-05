import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderScreen, TEST_KID, TEST_PARENT } from '@/test/render';
import NotFound from './index';

describe('not-found', () => {
  it('says so and links a kid to the kid home', () => {
    renderScreen(<NotFound />, { me: TEST_KID, lang: 'en' });
    expect(screen.getByRole('heading', { name: "We can't find that" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });

  it('links a parent to the overview, in Hebrew too', () => {
    renderScreen(<NotFound />, { me: TEST_PARENT, lang: 'he' });
    expect(screen.getByRole('heading', { name: 'לא מצאנו את זה' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'חזרה לסקירה' })).toHaveAttribute('href', '/parent');
  });
});
