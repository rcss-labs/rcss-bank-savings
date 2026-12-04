import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { LanguageProvider, useLanguage, useT } from './LanguageProvider';
import { defineMessages } from './messages';

const catalog = defineMessages({
  he: { greeting: 'שלום' },
  en: { greeting: 'Hello' },
});

function Probe() {
  const { lang, dir, setLang } = useLanguage();
  const t = useT(catalog);
  return (
    <div>
      <p data-testid="state">{`${lang}|${dir}`}</p>
      <p data-testid="text">{t('greeting')}</p>
      <button type="button" onClick={() => setLang('en')}>
        to-en
      </button>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('lang');
  document.documentElement.removeAttribute('dir');
});

describe('LanguageProvider', () => {
  it('defaults to Hebrew and right-to-left', () => {
    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('he|rtl');
    expect(document.documentElement.lang).toBe('he');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('switching to English sets lang, dir and storage', () => {
    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );
    act(() => screen.getByRole('button', { name: 'to-en' }).click());
    expect(screen.getByTestId('state')).toHaveTextContent('en|ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem('bank.lang')).toBe('en');
  });

  it('a stored choice wins over the default', () => {
    localStorage.setItem('bank.lang', 'en');
    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('en|ltr');
  });

  it('the initial prop wins over the stored choice', () => {
    localStorage.setItem('bank.lang', 'en');
    render(
      <LanguageProvider initial="he">
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('he|rtl');
  });

  it('useT returns the string for the current language and re-renders on change', () => {
    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByTestId('text')).toHaveTextContent('שלום');
    act(() => screen.getByRole('button', { name: 'to-en' }).click());
    expect(screen.getByTestId('text')).toHaveTextContent('Hello');
  });
});
