import { useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import { type Plan, type PlanSummary, payOut, type TakeOutInput, type TakeOutResult } from '@/lib/api';
import { amountText, useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Money, UserText } from '@/ui';
import { AmountField, type AmountState, listProblems, NoteField, useAmountError } from './fields';
import { MoneyFlow, useEntryLine } from './MoneyFlow';
import { moneyFormMessages } from './messages';
import styles from './PayoutForm.module.css';
import { PlanLoader } from './PlanLoader';
import type { PreviewRow } from './ReviewSlip';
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

  // A payout normally hands over everything, so the whole balance is where the parent starts.
  const [amount, setAmount] = useState<AmountState>({
    value: summary.balance_agorot,
    raw: amountText(summary.balance_agorot),
  });
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const entryLine = useEntryLine();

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

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  /** The figures of a dry run or of the recorded result, with the note that goes with them. */
  const figures = (shown: TakeOutResult): PreviewRow[] => {
    // The cash figure is what is left of the amount after the penalty and tax, so the three always add up to it.
    const rows: PreviewRow[] = [
      {
        label: t('payout_paid_out'),
        value: money(shown.cash_agorot + shown.penalty_agorot + shown.tax_agorot),
      },
    ];
    if (plan.tax_rate_bp > 0) {
      rows.push({
        label: t('withdraw_tax'),
        hint: t('withdraw_tax_hint', { profit: format.money(shown.profit_part_agorot) }),
        value: money(shown.tax_agorot),
      });
    }
    rows.push({ label: t('review_note'), value: note ? <UserText>{note}</UserText> : t('review_no_note') });
    return rows;
  };

  const result = form.preview.result;
  const rows: PreviewRow[] = result
    ? [
        ...figures(result),
        { label: t('withdraw_new_balance'), value: money(result.balance_after_agorot) },
        { label: t('withdraw_cash'), value: money(result.cash_agorot), emphasis: true },
      ]
    : [];
  const amountProblem = amountError ?? (amount.raw.trim() === '' ? t('amount_invalid') : undefined);

  return (
    <MoneyFlow<TakeOutResult>
      title={t('payout_title')}
      about="about_plan"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={result}
      balanceAfter={(shown) => shown.balance_after_agorot}
      problems={listProblems({ 'flow-amount': amountProblem })}
      onProblems={() => setTried(true)}
      review={{
        title: t('preview_title'),
        rows,
        note: result?.plan_status_after === 'closed' ? t('payout_closes') : undefined,
        confirmLabel: t('payout_confirm'),
      }}
      errorTexts={{ plan_not_active: t('payout_not_matured') }}
      receipt={(recorded) => ({
        title: t('payout_recorded'),
        rows: [
          ...figures(recorded),
          { label: t('withdraw_cash'), value: money(recorded.cash_agorot), emphasis: true },
        ],
        totalLabel: t('withdraw_new_balance'),
        total: money(recorded.balance_after_agorot),
        foot: (
          <>
            <p>
              {t('payout_done', {
                amount: format.money(recorded.cash_agorot + recorded.penalty_agorot + recorded.tax_agorot),
                cash: format.money(recorded.cash_agorot),
              })}
            </p>
            {recorded.plan_status_after === 'closed' ? <p>{t('payout_closes')}</p> : null}
            <p>{entryLine(recorded.entries)}</p>
          </>
        ),
      })}
      details={
        <>
          <AmountField
            id="flow-amount"
            label={t('payout_amount')}
            hint={t('payout_amount_hint')}
            amount={amount}
            onChange={setAmount}
            error={tried ? amountProblem : amountError}
          />
          <p className={styles.recorded}>
            {t('withdraw_recorded_today', { date: format.date(summary.today) })}
          </p>
          <NoteField value={note} onChange={setNote} />
        </>
      }
    />
  );
}
