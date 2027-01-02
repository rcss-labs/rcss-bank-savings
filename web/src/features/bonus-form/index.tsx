import { useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import {
  AmountField,
  type AmountState,
  listProblems,
  MoneyFlow,
  NOTE_MAX,
  PlanLoader,
  type PreviewRow,
  useAmountError,
  useEntryLine,
  useMoneyForm,
} from '@/features/money-forms';
import { type BonusInput, type ManualBonusResult, type Plan, type PlanSummary, recordBonus } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Field, Money, Notice, TextInput, UserText } from '@/ui';
import { moneyFormMessages } from '../money-forms/messages';
import styles from './bonus-form.module.css';
import { bonusFormMessages } from './messages';

export default function BonusForm() {
  const planId = Number(useParams().planId);
  const t = useT(bonusFormMessages);
  // A new round reloads the plan and starts a fresh flow, with a fresh idempotency key.
  const [round, setRound] = useState(0);
  return (
    <PlanLoader key={round} planId={planId} title={t('title')}>
      {(plan, summary, kidName) => (
        <BonusFormBody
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

function BonusFormBody({
  plan,
  summary,
  kidName,
  restarted,
  again,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  restarted: boolean;
  again(): void;
}) {
  const t = useT(bonusFormMessages);
  const format = useFormat();
  const tMoney = useT(moneyFormMessages);
  const entryLine = useEntryLine();
  const [tried, setTried] = useState(false);

  const [amount, setAmount] = useState<AmountState>({ value: null, raw: '' });
  const [note, setNote] = useState('');
  const amountError = useAmountError(amount);

  const input = useMemo<BonusInput | null>(
    () => (amount.value !== null && amount.value > 0 ? { amount_agorot: amount.value, note } : null),
    [amount.value, note],
  );

  const form = useMoneyForm<BonusInput, ManualBonusResult>({
    input,
    preview: (body) => recordBonus(plan.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => recordBonus(plan.id, body, { idempotencyKey }),
  });

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const entered = (agorot: number, text: string): PreviewRow[] => [
    { label: t('bonus'), value: <Money agorot={agorot} format={format.signedMoney} tone="plain" /> },
    { label: tMoney('review_note'), value: text ? <UserText>{text}</UserText> : tMoney('review_no_note') },
  ];
  const result = form.preview.result;
  const rows: PreviewRow[] = result
    ? [
        { label: t('balance_today'), value: money(summary.balance_agorot) },
        ...entered(result.entry.amount_agorot, result.entry.note),
        { label: t('new_balance'), value: money(result.balance_after_agorot), emphasis: true },
      ]
    : [];
  const amountProblem = amountError ?? (amount.raw.trim() === '' ? tMoney('amount_invalid') : undefined);

  return (
    <MoneyFlow<ManualBonusResult>
      title={t('title')}
      about="about_into"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={result}
      balanceAfter={(shown) => shown.balance_after_agorot}
      focusOnMount={restarted}
      problems={listProblems({ 'flow-amount': amountProblem })}
      onProblems={() => setTried(true)}
      errorTexts={{ plan_not_active: t('plan_not_active') }}
      review={{ title: tMoney('preview_title'), rows, confirmLabel: t('confirm') }}
      receipt={(recorded) => ({
        title: t('recorded'),
        rows: entered(recorded.entry.amount_agorot, recorded.entry.note),
        totalLabel: t('new_balance'),
        total: money(recorded.balance_after_agorot),
        foot: (
          <>
            <p>{t('done', { amount: format.money(recorded.entry.amount_agorot) })}</p>
            <p>{entryLine([recorded.entry])}</p>
          </>
        ),
      })}
      again={{ label: t('again'), onClick: again }}
      details={
        <>
          <AmountField
            id="flow-amount"
            label={t('amount')}
            amount={amount}
            onChange={setAmount}
            error={tried ? amountProblem : amountError}
          />
          <Field label={t('note_label')} hint={t('note_hint')}>
            <TextInput value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <p className={styles.recordedToday}>{t('recorded_today', { date: format.date(summary.today) })}</p>
          <Notice tone="info">
            {t('notice', { kid: kidName ? isolate(kidName) : t('notice_unnamed_kid') })}
          </Notice>
        </>
      }
    />
  );
}
