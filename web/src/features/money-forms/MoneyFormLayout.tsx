import type { FormEvent, ReactNode } from 'react';
import { type ApiError, getPlan, getSummary, listUsers, type Plan, type PlanSummary } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import {
  Button,
  ConfirmBar,
  ErrorState,
  LinkButton,
  LoadingState,
  Money,
  Notice,
  Page,
  UserText,
} from '@/ui';
import NotFound from '../not-found';
import styles from './MoneyFormLayout.module.css';
import { moneyFormMessages } from './messages';
import { PreviewPanel, type PreviewRow } from './PreviewPanel';
import { type MoneyForm, RETRYABLE_CODES } from './useMoneyForm';

export type MoneyFormLayoutProps = {
  title: string;
  plan: Plan;
  summary: PlanSummary;
  kidName?: string | undefined;
  /** The inputs; they are disabled while the request is being sent. */
  children: ReactNode;
  /** The result of useMoneyForm. */
  form: MoneyForm<unknown>;
  /** The figures of the preview, built from `form.preview.result`. */
  rows: PreviewRow[];
  emptyText: string;
  confirmLabel: string;
  onConfirm(): void;
  cancelTo: string;
  /** Replaces the preview heading, for a form whose preview is about one chosen outcome. */
  previewTitle?: string;
  /** A line about this preview (for example "this closes the plan"), shown above the standing note. */
  previewNote?: string | undefined;
  /** Words for particular error codes in place of the catalog's, where the form can say more. */
  errorTexts?: Partial<Record<string, string>>;
};

/** Failures where it is not certain whether the request was recorded. */
const UNCERTAIN_CODES = new Set(['network', 'internal', 'unknown', 'request_in_progress']);

/** The shared frame of every money form: heading, inputs, preview, error, and a confirm bar that is the form's last element. */
export function MoneyFormLayout({
  title,
  plan,
  summary,
  kidName,
  children,
  form,
  rows,
  emptyText,
  confirmLabel,
  onConfirm,
  cancelTo,
  previewTitle,
  previewNote,
  errorTexts,
}: MoneyFormLayoutProps) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  const previewError = form.preview.error;
  const commitError = form.confirmError;
  // A refusal already shown inside the preview is not repeated under it.
  const showCommitError = commitError && commitError.code !== previewError?.code;
  const textOf = (error: ApiError) => errorTexts?.[error.code] ?? errorMessage(tErrors, error);
  const commitText = commitError
    ? UNCERTAIN_CODES.has(commitError.code)
      ? t('check_entries')
      : textOf(commitError)
    : '';

  return (
    <Page title={title} back={{ to: cancelTo, label: t('back_to_plan') }}>
      <p className={styles.context}>
        <UserText>{plan.name}</UserText> ·{' '}
        {kidName ? (
          <>
            <UserText>{kidName}</UserText> ·{' '}
          </>
        ) : null}
        {t('balance')} <Money agorot={summary.balance_agorot} format={format.money} tone="plain" />
      </p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.layout}>
          <fieldset className={styles.inputs} disabled={form.confirming}>
            {children}
          </fieldset>
          <div>
            <PreviewPanel
              rows={rows}
              status={form.preview.status}
              emptyText={emptyText}
              {...(previewTitle ? { title: previewTitle } : {})}
              {...(previewNote ? { extraNote: previewNote } : {})}
              {...(previewError
                ? {
                    error: {
                      message: textOf(previewError),
                      ...(RETRYABLE_CODES.has(previewError.code) ? { retry: form.retryPreview } : {}),
                    },
                  }
                : {})}
            />
          </div>
        </div>
        {showCommitError ? <Notice tone="error">{commitText}</Notice> : null}
        <ConfirmBar>
          <LinkButton to={cancelTo} variant="secondary">
            {tCommon('cancel')}
          </LinkButton>
          <Button type="submit" disabled={!form.canConfirm} pending={form.confirming}>
            {form.confirming ? t('saving') : confirmLabel}
          </Button>
        </ConfirmBar>
      </form>
    </Page>
  );
}

/** Loads the plan, its summary and the kid's name for a money form and hands them to `children`. */
export function PlanLoader({
  planId,
  title,
  children,
}: {
  planId: number;
  title: string;
  children(plan: Plan, summary: PlanSummary, kidName: string | undefined): ReactNode;
}) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const loaded = useLoad(
    async (signal) => {
      const [plan, summary, users] = await Promise.all([
        getPlan(planId, signal),
        getSummary(planId, signal),
        // The name is a courtesy: the form works without it.
        listUsers(signal).catch(() => []),
      ]);
      return { plan, summary, kidName: users.find((user) => user.id === plan.kid_id)?.display_name };
    },
    [planId],
  );

  if (loaded.status === 'ready' && loaded.data) {
    return <>{children(loaded.data.plan, loaded.data.summary, loaded.data.kidName)}</>;
  }
  if (loaded.status === 'error' && loaded.error?.code === 'not_found') return <NotFound />;
  return (
    <Page title={title}>
      {loaded.status === 'error' && loaded.error ? (
        <ErrorState
          title={errorMessage(tErrors, loaded.error)}
          onRetry={loaded.reload}
          retryLabel={tCommon('retry')}
        />
      ) : (
        <LoadingState label={t('loading')} />
      )}
    </Page>
  );
}
