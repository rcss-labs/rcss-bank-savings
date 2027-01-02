import { useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import {
  type DepositInput,
  type DepositResult,
  deposit,
  type Plan,
  type PlanSummary,
  type Source,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { entries, sourceKey, useT } from '@/lib/i18n';
import { DateInput, Field, Money, Notice, Page, RadioGroup, UserText } from '@/ui';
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
import { useMoneyForm } from './useMoneyForm';

export function DepositForm() {
  const planId = Number(useParams().planId);
  const tEntries = useT(entries);
  // A new round reloads the plan and starts a fresh flow, with a fresh idempotency key.
  const [round, setRound] = useState(0);
  return (
    <PlanLoader key={round} planId={planId} title={tEntries('kind_deposit')}>
      {(plan, summary, kidName) => (
        <DepositFormBody
          plan={plan}
          summary={summary}
          kidName={kidName}
          restarted={round > 0}
          again={() => setRound(round + 1)}
        />
      )}
    </PlanLoader>
  );
}

function acceptedSources(plan: Plan): Source[] {
  const sources: Source[] = [];
  if (plan.accepts_pocket_money) sources.push('pocket_money');
  if (plan.accepts_external) sources.push('external');
  return sources;
}

type BodyProps = { plan: Plan; summary: PlanSummary; kidName: string | undefined };

function DepositFormBody({
  plan,
  summary,
  kidName,
  restarted,
  again,
}: BodyProps & { restarted: boolean; again(): void }) {
  const t = useT(moneyFormMessages);
  const tEntries = useT(entries);
  const format = useFormat();

  const sources = useMemo(() => acceptedSources(plan), [plan]);
  const [amount, setAmount] = useState<AmountState>({ value: null, raw: '' });
  const [source, setSource] = useState<string>(sources.length === 1 ? (sources[0] ?? '') : '');
  const [date, setDate] = useState(summary.today);
  const [note, setNote] = useState('');
  /** Continue was pressed: empty required fields now say so. */
  const [tried, setTried] = useState(false);
  const entryLine = useEntryLine();

  const dateValid = date !== '' && date >= summary.earliest_deposit_date && date <= summary.today;
  const amountError = useAmountError(amount);

  const input = useMemo<DepositInput | null>(
    () =>
      amount.value !== null && amount.value > 0 && sources.includes(source as Source) && dateValid
        ? { amount_agorot: amount.value, source: source as Source, effective_date: date, note }
        : null,
    [amount.value, source, sources, date, dateValid, note],
  );

  const form = useMoneyForm<DepositInput, DepositResult>({
    input,
    preview: (body) => deposit(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => deposit(plan.id, body, { idempotencyKey }),
  });

  const title = tEntries('kind_deposit');
  if (sources.length === 0) {
    return (
      <Page title={title} back={{ to: paths.parentPlan(plan.id), label: t('back_to_plan') }}>
        <Notice tone="info" title={t('deposit_no_sources_title')}>
          {t('deposit_no_sources')}
        </Notice>
      </Page>
    );
  }

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const entered = (agorot: number, from: Source, on: string, text: string): PreviewRow[] => [
    { label: t('review_amount'), value: money(agorot) },
    { label: t('deposit_source'), value: tEntries(sourceKey(from)) },
    { label: t('review_date'), value: format.date(on) },
    { label: t('review_note'), value: text ? <UserText>{text}</UserText> : t('review_no_note') },
  ];

  const result = form.preview.result;
  const rows: PreviewRow[] = [];
  if (input && result) {
    rows.push(...entered(input.amount_agorot, input.source, date, note));
    if (plan.monthly_cap_agorot !== null && result.monthly_cap_remaining_agorot !== null) {
      rows.push({ label: t('deposit_monthly_cap_left'), value: money(result.monthly_cap_remaining_agorot) });
    }
    if (plan.total_cap_agorot !== null && result.total_cap_remaining_agorot !== null) {
      rows.push({ label: t('deposit_total_cap_left'), value: money(result.total_cap_remaining_agorot) });
    }
    rows.push({ label: t('deposit_new_balance'), value: money(result.balance_after_agorot), emphasis: true });
  }

  const dateError = dateValid
    ? undefined
    : t('deposit_date_invalid', { earliest: format.date(summary.earliest_deposit_date) });
  const amountProblem = amountError ?? (amount.raw.trim() === '' ? t('amount_invalid') : undefined);
  const sourceProblem = sources.includes(source as Source) ? undefined : t('choose_source');
  const problems = listProblems({
    'flow-amount': amountProblem,
    'flow-source': sourceProblem,
    'flow-date': dateError,
  });

  return (
    <MoneyFlow<DepositResult>
      title={title}
      about="about_into"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={result}
      limits
      balanceAfter={(shown) => shown.balance_after_agorot}
      focusOnMount={restarted}
      problems={problems}
      onProblems={() => setTried(true)}
      review={{ title: t('preview_title'), rows, confirmLabel: t('deposit_confirm') }}
      receipt={(recorded) => ({
        title: t('deposit_recorded'),
        rows: entered(
          recorded.entry.amount_agorot,
          recorded.entry.source as Source,
          recorded.entry.effective_date,
          recorded.entry.note,
        ),
        totalLabel: t('deposit_new_balance'),
        total: money(recorded.balance_after_agorot),
        foot: (
          <>
            <p>{t('deposit_done', { amount: format.money(recorded.entry.amount_agorot) })}</p>
            <p>{entryLine([recorded.entry])}</p>
          </>
        ),
      })}
      again={{ label: t('deposit_again'), onClick: again }}
      details={
        <>
          <AmountField
            id="flow-amount"
            label={t('deposit_amount')}
            amount={amount}
            onChange={setAmount}
            error={tried ? amountProblem : amountError}
          />
          <RadioGroup
            id="flow-source"
            legend={t('deposit_source')}
            value={source}
            onChange={setSource}
            options={sources.map((option) => ({ value: option, label: tEntries(sourceKey(option)) }))}
            {...(tried && sourceProblem ? { 'aria-describedby': 'flow-source-error' } : {})}
          />
          {tried && sourceProblem ? <ChoiceError id="flow-source-error">{sourceProblem}</ChoiceError> : null}
          <Field
            label={t('deposit_date')}
            hint={t('deposit_date_hint', { date: format.date(summary.earliest_deposit_date) })}
            {...(dateError ? { error: dateError } : {})}
          >
            <DateInput
              id="flow-date"
              value={date}
              min={summary.earliest_deposit_date}
              max={summary.today}
              onChange={setDate}
            />
          </Field>
          <NoteField value={note} onChange={setNote} />
        </>
      }
    />
  );
}
