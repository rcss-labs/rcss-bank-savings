import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import {
  ApiError,
  listPlans,
  type Plan,
  type PlanSummary,
  type RollOverInput,
  rollOver,
  type TakeOutResult,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { unexpected } from '@/lib/async/unexpected';
import { amountText, useFormat } from '@/lib/format';
import { errorMessage, errors, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { isolate } from '@/lib/i18n/isolate';
import {
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Money,
  Notice,
  Page,
  RadioGroup,
  Select,
  UserText,
} from '@/ui';
import {
  AmountField,
  type AmountState,
  ChoiceError,
  listProblems,
  NoteField,
  useAmountError,
} from './fields';
import { MoneyFlow, useEntryLine } from './MoneyFlow';
import { moneyFormMessages } from './messages';
import { PlanLoader } from './PlanLoader';
import type { PreviewRow } from './ReviewSlip';
import styles from './RolloverForm.module.css';
import { DEFAULT_DEBOUNCE_MS, useMoneyForm } from './useMoneyForm';

type TaxChoice = 'charge' | 'waive' | '';
type OutcomeState = { result?: TakeOutResult; error?: ApiError; loading: boolean };

export function RolloverForm() {
  const planId = Number(useParams().planId);
  const t = useT(moneyFormMessages);
  return (
    <PlanLoader planId={planId} title={t('rollover_title')}>
      {(plan, summary, kidName) => <RolloverTargets plan={plan} summary={summary} kidName={kidName} />}
    </PlanLoader>
  );
}

/** Finds the plans this one can roll into before showing the form. */
function RolloverTargets({
  plan,
  summary,
  kidName,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
}) {
  const t = useT(moneyFormMessages);
  const tErrors = useT(errors);
  const tCommon = useT(common);
  const loaded = useLoad((signal) => listPlans(plan.kid_id, signal), [plan.kid_id]);

  if (loaded.status !== 'ready' || !loaded.data) {
    return (
      <Page title={t('rollover_title')}>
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
  const targets = loaded.data.filter(
    (other) =>
      other.id !== plan.id &&
      other.kid_id === plan.kid_id &&
      other.status === 'active' &&
      other.accepts_rollover,
  );
  if (targets.length === 0) {
    return (
      <Page title={t('rollover_title')} back={{ to: paths.parentPlan(plan.id), label: t('back_to_plan') }}>
        <Notice tone="info" title={t('rollover_no_target_title')}>
          <div className={styles.notice}>
            <span>{t('rollover_no_target')}</span>
            <LinkButton to={paths.parentOpenPlan(plan.kid_id)} variant="secondary">
              {t('rollover_open_plan')}
            </LinkButton>
          </div>
        </Notice>
      </Page>
    );
  }
  return <RolloverFormBody plan={plan} summary={summary} kidName={kidName} targets={targets} />;
}

/** A plain dry run for an input: no confirm, no idempotency key. */
function useDryRun(
  input: RollOverInput | null,
  run: (input: RollOverInput) => Promise<TakeOutResult>,
): OutcomeState {
  const [state, setState] = useState<OutcomeState & { forKey: string | null }>({
    loading: false,
    forKey: null,
  });
  const key = input === null ? null : JSON.stringify(input);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the input
  useEffect(() => {
    if (input === null) return;
    setState({ loading: true, forKey: key });
    let cancelled = false;
    const timer = setTimeout(() => {
      run(input).then(
        (result) => {
          if (!cancelled) setState({ loading: false, result, forKey: key });
        },
        (caught: unknown) => {
          if (!cancelled)
            setState({
              loading: false,
              error: caught instanceof ApiError ? caught : unexpected(caught),
              forKey: key,
            });
        },
      );
    }, DEFAULT_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
  // An answer for an earlier input is never shown for this one, not even for a render.
  if (key === null) return { loading: false };
  if (state.forKey !== key) return { loading: true };
  return state;
}

function RolloverFormBody({
  plan,
  summary,
  kidName,
  targets,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  targets: Plan[];
}) {
  const t = useT(moneyFormMessages);
  const tErrors = useT(errors);
  const format = useFormat();

  // The refusals of the target's rules say which plan they are about.
  const hasTax = plan.tax_rate_bp > 0;
  const [targetId, setTargetId] = useState('');
  const targetPlanName = targets.find((target) => String(target.id) === targetId)?.name ?? '';
  const targetName = isolate(targetPlanName);
  const errorTexts = {
    plan_not_active: t('rollover_not_active'),
    cap_exceeded: t('rollover_cap_exceeded', { name: targetName }),
    source_not_accepted: t('rollover_source_not_accepted', { name: targetName }),
  };
  const textOf = (error: ApiError) =>
    errorTexts[error.code as keyof typeof errorTexts] ?? errorMessage(tErrors, error);
  const [amount, setAmount] = useState<AmountState>({
    value: summary.balance_agorot,
    raw: amountText(summary.balance_agorot),
  });
  const [taxChoice, setTaxChoice] = useState<TaxChoice>('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const entryLine = useEntryLine();

  const amountError = useAmountError(amount, {
    agorot: summary.balance_agorot,
    message: t('withdraw_over_balance', { balance: format.money(summary.balance_agorot) }),
  });

  // The input without the tax choice: both outcomes are previewed from it.
  const base = useMemo(
    () =>
      targetId !== '' && amount.value !== null && amount.value > 0 && amount.value <= summary.balance_agorot
        ? { target_plan_id: Number(targetId), amount_agorot: amount.value, note }
        : null,
    [targetId, amount.value, note, summary.balance_agorot],
  );
  // A tax-free plan has nothing to choose: the request always says "charge".
  const chosen: TaxChoice = hasTax ? taxChoice : 'charge';
  const taxProblem = chosen === '' ? t('choose_tax') : undefined;
  const chosenInput = useMemo<RollOverInput | null>(
    () => (base && chosen ? { ...base, charge_tax: chosen === 'charge' } : null),
    [base, chosen],
  );

  const form = useMoneyForm<RollOverInput, TakeOutResult>({
    input: chosenInput,
    preview: (body) => rollOver(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => rollOver(plan.id, body, { idempotencyKey }),
  });

  // The other outcome (or both, before a choice) comes from plain dry runs; the chosen one is the form's own preview.
  const dryRunFor = (wanted: Exclude<TaxChoice, ''>) =>
    hasTax && base && chosen !== wanted ? { ...base, charge_tax: wanted === 'charge' } : null;
  const otherCharge = useDryRun(dryRunFor('charge'), (body) => rollOver(plan.id, body, { dryRun: true }));
  const otherWaive = useDryRun(dryRunFor('waive'), (body) => rollOver(plan.id, body, { dryRun: true }));
  // The form's own figures count only once they answer the current input.
  const ownReady = form.preview.status === 'ready' && form.preview.isCurrent === true;
  const own: OutcomeState = {
    ...(ownReady && form.preview.result ? { result: form.preview.result } : {}),
    ...(form.preview.status === 'error' && form.preview.error ? { error: form.preview.error } : {}),
    loading: !ownReady && form.preview.status !== 'error',
  };
  const outcome = (which: 'charge' | 'waive'): OutcomeState =>
    chosen === which ? own : which === 'charge' ? otherCharge : otherWaive;
  const charge = outcome('charge');
  const waive = outcome('waive');

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const taxWasWaived = (result: TakeOutResult) => result.entries.some((entry) => entry.tax_waived);

  const describe = (which: 'charge' | 'waive'): string | undefined => {
    const state = which === 'charge' ? charge : waive;
    if (state.error) return t('rollover_outcome_failed', { reason: textOf(state.error) });
    const result = state.result;
    if (!result) return t('rollover_outcome_loading');
    const figures = {
      cash: format.money(result.cash_agorot),
      balance: format.money(result.balance_after_agorot),
    };
    if (which === 'charge')
      return t('rollover_charge_detail', { ...figures, tax: format.money(result.tax_agorot) });
    if (!taxWasWaived(result)) return t('rollover_waive_detail_no_tax', figures);
    // The waived outcome carries no tax; the amount forgiven is what the charged outcome pays.
    return charge.result
      ? t('rollover_waive_detail', { ...figures, tax: format.money(charge.result.tax_agorot) })
      : t('rollover_outcome_loading');
  };

  /** The figures of a dry run or of the recorded result. */
  const figures = (shown: TakeOutResult, recorded = false): PreviewRow[] => {
    const rows: PreviewRow[] = [
      { label: t('rollover_leaves'), value: money(shown.cash_agorot + shown.tax_agorot) },
    ];
    if (hasTax && !taxWasWaived(shown)) {
      rows.push({
        label: t('withdraw_tax'),
        hint: t('withdraw_tax_hint', { profit: format.money(shown.profit_part_agorot) }),
        value: money(shown.tax_agorot),
      });
    } else if (hasTax && (charge.result || (!recorded && !charge.error))) {
      // The forgiven amount comes from the other dry run: a receipt, or a failed run, has no row for it.
      rows.push({
        label: t('rollover_tax_waived'),
        value: charge.result ? money(charge.result.tax_agorot) : t('rollover_outcome_loading'),
      });
    }
    rows.push({ label: t('rollover_target'), value: <UserText>{targetPlanName}</UserText> });
    rows.push({ label: t('review_note'), value: note ? <UserText>{note}</UserText> : t('review_no_note') });
    rows.push({ label: t('rollover_stays'), value: money(shown.balance_after_agorot) });
    rows.push({ label: t('rollover_arrives'), value: money(shown.cash_agorot), emphasis: true });
    return rows;
  };

  const result = form.preview.result;
  const rows = result ? figures(result) : [];

  // Before a choice the panel is empty, so a refusal that applies to both outcomes is said here once.
  const refusal =
    !chosen && charge.error && waive.error && charge.error.code === waive.error.code
      ? charge.error
      : undefined;
  const nothingToRollOver = [form.preview.error, form.confirmError, refusal].some(
    (error) => error?.code === 'nothing_to_roll_over',
  );

  const options = [
    { value: '', label: t('rollover_target_placeholder') },
    ...targets.map((target) => ({ value: String(target.id), label: target.name })),
  ];

  // Once the form is valid each choice shows its own figures; before that only the two names.
  const showFigures = base !== null && !refusal;
  const outcomes: ReactNode = hasTax ? (
    <>
      {refusal ? <Notice tone="error">{textOf(refusal)}</Notice> : null}
      <RadioGroup
        id="flow-tax"
        {...(tried && taxProblem ? { 'aria-describedby': 'flow-tax-error' } : {})}
        legend={t('rollover_tax_legend')}
        layout="row"
        value={taxChoice}
        onChange={(value) => setTaxChoice(value as TaxChoice)}
        options={[
          {
            value: 'charge',
            label: t('rollover_charge'),
            ...optionDescription(showFigures ? describe('charge') : undefined),
          },
          {
            value: 'waive',
            label: t('rollover_waive'),
            ...optionDescription(showFigures ? describe('waive') : undefined),
          },
        ]}
      />
    </>
  ) : null;

  const amountProblem = amountError ?? (amount.raw.trim() === '' ? t('amount_invalid') : undefined);
  const targetProblem = targetId === '' ? t('choose_target') : undefined;

  return (
    <MoneyFlow<TakeOutResult>
      title={t('rollover_title')}
      about="about_from"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={result}
      balanceAfter={(shown) => shown.balance_after_agorot}
      problems={listProblems({
        'flow-amount': amountProblem,
        'flow-target': targetProblem,
        'flow-tax': taxProblem,
      })}
      onProblems={() => setTried(true)}
      errorTexts={errorTexts}
      errorActions={
        nothingToRollOver ? (
          <LinkButton to={paths.parentPayOut(plan.id)} variant="secondary">
            {t('rollover_pay_out_instead')}
          </LinkButton>
        ) : null
      }
      review={{
        title:
          hasTax && taxChoice
            ? t(taxChoice === 'charge' ? 'rollover_title_charge' : 'rollover_title_waive')
            : t('preview_title'),
        rows,
        confirmLabel: t('rollover_confirm'),
      }}
      receipt={(recorded) => ({
        title: t('rollover_recorded'),
        rows: figures(recorded, true),
        totalLabel: t('rollover_stays'),
        total: money(recorded.balance_after_agorot),
        foot: (
          <>
            <p>
              {t('rollover_done', {
                cash: format.money(recorded.cash_agorot),
                name: isolate(targetPlanName),
              })}
            </p>
            <p>{entryLine(recorded.entries)}</p>
          </>
        ),
      })}
      details={
        <>
          <AmountField
            id="flow-amount"
            label={t('rollover_amount')}
            hint={t('rollover_amount_hint')}
            amount={amount}
            onChange={setAmount}
            error={tried ? amountProblem : amountError}
          />
          <Field
            label={t('rollover_target')}
            hint={t('rollover_target_hint')}
            {...(tried && targetProblem ? { error: targetProblem } : {})}
          >
            <Select
              id="flow-target"
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              options={options}
            />
          </Field>
          <p className={styles.recorded}>
            {t('withdraw_recorded_today', { date: format.date(summary.today) })}
          </p>
          {outcomes}
          {tried && hasTax && taxProblem ? <ChoiceError id="flow-tax-error">{taxProblem}</ChoiceError> : null}
          <NoteField value={note} onChange={setNote} />
        </>
      }
    />
  );
}

const optionDescription = (description: string | undefined) => (description ? { description } : {});
