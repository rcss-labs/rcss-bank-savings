import { useId, useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { type Entry, getPlan, listEntries, type Plan, type PlanSummary, reverse } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { entries, entryKindKey, errorMessage, errors, sourceKey, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { isolate } from '@/lib/i18n/isolate';
import { useNavigate } from '@/lib/router';
import { ErrorState, LoadingState, Money, Page, UserText } from '@/ui';
import { NoteField } from './fields';
import { MoneyFormLayout, PlanLoader } from './MoneyFormLayout';
import { moneyFormMessages } from './messages';
import type { PreviewRow } from './PreviewPanel';
import styles from './ReversalForm.module.css';
import { useMoneyForm } from './useMoneyForm';

export function ReversalForm() {
  const params = useParams();
  const planId = Number(params.planId);
  const entryId = Number(params.entryId);
  const t = useT(moneyFormMessages);
  return (
    <PlanLoader planId={planId} title={t('reverse_title')}>
      {(plan, summary, kidName) => (
        <EntryLoader plan={plan} summary={summary} kidName={kidName} entryId={entryId} />
      )}
    </PlanLoader>
  );
}

/** Loads the plan's entries: the one to reverse is shown, and the others tell what each linked reversal cancels. */
function EntryLoader(props: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  entryId: number;
}) {
  const t = useT(moneyFormMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const loaded = useLoad((signal) => listEntries(props.plan.id, signal), [props.plan.id]);
  if (loaded.status !== 'ready' || !loaded.data) {
    return (
      <Page title={t('reverse_title')}>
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
  const target = loaded.data.find((entry) => entry.id === props.entryId);
  if (!target) {
    return (
      <Page
        title={t('reverse_title')}
        back={{ to: paths.parentPlan(props.plan.id), label: t('back_to_plan') }}
      >
        <ErrorState title={t('reverse_entry_missing')} />
      </Page>
    );
  }
  return <ReversalFormBody {...props} target={target} planEntries={loaded.data} />;
}

/** Names of the other plans a reversal reaches (the deposit of a rolled-over payout). */
function useOtherPlanNames(planIds: number[]): Record<number, string> {
  const key = planIds.join(',');
  const loaded = useLoad(
    async (signal) => {
      const plans = await Promise.all(planIds.map((id) => getPlan(id, signal).catch(() => null)));
      return Object.fromEntries(plans.flatMap((plan) => (plan ? [[plan.id, plan.name]] : [])));
    },
    [key],
  );
  return (loaded.data ?? {}) as Record<number, string>;
}

function ReversalFormBody({
  plan,
  summary,
  kidName,
  target,
  planEntries,
}: {
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  target: Entry;
  planEntries: Entry[];
}) {
  const t = useT(moneyFormMessages);
  const tEntries = useT(entries);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();
  const [note, setNote] = useState('');
  const headingId = useId();

  const input = useMemo(() => ({ note }), [note]);
  const form = useMoneyForm<{ note: string }, Entry[]>({
    input,
    preview: (body) => reverse(target.id, body, { dryRun: true }),
    commit: (body, idempotencyKey) => reverse(target.id, body, { idempotencyKey }),
  });

  const confirm = async () => {
    if (!(await form.confirm())) return;
    show(t('reverse_done'));
    navigate(paths.parentPlan(plan.id));
  };

  const reversals = form.preview.result;
  const otherPlanIds = [
    ...new Set((reversals ?? []).filter((entry) => entry.plan_id !== plan.id).map((entry) => entry.plan_id)),
  ];
  const otherPlanNames = useOtherPlanNames(otherPlanIds);

  const rows: PreviewRow[] = [];
  if (reversals) {
    for (const reversal of reversals) {
      const original = planEntries.find((entry) => entry.id === reversal.reverses_entry_id);
      const label =
        reversal.plan_id !== plan.id
          ? otherPlanNames[reversal.plan_id]
            ? t('reverse_row_other_plan', { plan: isolate(otherPlanNames[reversal.plan_id] ?? '') })
            : t('reverse_row_other_plan_unknown')
          : original
            ? t('reverse_row', { kind: tEntries(entryKindKey(original.kind)) })
            : t('reverse_row_unknown');
      rows.push({
        label,
        hint: format.date(reversal.effective_date),
        value: <Money agorot={reversal.amount_agorot} format={format.signedMoney} />,
      });
    }
    const change = reversals
      .filter((entry) => entry.plan_id === plan.id)
      .reduce((sum, entry) => sum + entry.amount_agorot, 0);
    rows.push({
      label: t('withdraw_new_balance'),
      value: <Money agorot={summary.balance_agorot + change} format={format.money} tone="plain" />,
      emphasis: true,
    });
  }

  return (
    <MoneyFormLayout
      title={t('reverse_title')}
      plan={plan}
      summary={summary}
      kidName={kidName}
      cancelTo={paths.parentPlan(plan.id)}
      confirmLabel={t('reverse_confirm')}
      onConfirm={() => void confirm()}
      form={form}
      rows={rows}
      emptyText={t('reverse_preview_empty')}
      previewNote={t('reverse_not_recalculated')}
      errorTexts={{
        negative_balance: t('reverse_negative_balance'),
        ...(target.kind === 'deposit' && target.source === 'rollover'
          ? { not_reversible: t('reverse_rollover_deposit') }
          : {}),
      }}
    >
      <section className={styles.entry} aria-labelledby={headingId}>
        <h2 id={headingId}>{t('reverse_entry_heading')}</h2>
        <div className={styles.headline}>
          <span>{tEntries(entryKindKey(target.kind))}</span>
          <Money agorot={target.amount_agorot} format={format.signedMoney} />
        </div>
        <p className={styles.details}>
          {format.date(target.effective_date)}
          {target.source ? ` · ${tEntries(sourceKey(target.source))}` : ''}
          {target.note ? (
            <>
              {' · '}
              <UserText>{target.note}</UserText>
            </>
          ) : null}
        </p>
      </section>
      <NoteField value={note} onChange={setNote} label={t('reverse_note')} />
    </MoneyFormLayout>
  );
}
