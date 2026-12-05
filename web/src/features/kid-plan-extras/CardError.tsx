import type { ApiError } from '@/lib/api';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { Notice } from '@/ui';
import { planExtrasMessages } from './messages';

/**
 * A card whose feature is off is not shown at all (409 feature_disabled); any other failure is stated in
 * place of the card so the other cards stay.
 */
export function CardError({ error }: { error: ApiError }) {
  const t = useT(planExtrasMessages);
  const tErrors = useT(errors);
  if (error.code === 'feature_disabled') return null;
  return (
    <Notice tone="error" title={t('load_failed')}>
      {errorMessage(tErrors, error)}
    </Notice>
  );
}
