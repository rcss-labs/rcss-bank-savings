import type { Terms } from '@/lib/api';

/**
 * The fields of `edited` that differ from the plan type's terms. The server merges these over the type's
 * terms field by field, so an unchanged form sends nothing and a cleared cap stays an explicit `null`.
 */
export function termOverrides(chosen: Terms, edited: Terms): Partial<Terms> {
  const changed = (Object.keys(edited) as (keyof Terms)[]).filter((field) => edited[field] !== chosen[field]);
  return Object.fromEntries(changed.map((field) => [field, edited[field]])) as Partial<Terms>;
}
