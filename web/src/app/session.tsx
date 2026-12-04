import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, getMe, login, logout, type Me, onAuthFailure } from '@/lib/api';
import { useLanguage } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { paths } from './paths';

export type SessionState = {
  /** `unavailable`: the first lookup failed for a reason other than "not signed in"; `retry` tries again. */
  status: 'loading' | 'signed-out' | 'signed-in' | 'unavailable';
  error: ApiError | null;
  me: Me | null;
  /** Set when a signed-in session ended on its own, so the sign-in screen can say why. */
  notice: 'expired' | null;
  signIn(username: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  retry(): void;
};

function unexpectedAsApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(0, 'unknown', String(error));
}

export const SessionContext = createContext<SessionState | null>(null);

type Snapshot = Pick<SessionState, 'status' | 'me' | 'notice' | 'error'>;

const LOADING: Snapshot = { status: 'loading', me: null, notice: null, error: null };
const SIGNED_OUT: Snapshot = { status: 'signed-out', me: null, notice: null, error: null };
const EXPIRED: Snapshot = { status: 'signed-out', me: null, notice: 'expired', error: null };

export function SessionProvider({ children }: { children: ReactNode }) {
  const { setLang } = useLanguage();
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<Snapshot>(LOADING);
  const [attempt, setAttempt] = useState(0);

  /** A signed-in user's saved language wins over the device choice. */
  const adopt = useCallback(
    (me: Me) => {
      setLang(me.language);
      setSnapshot({ status: 'signed-in', me, notice: null, error: null });
    },
    [setLang],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the lookup when Retry is pressed
  useEffect(() => {
    const controller = new AbortController();
    getMe(controller.signal).then(
      (me) => {
        if (!controller.signal.aborted) adopt(me);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        // Only "not signed in" means signed out; an unreachable or failing server must not look like a sign-out.
        if (error instanceof ApiError && error.code === 'unauthenticated') setSnapshot(SIGNED_OUT);
        else setSnapshot({ ...SIGNED_OUT, status: 'unavailable', error: unexpectedAsApiError(error) });
      },
    );
    return () => controller.abort();
  }, [adopt, attempt]);

  const retry = useCallback(() => {
    setSnapshot(LOADING);
    setAttempt((count) => count + 1);
  }, []);

  const refresh = useCallback(async () => {
    try {
      adopt(await getMe());
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthenticated') {
        setSnapshot((current) => (current.status === 'signed-in' ? EXPIRED : current));
        return;
      }
      throw error;
    }
  }, [adopt]);

  useEffect(
    () =>
      onAuthFailure((reason) => {
        if (reason === 'unauthenticated') {
          setSnapshot((current) => (current.status === 'signed-in' ? EXPIRED : current));
        } else {
          refresh().catch(() => undefined);
        }
      }),
    [refresh],
  );

  const signIn = useCallback(
    async (username: string, password: string) => {
      adopt(await login({ username, password }));
    },
    [adopt],
  );

  const signOut = useCallback(async () => {
    try {
      await logout();
    } catch (error) {
      // A session that is already gone is what the user wanted.
      if (!(error instanceof ApiError && error.code === 'unauthenticated')) throw error;
    }
    // One batch, so the route guard never sees "signed out on /account" and adds a `next` to the sign-in path.
    setSnapshot(SIGNED_OUT);
    navigate(paths.signIn(), { replace: true });
  }, [navigate]);

  const value = useMemo<SessionState>(
    () => ({ ...snapshot, signIn, signOut, refresh, retry }),
    [snapshot, signIn, signOut, refresh, retry],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionState {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession must be used inside <SessionProvider>');
  return session;
}

/** The signed-in user; throws outside a signed-in tree. */
export function useMe(): Me {
  const { me } = useSession();
  if (!me) throw new Error('useMe needs a signed-in user');
  return me;
}
