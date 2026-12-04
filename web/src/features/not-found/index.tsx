import { paths, startPath } from '@/app/paths';
import { useSession } from '@/app/session';
import { useT } from '@/lib/i18n';
import { LinkButton, Page } from '@/ui';
import { notFoundMessages } from './messages';

/** The page for an unknown path, and what a screen shows when the API answers `not_found`. */
export default function NotFound() {
  const t = useT(notFoundMessages);
  const { me } = useSession();
  const target = me ? startPath(me.role) : paths.signIn();
  const label = !me ? t('back_signed_out') : me.role === 'parent' ? t('back_parent') : t('back_kid');
  return (
    <Page title={t('title')}>
      <p>{t('body')}</p>
      <p>
        <LinkButton to={target} variant="secondary">
          {label}
        </LinkButton>
      </p>
    </Page>
  );
}
