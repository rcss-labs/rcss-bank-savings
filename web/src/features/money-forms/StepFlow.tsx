import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { ApiError } from '@/lib/api';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { Button, ConfirmBar, LinkButton, Notice, Page, Spinner } from '@/ui';
import { moneyFormMessages } from './messages';
import { Receipt, type ReceiptProps } from './Receipt';
import type { PreviewRow } from './ReviewSlip';
import { ReviewSlip } from './ReviewSlip';
import styles from './StepFlow.module.css';
import { type MoneyForm, RETRYABLE_CODES } from './useMoneyForm';

export type FlowStep = 'details' | 'review' | 'done';
/** Something the details step still needs; `id` is the field to go to. */
export type FieldProblem = { id: string; message: string };

export type StepFlowProps<R> = {
  title: string;
  back: { to: string; label: string };
  /** In the band, beside and under the title: the plan's stamp and what the action is about. */
  stamp?: ReactNode;
  subtitle?: string;
  /** From useMoneyForm: it owns the dry run, the idempotency key and the one-send guard. */
  form: MoneyForm<R>;
  /** The fields. Left out where there is nothing to type: the flow then starts at Review. */
  details?: ReactNode;
  /** What keeps Continue from going on. Must not be empty while the form's input is null. */
  problems?: FieldProblem[];
  /** Continue was pressed with problems left: time to mark the required fields that are still empty. */
  onProblems?(): void;
  review: {
    title: string;
    rows: PreviewRow[];
    /** A line about this particular outcome, for example "this closes the plan". */
    note?: string | undefined;
    confirmLabel: string;
  };
  /** Builds the receipt from what the server answered to the real request. */
  receipt(result: R): Omit<ReceiptProps, 'headingRef'>;
  /** Beside every step. `result` is set on Done only. */
  aside?(step: FlowStep, result: R | undefined): ReactNode;
  cancelTo: string;
  /** The way out on Done. */
  done: { to: string; label: string };
  /** "Record another". The caller must remount the flow, so that the next one gets a new key. */
  again?: { label: string; onClick(): void } | undefined;
  /** Words for particular error codes in place of the catalog's. */
  errorTexts?: Partial<Record<string, string>>;
  /** Replaces "check the entries list" for a confirm whose answer was lost. */
  uncertainText?: string;
  /** Actions that go with an error, on Details and on Review. */
  errorActions?: ReactNode;
  /** Focus the first step's heading on mount, for a flow opened from "Record another". */
  focusOnMount?: boolean;
};

