import { Suspense, useEffect } from 'react';
import NotFound from '@/features/not-found';
import { common, errorMessage, errors, type Lang, LanguageProvider, useT } from '@/lib/i18n';
import { RouterProvider, useLocation, useNavigate } from '@/lib/router';
import { ErrorState, LinkContext, LoadingState, Page } from '@/ui';
import { AppLink } from './AppLink';
import { FlashProvider } from './flash';
import { findRoute, redirectFor } from './guard';
import { app } from './messages';
import { RouteParamsContext } from './params';
import { ScreenBoundary } from './ScreenBoundary';
import { BareShell, Shell } from './Shell';
import { SessionProvider, useSession } from './session';

/** Decides what the visitor may see at the current path, then lays the page out. */
function Gate() {
  const { status, me, error, retry } = useSession();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const t = useT(app);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const found = findRoute(pathname);
  const redirect = redirectFor({ status, me, pathname, search, route: found?.route ?? null });

  useEffect(() => {
    if (redirect) navigate(redirect, { replace: true });
  }, [redirect, navigate]);

  if (status === 'unavailable' && error) {
    return (
      <BareShell>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, error)}
          onRetry={retry}
          retryLabel={tCommon('retry')}
        />
      </BareShell>
    );
  }

  if (status === 'loading' || redirect) {
    return (
      <BareShell>
        <LoadingState label={t('loading')} />
      </BareShell>
    );
  }

  const Screen = found?.route.component ?? NotFound;
  const fallback = (
    <Page title={t('load_failed')}>
      <ErrorState
        title={t('load_failed')}
        detail={tErrors('unknown')}
        onRetry={() => window.location.reload()}
        retryLabel={tCommon('retry')}
      />
    </Page>
  );
  // A new path is a new screen: the boundary's key resets a failed screen, and nothing typed or loaded for the last plan carries over.
  const screen = (
    <ScreenBoundary key={pathname} fallback={fallback}>
      <RouteParamsContext value={found?.params ?? {}}>
        <Suspense
          fallback={
            <Page title={t('app_name')}>
              <LoadingState label={t('loading')} />
            </Page>
          }
        >
          <Screen />
        </Suspense>
      </RouteParamsContext>
    </ScreenBoundary>
  );

  if (status === 'signed-in' && me && !me.password_change_required) {
    return <Shell formPage={found?.route.formPage === true}>{screen}</Shell>;
  }
  return <BareShell>{screen}</BareShell>;
}

/** `initialPath` and `initialLang` are for tests: an in-memory history and a fixed device language. */
export function App({ initialPath, initialLang }: { initialPath?: string; initialLang?: Lang }) {
  return (
    <RouterProvider {...(initialPath !== undefined ? { initialPath } : {})}>
      <LanguageProvider {...(initialLang ? { initial: initialLang } : {})}>
        <LinkContext value={AppLink}>
          <SessionProvider>
            <FlashProvider>
              <Gate />
            </FlashProvider>
          </SessionProvider>
        </LinkContext>
      </LanguageProvider>
    </RouterProvider>
  );
}
