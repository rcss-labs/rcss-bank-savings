import { useT } from '@/lib/i18n';
import { EmptyState, Page } from '@/ui';
import { type AppKey, app } from './messages';

/** What a screen shows until its own task replaces it. */
export function UnderConstruction({
  title,
}: {
  title: Extract<AppKey, `title_${string}` | `nav_${string}`>;
}) {
  const t = useT(app);
  return (
    <Page title={t(title)}>
      <EmptyState title={t('under_construction')}>{t('under_construction_hint')}</EmptyState>
    </Page>
  );
}