/** Details, review, done, as state on one route: Back in the browser leaves, a reload starts over. */
export function StepFlow<R>({
  title,
  back,
  stamp,
  subtitle,
  form,
  details,
  problems = [],
  onProblems,
  review,
  receipt,
  aside,
  cancelTo,
  done,
  again,
  errorTexts,
  uncertainText,
  errorActions,
  focusOnMount = false,
}: StepFlowProps<R>) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const first: FlowStep = details === undefined ? 'review' : 'details';
  const [step, setStep] = useState<FlowStep>(first);
  const [result, setResult] = useState<R | undefined>(undefined);
  /** Continue was pressed and the dry run for this input has not answered yet. */
  const [waiting, setWaiting] = useState(false);
  /** Counts the presses of Continue that were turned down, so that each moves focus to the reason. */
  const [refusals, setRefusals] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const alerts = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const atBar = useRef<HTMLDivElement>(null);
  const summaryId = useId();
  const shownStep = useRef<FlowStep | null>(focusOnMount ? null : first);

  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    heading.current?.focus();
  }, [step]);

  useEffect(() => {
    if (refusals > 0) (summary.current ?? alerts.current)?.focus();
  }, [refusals]);

  const { status, isCurrent } = form.preview;
  useEffect(() => {
    if (!waiting || !isCurrent || (status !== 'ready' && status !== 'error')) return;
    setWaiting(false);
    if (status === 'ready') setStep('review');
    else setRefusals((count) => count + 1);
  }, [waiting, status, isCurrent]);

  const textOf = (error: ApiError) => errorTexts?.[error.code] ?? errorMessage(tErrors, error);
  const previewError = form.preview.error;
  const commitError = form.confirmError;
  const tried = refusals > 0;

  // On Review the button is at the bottom of the screen: what went wrong must be seen there too.
  const hasActions = Boolean(errorActions);
  useEffect(() => {
    if (commitError || previewError || hasActions) atBar.current?.scrollIntoView?.({ block: 'nearest' });
  }, [commitError, previewError, hasActions]);

  const errorNotices = (
    <>
      {previewError ? (
        <Notice
          tone="error"
          title={t(RETRYABLE_CODES.has(previewError.code) ? 'preview_unavailable' : 'preview_refused')}
        >
          {textOf(previewError)}
          {RETRYABLE_CODES.has(previewError.code) ? (
            <div className={styles.retry}>
              <Button variant="secondary" onClick={form.retryPreview}>
                {tCommon('retry')}
              </Button>
            </div>
          ) : null}
        </Notice>
      ) : null}
      {/* A refusal the dry run repeats is not said twice. */}
      {commitError && commitError.code !== previewError?.code ? (
        <Notice tone="error">
          {RETRYABLE_CODES.has(commitError.code)
            ? (uncertainText ?? t('check_entries'))
            : textOf(commitError)}
        </Notice>
      ) : null}
      {errorActions}
    </>
  );

  const goOn = (event: FormEvent) => {
    event.preventDefault();
    if (problems.length === 0) {
      setWaiting(true);
      return;
    }
    onProblems?.();
    setRefusals((count) => count + 1);
  };

  const goTo = (id: string) => {
    const target = document.getElementById(id);
    (target?.querySelector('input') ?? target)?.focus();
  };

  const confirm = async (event: MouseEvent) => {
    // The second click of a double click on Continue lands here; it is not a confirmation.
    if (event.detail > 1) return;
    const recorded = await form.confirm();
    if (recorded === undefined) return;
    setResult(recorded);
    setStep('done');
  };

  const current = ['details', 'review', 'done'].indexOf(step);
  const steps = (
    <ol className={styles.steps} aria-label={t('steps_label')}>
      {(['step_details', 'step_review', 'step_done'] as const).map((key, index) =>
        details === undefined && index === 0 ? null : (
          <li key={key} {...(index === current ? { 'aria-current': 'step' as const } : {})}>
            {/* Steps behind are ticked; on Done that is all of them. */}
            <span className={styles.mark} aria-hidden="true">
              {index < current || step === 'done' ? (
                // A bare tick: the catalog's check icon brings a circle of its own.
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : (
                index + (details === undefined ? 0 : 1)
              )}
            </span>
            {t(key)}
          </li>
        ),
      )}
    </ol>
  );

  return (
    <Page
      title={title}
      {...(step === 'done' ? {} : { back })}
      tone="brand"
      lead={stamp}
      subtitle={subtitle}
      band={steps}
    >
      <div className={styles.layout}>
        <div key={step} className={styles.step}>
          {step === 'details' ? (
            // Typing after Continue withdraws it: the parent is not done yet.
            <form className={styles.form} onSubmit={goOn} onChange={() => setWaiting(false)} noValidate>
              <h2 ref={heading} tabIndex={-1} className="sr-only">
                {t('step_details')}
              </h2>
              <div ref={alerts} tabIndex={-1} className={styles.alerts}>
                {tried && problems.length > 0 ? (
                  // biome-ignore lint/a11y/useSemanticElements: a titled group of links, not form controls
                  <div
                    role="group"
                    tabIndex={-1}
                    aria-labelledby={summaryId}
                    className={styles.summary}
                    ref={summary}
                  >
                    <h3 id={summaryId}>
                      {problems.length === 1 ? t('one_problem') : t('problems', { count: problems.length })}
                    </h3>
                    <ul>
                      {problems.map((problem) => (
                        <li key={problem.id}>
                          <button type="button" className={styles.goTo} onClick={() => goTo(problem.id)}>
                            {problem.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {errorNotices}
              </div>
              <fieldset className={styles.fields} disabled={form.confirming}>
                {details}
              </fieldset>
              <ConfirmBar className={styles.actions}>
                <LinkButton to={cancelTo} variant="secondary">
                  {tCommon('cancel')}
                </LinkButton>
                <Button type="submit" pending={waiting}>
                  {waiting ? t('checking') : t('continue')}
                </Button>
              </ConfirmBar>
            </form>
          ) : step === 'review' ? (
            <div className={styles.form}>
              <ReviewSlip title={review.title} rows={review.rows} headingRef={heading}>
                {status === 'loading' ? <Spinner label={t('preview_refreshing')} /> : null}
                {review.note && !previewError ? <p className={styles.note}>{review.note}</p> : null}
              </ReviewSlip>
              <div ref={atBar} className={`${styles.alerts} ${styles.atBar}`}>
                {errorNotices}
              </div>
              <ConfirmBar className={styles.actions}>
                {details === undefined ? (
                  <LinkButton to={cancelTo} variant="secondary">
                    {tCommon('cancel')}
                  </LinkButton>
                ) : (
                  <Button variant="secondary" disabled={form.confirming} onClick={() => setStep('details')}>
                    {t('back_to_details')}
                  </Button>
                )}
                <Button
                  disabled={!form.canConfirm}
                  pending={form.confirming}
                  onClick={(event) => void confirm(event)}
                >
                  {form.confirming ? t('saving') : review.confirmLabel}
                </Button>
              </ConfirmBar>
            </div>
          ) : result === undefined ? null : (
            <div className={styles.form}>
              <Receipt {...receipt(result)} headingRef={heading} />
              <ConfirmBar className={`${styles.actions} ${styles.doneBar}`}>
                {again ? (
                  <Button variant="secondary" onClick={again.onClick}>
                    {again.label}
                  </Button>
                ) : null}
                <LinkButton to={done.to}>{done.label}</LinkButton>
              </ConfirmBar>
            </div>
          )}
        </div>
        {aside?.(step, result)}
      </div>
    </Page>
  );
}
