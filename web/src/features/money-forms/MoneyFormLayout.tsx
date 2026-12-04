import type { FormEvent, ReactNode } from 'react';
import { getPlan, getSummary, type Plan, type PlanSummary } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { Button, ConfirmBar, ErrorState, LinkButton, LoadingState, Money, Page, UserText } from '@/ui';
import styles from './MoneyFormLayout.module.css';
import { moneyFormMessages } from './messages';

export type MoneyFormLayoutProps = {
  title: string;
  plan: Plan;
  summary: PlanSummary;
  /** The inputs. */
  children: ReactNode;
  /** The PreviewPanel, shown directly under the inputs (beside them on desktop). */
  preview: ReactNode;
  confirmLabel: string;
  onConfirm(): void;
  canConfirm: boolean;
  confirming: boolean;
  error?: ReactNode;
  cancelTo: string;
};

/** The shared frame of every money form: heading, inputs, preview, and a confirm bar that is the form's last element. */
export function MoneyFormLayout({
  title,
  plan,
  summary,
  children,
  preview,
  confirmLabel,
  onConfirm,
  canConfirm,
  confirming,
  error,
  cancelTo,
}: MoneyFormLayoutProps) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const format = useFormat();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  return (
    <Page title={title} back={{ to: cancelTo, label: t('back_to_plan') }}>
      <p className={styles.context}>
        <UserText>{plan.name}</UserText> · {t('balance')}{' '}
        <Money agorot={summary.balance_agorot} format={format.money} tone="plain" />
      </p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.layout}>
          <div className={styles.inputs}>{children}</div>
          <div>{preview}</div>
        </div>
        {error}
        <ConfirmBar>
          <LinkButton to={cancelTo} variant="secondary">
            {tCommon('cancel')}
          </LinkButton>
          <Button type="submit" disabled={!canConfirm} pending={confirming}>
            {confirming ? t('saving') : confirmLabel}
          </Button>
        </ConfirmBar>
      </form>
    </Page>
  );
}

/** A failure in words; a request still in progress sends the parent to the entries list first. */
export function useMoneyErrorText(): (error: { code: string; status: number }) => string {
  const t = useT(moneyFormMessages);
  const tErrors = useT(errors);
  return (error) =>
    error.code === 'request_in_progress' ? t('request_in_progress') : errorMessage(tErrors, error);
}

/** Loads the plan and its summary for a money form and hands them to `children` once both are here. */
export function PlanLoader({
  planId,
  title,
  children,
}: {
  planId: number;
  title: string;
  children(plan: Plan, summary: PlanSummary): ReactNode;
}) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const loaded = useLoad(
    async (signal) => {
      const [plan, summary] = await Promise.all([getPlan(planId, signal), getSummary(planId, signal)]);
      return { plan, summary };
    },
    [planId],
  );

  if (loaded.status === 'ready' && loaded.data) return <>{children(loaded.data.plan, loaded.data.summary)}</>;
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
