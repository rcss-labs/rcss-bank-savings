import { useId, useMemo, useState } from 'react';
import { useParams } from '@/app/params';
import {
  type Entry,
  getPlan,
  getSummary,
  listEntries,
  type Plan,
  type PlanSummary,
  reverse,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { entries, entryKindKey, errorMessage, errors, sourceKey, useT } from '@/lib/i18n';
import { common } from '@/lib/i18n/common';
import { isolate } from '@/lib/i18n/isolate';
import { ErrorState, LoadingState, Money, Page, UserText } from '@/ui';
import NotFound from '../not-found';
import { NoteField } from './fields';
import { MoneyFlow, useEntryLine } from './MoneyFlow';
import { moneyFormMessages } from './messages';
import { PlanLoader } from './PlanLoader';
import styles from './ReversalForm.module.css';
import type { PreviewRow } from './ReviewSlip';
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
  if (!target) return <NotFound />;
  return <ReversalFormBody {...props} target={target} planEntries={loaded.data} />;
}

/** `balance` comes with a recorded reversal only: null when it could not be read back. */
type Reversed = { entries: Entry[]; balance?: number | null };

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
  const [note, setNote] = useState('');
  const headingId = useId();
  const entryLine = useEntryLine();

  const input = useMemo(() => ({ note }), [note]);
  const form = useMoneyForm<{ note: string }, Reversed>({
    input,
    preview: async (body) => ({ entries: await reverse(target.id, body, { dryRun: true }) }),
    commit: async (body, idempotencyKey) => {
      const recorded = await reverse(target.id, body, { idempotencyKey });
      // Read back: the balance may have moved since the page loaded. A failed read is not a failed reversal.
      const balance = await getSummary(plan.id, AbortSignal.timeout(10_000)).then(
        (now) => now.balance_agorot,
        () => null,
      );
      return { entries: recorded, balance };
    },
  });

  const reversals = form.preview.result?.entries;
  const otherPlanIds = [
    ...new Set((reversals ?? []).filter((entry) => entry.plan_id !== plan.id).map((entry) => entry.plan_id)),
  ];
  const otherPlanNames = useOtherPlanNames(otherPlanIds);

  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  /** This plan's balance once these reversals are in. */
  const balanceWith = (added: Entry[]) =>
    added
      .filter((entry) => entry.plan_id === plan.id)
      .reduce((sum, entry) => sum + entry.amount_agorot, summary.balance_agorot);

  const lines = (added: Entry[]): PreviewRow[] => [
    ...added.map((reversal) => {
      const original = planEntries.find((entry) => entry.id === reversal.reverses_entry_id);
      const label =
        reversal.plan_id !== plan.id
          ? otherPlanNames[reversal.plan_id]
            ? t('reverse_row_other_plan', { plan: isolate(otherPlanNames[reversal.plan_id] ?? '') })
            : t('reverse_row_other_plan_unknown')
          : original
            ? t('reverse_row', { kind: tEntries(entryKindKey(original.kind)) })
            : t('reverse_row_unknown');
      return {
        label,
        hint: format.date(reversal.effective_date),
        value: <Money agorot={reversal.amount_agorot} format={format.signedMoney} />,
      };
    }),
    { label: t('review_note'), value: note ? <UserText>{note}</UserText> : t('review_no_note') },
  ];

  const rows: PreviewRow[] = reversals
    ? [
        ...lines(reversals),
        { label: t('withdraw_new_balance'), value: money(balanceWith(reversals)), emphasis: true },
      ]
    : [];

  return (
    <MoneyFlow<Reversed>
      title={t('reverse_title')}
      about="about_in"
      plan={plan}
      summary={summary}
      kidName={kidName}
      form={form}
      preview={form.preview.result}
      balanceAfter={(shown) => (shown.balance === undefined ? balanceWith(shown.entries) : shown.balance)}
      review={{
        title: t('preview_title'),
        rows,
        note: t('reverse_not_recalculated'),
        confirmLabel: t('reverse_confirm'),
      }}
      errorTexts={{
        negative_balance: t('reverse_negative_balance'),
        ...(target.kind === 'deposit' && target.source === 'rollover'
          ? { not_reversible: t('reverse_rollover_deposit') }
          : {}),
      }}
      receipt={({ entries: recorded, balance }) => ({
        title: t('reverse_recorded'),
        rows: lines(recorded),
        totalLabel: t('withdraw_new_balance'),
        total: typeof balance === 'number' ? money(balance) : undefined,
        foot: (
          <>
            <p>{t('reverse_done')}</p>
            <p>{entryLine(recorded)}</p>
          </>
        ),
      })}
      details={
        <>
          <section className={styles.entry} aria-labelledby={headingId}>
            <h2 id={headingId}>{t('reverse_entry_heading')}</h2>
            <div className={styles.headline}>
              <span>{tEntries(entryKindKey(target.kind))}</span>
              <Money agorot={target.amount_agorot} format={format.signedMoney} />
            </div>
            <p className={styles.details}>
              {format.date(target.effective_date)}
              {target.source ? `, ${tEntries(sourceKey(target.source))}` : ''}
              {target.note ? (
                <>
                  {', '}
                  <UserText>{target.note}</UserText>
                </>
              ) : null}
            </p>
          </section>
          <NoteField value={note} onChange={setNote} label={t('reverse_note')} />
          <p>{t('reverse_not_recalculated')}</p>
        </>
      }
    />
  );
}
