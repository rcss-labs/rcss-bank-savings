import type { ReactNode } from 'react';
import { paths } from '@/app/paths';
import { Stamp } from '@/art';
import type { Entry, Plan, PlanSummary } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { moneyFormMessages } from './messages';
import { PlanFacts, planEmblem } from './PlanFacts';
import { StepFlow, type StepFlowProps } from './StepFlow';

type MoneyFlowProps<R> = Omit<StepFlowProps<R>, 'back' | 'cancelTo' | 'done' | 'aside' | 'subtitle'> & {
  /** How the line under the title names the plan. */
  about: 'about_into' | 'about_from' | 'about_in' | 'about_plan';
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  /** The balance once recorded: from the dry run, and on Done from the server's answer. */
  balanceAfter(result: R): number | null;
  preview: R | undefined;
  /** Show what is left of the plan's limits beside the fields: only a deposit counts against them. */
  limits?: boolean;
  /** Shown in the band and on the receipt. Defaults to the plan's own stamp. */
  stamp?: ReactNode;
};

/** StepFlow for a parent's money action on one plan. */
export function MoneyFlow<R>({
  plan,
  summary,
  kidName,
  balanceAfter,
  preview,
  stamp,
  limits = false,
  about,
  receipt,
  ...flow
}: MoneyFlowProps<R>) {
  const t = useT(moneyFormMessages);
  const back = { to: paths.parentPlan(plan.id), label: t('back_to_plan') };
  const stampNode = stamp ?? <Stamp emblem={planEmblem(plan)} size={56} />;
  return (
    <StepFlow<R>
      {...flow}
      back={back}
      stamp={stampNode}
      subtitle={[t(about, { plan: isolate(plan.name) }), kidName ? isolate(kidName) : '']
        .filter(Boolean)
        .join(', ')}
      cancelTo={back.to}
      done={back}
      receipt={(result) => ({ ...receipt(result), stamp: stampNode })}
      aside={(step, result) => {
        const shown = step === 'done' ? result : step === 'review' ? preview : undefined;
        return (
          <PlanFacts
            plan={plan}
            summary={summary}
            kidName={kidName}
            after={shown === undefined ? undefined : balanceAfter(shown)}
            limits={limits && step === 'details'}
          />
        );
      }}
    />
  );
}

/** "Entry 12, recorded on ...", from the entries the server answered with. */
export function useEntryLine() {
  const t = useT(moneyFormMessages);
  const format = useFormat();
  return (recorded: Entry[]) =>
    recorded[0]
      ? t('receipt_entry', {
          id: recorded.map((entry) => entry.id).join(', '),
          when: format.dateTime(recorded[0].created_at),
        })
      : null;
}
