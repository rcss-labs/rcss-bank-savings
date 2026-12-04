import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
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
import { parseMoney, useFormat } from '@/lib/format';
import { entries, sourceKey, useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { DateInput, Field, Money, MoneyInput, Notice, Page, RadioGroup, TextInput } from '@/ui';
import { MoneyFormLayout, PlanLoader, useMoneyErrorText } from './MoneyFormLayout';
import { moneyFormMessages } from './messages';
import { PreviewPanel, type PreviewRow } from './PreviewPanel';
import { useMoneyForm } from './useMoneyForm';

const NOTE_MAX = 500;

export function DepositForm() {
  const planId = Number(useParams().planId);
  const tEntries = useT(entries);
  return (
    <PlanLoader planId={planId} title={tEntries('kind_deposit')}>
      {(plan, summary) => <DepositFormBody plan={plan} summary={summary} />}
    </PlanLoader>
  );
}

function acceptedSources(plan: Plan): Source[] {
  const sources: Source[] = [];
  if (plan.accepts_pocket_money) sources.push('pocket_money');
  if (plan.accepts_external) sources.push('external');
  return sources;
}

function DepositFormBody({ plan, summary }: { plan: Plan; summary: PlanSummary }) {
  const t = useT(moneyFormMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const errorText = useMoneyErrorText();
  const { show } = useFlash();
  const navigate = useNavigate();

  const sources = useMemo(() => acceptedSources(plan), [plan]);
  const [amount, setAmount] = useState<{ value: number | null; raw: string }>({ value: null, raw: '' });
  const [source, setSource] = useState<string>(sources.length === 1 ? (sources[0] ?? '') : '');
  const [date, setDate] = useState(summary.today);
  const [note, setNote] = useState('');

  const dateValid = date !== '' && date >= summary.earliest_deposit_date && date <= summary.today;
  const amountError =
    amount.raw.trim() === ''
      ? undefined
      : amount.value === null
        ? t('amount_invalid')
        : amount.value === 0
          ? t('amount_zero')
          : undefined;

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

  if (sources.length === 0) {
    return (
      <Page
        title={tEntries('kind_deposit')}
        back={{ to: paths.parentPlan(plan.id), label: t('back_to_plan') }}
      >
        <Notice tone="info" title={t('deposit_no_sources_title')}>
          {t('deposit_no_sources')}
        </Notice>
      </Page>
    );
  }

  const confirm = async () => {
    const result = await form.confirm();
    if (!result) return;
    show(t('deposit_done', { amount: format.money(result.entry.amount_agorot) }));
    navigate(paths.parentPlan(plan.id));
  };

  const result = form.preview.result;
  const money = (agorot: number, signed = false) => (
    <Money agorot={agorot} format={format.money} tone="plain" signed={signed} />
  );
  const rows: PreviewRow[] = [];
  if (result) {
    if (plan.monthly_cap_agorot !== null && result.monthly_cap_remaining_agorot !== null) {
      rows.push({ label: t('deposit_monthly_cap_left'), value: money(result.monthly_cap_remaining_agorot) });
    }
    if (plan.total_cap_agorot !== null && result.total_cap_remaining_agorot !== null) {
      rows.push({ label: t('deposit_total_cap_left'), value: money(result.total_cap_remaining_agorot) });
    }
    rows.push({ label: t('deposit_new_balance'), value: money(result.balance_after_agorot), emphasis: true });
  }

  const previewError = form.preview.error;
  const showConfirmError = form.confirmError && form.confirmError.code !== previewError?.code;

  return (
    <MoneyFormLayout
      title={tEntries('kind_deposit')}
      plan={plan}
      summary={summary}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('deposit_confirm')}
      onConfirm={() => void confirm()}
      canConfirm={form.canConfirm}
      confirming={form.confirming}
      error={
        showConfirmError && form.confirmError ? (
          <Notice tone="error">{errorText(form.confirmError)}</Notice>
        ) : null
      }
      preview={
        <PreviewPanel
          title={t('preview_title')}
          rows={rows}
          status={form.preview.status}
          emptyText={t('deposit_preview_empty')}
          refreshingText={t('preview_refreshing')}
          note={t('preview_note')}
          {...(previewError
            ? { error: { title: t('preview_refused'), message: errorText(previewError) } }
            : {})}
        />
      }
    >
      <Field label={t('deposit_amount')} {...(amountError ? { error: amountError } : {})}>
        <MoneyInput
          value={amount.value}
          parse={parseMoney}
          onChange={(value, raw) => setAmount({ value, raw })}
        />
      </Field>
      <RadioGroup
        legend={t('deposit_source')}
        value={source}
        onChange={setSource}
        options={sources.map((option) => ({ value: option, label: tEntries(sourceKey(option)) }))}
      />
      <Field
        label={t('deposit_date')}
        hint={t('deposit_date_hint', { date: format.date(summary.earliest_deposit_date) })}
        {...(dateValid
          ? {}
          : { error: t('deposit_date_invalid', { earliest: format.date(summary.earliest_deposit_date) }) })}
      >
        <DateInput value={date} min={summary.earliest_deposit_date} max={summary.today} onChange={setDate} />
      </Field>
      <Field label={t('note_label')}>
        <TextInput value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </MoneyFormLayout>
  );
}
