export type Lang = 'he' | 'en';
export type Dir = 'rtl' | 'ltr';

export const LOCALE: Record<Lang, string> = { he: 'he-IL', en: 'en-IL' };
export const DIR: Record<Lang, Dir> = { he: 'rtl', en: 'ltr' };

/** A plain string, or plural forms selected by `params.count` (Hebrew also has a dual form). */
export type Message = string | { one: string; two?: string; other: string };

export type Params = Record<string, string | number>;

export type Catalog<K extends string> = { he: Record<K, Message>; en: Record<K, Message> };

export type Translator<K extends string> = (key: K, params?: Params) => string;

/** Both languages must define the same keys, so a missing translation is a compile error. */
export function defineMessages<K extends string>(catalog: Catalog<K>): Catalog<K> {
  return catalog;
}

function pickForm(message: Message, lang: Lang, params: Params | undefined): string {
  if (typeof message === 'string') return message;
  const count = params?.count;
  if (typeof count !== 'number') return message.other;
  const category = new Intl.PluralRules(LOCALE[lang]).select(count);
  if (category === 'one') return message.one;
  if (category === 'two' && message.two !== undefined) return message.two;
  return message.other;
}

export function translate<K extends string>(
  catalog: Catalog<K>,
  lang: Lang,
  key: K,
  params?: Params,
): string {
  const template = pickForm(catalog[lang][key], lang, params);
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params?.[name];
    if (value !== undefined) return String(value);
    // A missing parameter is a programming error: fail loudly while developing, stay readable in production.
    if (import.meta.env.PROD) return placeholder;
    throw new Error(`Missing parameter "${name}" for message "${key}"`);
  });
}
