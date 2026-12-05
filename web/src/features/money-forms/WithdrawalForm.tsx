import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { type Plan, type PlanSummary, type TakeOutInput, type TakeOutResult, withdraw } from '@/lib/api';
import { amountText, useFormat } from '@/lib/format';
import { entries, useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { Button, Money } from '@/ui';
import { AmountField, type AmountState, NoteField, useAmountError } from './fields';
import { MoneyFormLayout, PlanLoader } from './MoneyFormLayout';
import { moneyFormMessages } from './messages';
import type { PreviewRow } from './PreviewPanel';
import { useMoneyForm } from './useMoneyForm';
import styles from './WithdrawalForm.module.css';

export function WithdrawalForm() {
  const planId = Number(useParams().planId);
  const tEntries = useT(entries);
  return (
    <PlanLoader planId={planId} title={tEntries('kind_withdrawal')}>
      {(plan, summary, kidName) => <WithdrawalFormBody plan={plan} summary={summary} kidName={kidName} />}
    </PlanLoader>
  );
}

function WithdrawalFormBody({
  plan,
  summary,
  kidName,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
}) {
  const t = useT(moneyFormMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();

  const [amount, setAmount] = useState<AmountState>({ value: null, raw: '' });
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
    preview: (body) => withdraw(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => withdraw(plan.id, body, { idempotencyKey }),
  });

  const fillWholeBalance = () =>
    setAmount({ value: summary.balance_agorot, raw: amountText(summary.balance_agorot) });

  const confirm = async () => {
    const result = await form.confirm();
    if (!result) return;
    const takenOut = result.cash_agorot + result.penalty_agorot + result.tax_agorot;
    show(t('withdraw_done', { amount: format.money(takenOut), cash: format.money(result.cash_agorot) }));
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

  return (
    <MoneyFormLayout
      title={tEntries('kind_withdrawal')}
      plan={plan}
      summary={summary}
      kidName={kidName}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('withdraw_confirm')}
      onConfirm={() => void confirm()}
      form={form}
      rows={rows}
      emptyText={t('withdraw_preview_empty')}
    >
      <div className={styles.amount}>
        <AmountField
          label={t('withdraw_amount')}
          hint={t('withdraw_amount_hint')}
          amount={amount}
          onChange={setAmount}
          error={amountError}
        />
        <Button variant="secondary" disabled={summary.balance_agorot <= 0} onClick={fillWholeBalance}>
          {t('withdraw_whole_balance')}
        </Button>
      </div>
      <p className={styles.recorded}>{t('withdraw_recorded_today', { date: format.date(summary.today) })}</p>
      <NoteField value={note} onChange={setNote} />
    </MoneyFormLayout>
  );
}
