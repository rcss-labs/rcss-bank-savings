import { common, type Lang, useT } from '@/lib/i18n';
import styles from './LanguageSwitch.module.css';

const LANGUAGES: Lang[] = ['he', 'en'];

/** Two buttons, each named in its own language; the current one is pressed. */
export function LanguageSwitch({ value, onChange }: { value: Lang; onChange(next: Lang): void }) {
  const t = useT(common);
  return (
    <fieldset className={styles.group}>
      <legend className="sr-only">{t('language')}</legend>
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          lang={lang}
          aria-pressed={value === lang}
          className={styles.option}
          onClick={() => onChange(lang)}
        >
          {t(lang === 'he' ? 'language_he' : 'language_en')}
        </button>
      ))}
    </fieldset>
  );
}
