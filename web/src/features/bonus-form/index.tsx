import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import {
  AmountField,
  type AmountState,
  MoneyFormLayout,
  NOTE_MAX,
  PlanLoader,
  type PreviewRow,
  useAmountError,
  useMoneyForm,
} from '@/features/money-forms';
import { type BonusInput, type ManualBonusResult, type Plan, type PlanSummary, recordBonus } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { useNavigate } from '@/lib/router';
import { Field, Money, Notice, TextInput } from '@/ui';
import styles from './bonus-form.module.css';
import { bonusFormMessages } from './messages';

export default function BonusForm() {
  const planId = Number(useParams().planId);
  const t = useT(bonusFormMessages);
  return (
    <PlanLoader planId={planId} title={t('title')}>
      {(plan, summary, kidName) => <BonusFormBody plan={plan} summary={summary} kidName={kidName} />}
    </PlanLoader>
  );
}

function BonusFormBody({
  plan,
  summary,
  kidName,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
}) {
  const t = useT(bonusFormMessages);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();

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

  const confirm = async () => {
    const result = await form.confirm();
    if (!result) return;
    show(t('done', { amount: format.money(result.entry.amount_agorot) }));
    navigate(paths.parentPlan(plan.id));
  };

  const result = form.preview.result;
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const rows: PreviewRow[] = result
    ? [
        { label: t('balance_today'), value: money(summary.balance_agorot) },
        {
          label: t('bonus'),
          value: <Money agorot={result.entry.amount_agorot} format={format.signedMoney} tone="plain" />,
        },
        { label: t('new_balance'), value: money(result.balance_after_agorot), emphasis: true },
      ]
    : [];

  return (
    <MoneyFormLayout
      title={t('title')}
      plan={plan}
      summary={summary}
      kidName={kidName}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('confirm')}
      onConfirm={() => void confirm()}
      form={form}
      rows={rows}
      emptyText={t('preview_empty')}
      errorTexts={{ plan_not_active: t('plan_not_active') }}
    >
      <AmountField label={t('amount')} amount={amount} onChange={setAmount} error={amountError} />
      <Field label={t('note_label')} hint={t('note_hint')}>
        <TextInput value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <p className={styles.recordedToday}>{t('recorded_today', { date: format.date(summary.today) })}</p>
      <Notice tone="info">
        {t('notice', { kid: kidName ? isolate(kidName) : t('notice_unnamed_kid') })}
      </Notice>
    </MoneyFormLayout>
  );
}
