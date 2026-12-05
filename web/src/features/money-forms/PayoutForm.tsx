import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { type Plan, type PlanSummary, payOut, type TakeOutInput, type TakeOutResult } from '@/lib/api';
import { amountText, useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { Money } from '@/ui';
import { AmountField, type AmountState, NoteField, useAmountError } from './fields';
import { MoneyFormLayout, PlanLoader } from './MoneyFormLayout';
import { moneyFormMessages } from './messages';
import styles from './PayoutForm.module.css';
import type { PreviewRow } from './PreviewPanel';
import { useMoneyForm } from './useMoneyForm';

export function PayoutForm() {
  const planId = Number(useParams().planId);
  const t = useT(moneyFormMessages);
  return (
    <PlanLoader planId={planId} title={t('payout_title')}>
      {(plan, summary, kidName) => <PayoutFormBody plan={plan} summary={summary} kidName={kidName} />}
    </PlanLoader>
  );
}

function PayoutFormBody({
  plan,
  summary,
  kidName,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
}) {
  const t = useT(moneyFormMessages);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();

  // A payout normally hands over everything, so the whole balance is where the parent starts.
  const [amount, setAmount] = useState<AmountState>({
    value: summary.balance_agorot,
    raw: amountText(summary.balance_agorot),
  });
  const [note, setNote] = useState('');

  const amountError = useAmountError(amount, {
    agorot: summary.balance_agorot,
    message: t('withdraw_over_balance', { balance: format.money(summary.balance_agorot) }),
  });

  const input = useMemo<TakeOutInput | null>(
    () =>
      amount.value !== null && amount.value > 0 && amount.value <= summary.balance_agorot
        ? { amount_agorot: amount.value, note }
        : null,
    [amount.value, note, summary.balance_agorot],
  );

  const form = useMoneyForm<TakeOutInput, TakeOutResult>({
    input,
    preview: (body) => payOut(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => payOut(plan.id, body, { idempotencyKey }),
  });

  const confirm = async () => {
    const result = await form.confirm();
    if (!result) return;
    const paidOut = result.cash_agorot + result.penalty_agorot + result.tax_agorot;
    show(t('payout_done', { amount: format.money(paidOut), cash: format.money(result.cash_agorot) }));
    navigate(paths.parentPlan(plan.id));
  };

  const result = form.preview.result;
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const rows: PreviewRow[] = [];
  if (result) {
    rows.push({
      label: t('payout_paid_out'),
      value: money(result.cash_agorot + result.penalty_agorot + result.tax_agorot),
    });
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

  return (
    <MoneyFormLayout
      title={t('payout_title')}
      plan={plan}
      summary={summary}
      kidName={kidName}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('payout_confirm')}
      onConfirm={() => void confirm()}
      form={form}
      rows={rows}
      emptyText={t('payout_preview_empty')}
      previewNote={result?.plan_status_after === 'closed' ? t('payout_closes') : undefined}
      errorTexts={{ plan_not_active: t('payout_not_matured') }}
    >
      <AmountField
        label={t('payout_amount')}
        hint={t('payout_amount_hint')}
        amount={amount}
        onChange={setAmount}
        error={amountError}
      />
      <p className={styles.recorded}>{t('withdraw_recorded_today', { date: format.date(summary.today) })}</p>
      <NoteField value={note} onChange={setNote} />
    </MoneyFormLayout>
  );
}
