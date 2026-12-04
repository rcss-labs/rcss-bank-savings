import { type RenderOptions, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LanguageProvider } from '@/lib/i18n/LanguageProvider';
import type { Lang } from '@/lib/i18n/messages';

export { render } from '@testing-library/react';

/** Renders inside a LanguageProvider fixed to the given language (Hebrew by default). */
export function renderWithLang(ui: ReactElement, lang: Lang = 'he', options?: RenderOptions) {
  return render(ui, {
    wrapper: ({ children }) => <LanguageProvider initial={lang}>{children}</LanguageProvider>,
    ...options,
  });
}
