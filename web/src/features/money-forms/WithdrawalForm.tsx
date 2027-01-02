import { useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import { type Plan, type PlanSummary, type TakeOutInput, type TakeOutResult, withdraw } from '@/lib/api';
import { amountText, useFormat } from '@/lib/format';
import { entries, useT } from '@/lib/i18n';
import { Button, Money, UserText } from '@/ui';
import { AmountField, type AmountState, listProblems, NoteField, useAmountError } from './fields';
import { MoneyFlow, useEntryLine } from './MoneyFlow';
import { moneyFormMessages } from './messages';
import { PlanLoader } from './PlanLoader';
import type { PreviewRow } from './ReviewSlip';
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

  const [amount, setAmount] = useState<AmountState>({ value: null, raw: '' });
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
    preview: (body) => withdraw(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => withdraw(plan.id, body, { idempotencyKey }),
  });

  const fillWholeBalance = () =>
    setAmount({ value: summary.balance_agorot, raw: amountText(summary.balance_agorot) });

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  /** The figures of a dry run or of the recorded result, with the note that goes with them. */
  const figures = (shown: TakeOutResult): PreviewRow[] => {
    // The cash figure is what is left of the amount after the penalty and tax, so the three always add up to it.
    const rows: PreviewRow[] = [
      {
        label: t('withdraw_taken_out'),
        value: money(shown.cash_agorot + shown.penalty_agorot + shown.tax_agorot),
      },
    ];
    if (plan.withdrawal_rule === 'penalty') {
      rows.push({
        label: t('withdraw_penalty'),
        hint: t('withdraw_penalty_hint'),
        value: money(shown.penalty_agorot),
      });
    }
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
      title={tEntries('kind_withdrawal')}
      about="about_from"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={result}
      balanceAfter={(shown) => shown.balance_after_agorot}
      problems={listProblems({ 'flow-amount': amountProblem })}
      onProblems={() => setTried(true)}
      review={{ title: t('preview_title'), rows, confirmLabel: t('withdraw_confirm') }}
      receipt={(recorded) => ({
        title: t('withdraw_recorded'),
        rows: [
          ...figures(recorded),
          { label: t('withdraw_cash'), value: money(recorded.cash_agorot), emphasis: true },
        ],
        totalLabel: t('withdraw_new_balance'),
        total: money(recorded.balance_after_agorot),
        foot: (
          <>
            <p>
              {t('withdraw_done', {
                amount: format.money(recorded.cash_agorot + recorded.penalty_agorot + recorded.tax_agorot),
                cash: format.money(recorded.cash_agorot),
              })}
            </p>
            <p>{entryLine(recorded.entries)}</p>
          </>
        ),
      })}
      details={
        <>
          <div className={styles.amount}>
            <AmountField
              id="flow-amount"
              label={t('withdraw_amount')}
              hint={t('withdraw_amount_hint')}
              amount={amount}
              onChange={setAmount}
              error={tried ? amountProblem : amountError}
            />
            <Button variant="secondary" disabled={summary.balance_agorot <= 0} onClick={fillWholeBalance}>
              {t('withdraw_whole_balance')}
            </Button>
          </div>
          <p className={styles.recorded}>
            {t('withdraw_recorded_today', { date: format.date(summary.today) })}
          </p>
          <NoteField value={note} onChange={setNote} />
        </>
      }
    />
  );
}
