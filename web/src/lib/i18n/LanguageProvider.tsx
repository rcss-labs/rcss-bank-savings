import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { type Catalog, DIR, type Dir, type Lang, type Params, type Translator, translate } from './messages';

const STORAGE_KEY = 'bank.lang';

type LanguageState = { lang: Lang; dir: Dir; setLang(lang: Lang): void };

const LanguageContext = createContext<LanguageState | null>(null);

function readStoredLanguage(): Lang | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'he' || stored === 'en' ? stored : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ initial, children }: { initial?: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => initial ?? readStoredLanguage() ?? 'he');

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts for this visit only.
    }
  }, []);

  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = DIR[lang];
  }, [lang]);

  const value = useMemo(() => ({ lang, dir: DIR[lang], setLang }), [lang, setLang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageState {
  const state = useContext(LanguageContext);
  if (!state) throw new Error('useLanguage must be used inside <LanguageProvider>');
  return state;
}

export function useT<K extends string>(catalog: Catalog<K>): Translator<K> {
  const { lang } = useLanguage();
  return useCallback((key: K, params?: Params) => translate(catalog, lang, key, params), [catalog, lang]);
}
