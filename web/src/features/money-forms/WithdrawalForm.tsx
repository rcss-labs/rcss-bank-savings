import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { type Plan, type PlanSummary, type TakeOutInput, type TakeOutResult, withdraw } from '@/lib/api';
import { parseMoney, useFormat } from '@/lib/format';
import { entries, useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { Button, Field, Money, MoneyInput, Notice, TextInput } from '@/ui';
import { MoneyFormLayout, PlanLoader, useMoneyErrorText } from './MoneyFormLayout';
import { moneyFormMessages } from './messages';
import { PreviewPanel, type PreviewRow } from './PreviewPanel';
import { useMoneyForm } from './useMoneyForm';
import styles from './WithdrawalForm.module.css';

const NOTE_MAX = 500;

export function WithdrawalForm() {
  const planId = Number(useParams().planId);
  const tEntries = useT(entries);
  return (
    <PlanLoader planId={planId} title={tEntries('kind_withdrawal')}>
      {(plan, summary) => <WithdrawalFormBody plan={plan} summary={summary} />}
    </PlanLoader>
  );
}

function WithdrawalFormBody({ plan, summary }: { plan: Plan; summary: PlanSummary }) {
  const t = useT(moneyFormMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const errorText = useMoneyErrorText();
  const { show } = useFlash();
  const navigate = useNavigate();

  const [amount, setAmount] = useState<{ value: number | null; raw: string }>({ value: null, raw: '' });
  const [note, setNote] = useState('');

  const amountError =
    amount.raw.trim() === ''
      ? undefined
      : amount.value === null
        ? t('amount_invalid')
        : amount.value === 0
          ? t('amount_zero')
          : amount.value > summary.balance_agorot
            ? t('withdraw_over_balance', { balance: format.money(summary.balance_agorot) })
            : undefined;

  const input = useMemo<TakeOutInput | null>(
    () =>
      amount.value !== null && amount.value > 0 && amount.value <= summary.balance_agorot
        ? { amount_agorot: amount.value, note }
        : null,
    [amount.value, note, summary.balance_agorot],
  );

  const form = useMoneyForm<TakeOutInput, TakeOutResult>({
    input,
    preview: (body) => withdraw(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => withdraw(plan.id, body, { idempotencyKey }),
  });

  const fillWholeBalance = () =>
    setAmount({ value: summary.balance_agorot, raw: (summary.balance_agorot / 100).toFixed(2) });

  const confirm = async () => {
    const result = await form.confirm();
    if (!result) return;
    const takenOut = result.cash_agorot + result.penalty_agorot + result.tax_agorot;
    show(
      t('withdraw_done', {
        amount: format.money(takenOut),
        cash: format.money(result.cash_agorot),
      }),
    );
    navigate(paths.parentPlan(plan.id));
  };

  const result = form.preview.result;
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const rows: PreviewRow[] = [];
  if (result) {
    // The cash figure is what is left of the amount after the penalty and tax, so the three always add up to it.
    rows.push({
      label: t('withdraw_taken_out'),
      value: money(result.cash_agorot + result.penalty_agorot + result.tax_agorot),
    });
    if (plan.withdrawal_rule === 'penalty') {
      rows.push({
        label: t('withdraw_penalty'),
        hint: t('withdraw_penalty_hint'),
        value: money(result.penalty_agorot),
      });
    }
    if (plan.tax_rate_bp > 0) {
      rows.push({
        label: t('withdraw_tax'),
        hint: t('withdraw_tax_hint', { profit: format.money(result.profit_part_agorot) }),
        value: money(result.tax_agorot),
      });
    }
    rows.push({ label: t('withdraw_new_balance'), value: money(result.balance_after_agorot) });
    rows.push({ label: t('withdraw_cash'), value: money(result.cash_agorot), emphasis: true });
  }

  const previewError = form.preview.error;
  const showConfirmError = form.confirmError && form.confirmError.code !== previewError?.code;

  return (
    <MoneyFormLayout
      title={tEntries('kind_withdrawal')}
      plan={plan}
      summary={summary}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('withdraw_confirm')}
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
          emptyText={t('withdraw_preview_empty')}
          refreshingText={t('preview_refreshing')}
          note={t('preview_note')}
          {...(previewError
            ? { error: { title: t('preview_refused'), message: errorText(previewError) } }
            : {})}
        />
      }
    >
      <div className={styles.amount}>
        <Field
          label={t('withdraw_amount')}
          hint={t('withdraw_amount_hint')}
          {...(amountError ? { error: amountError } : {})}
        >
          <MoneyInput
            value={amount.value}
            parse={parseMoney}
            onChange={(value, raw) => setAmount({ value, raw })}
          />
        </Field>
        <Button variant="secondary" disabled={summary.balance_agorot <= 0} onClick={fillWholeBalance}>
          {t('withdraw_whole_balance')}
        </Button>
      </div>
      <p className={styles.recorded}>{t('withdraw_recorded_today', { date: format.date(summary.today) })}</p>
      <Field label={t('note_label')}>
        <TextInput value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </MoneyFormLayout>
  );
}
