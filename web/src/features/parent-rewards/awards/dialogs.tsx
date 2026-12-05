import { type FormEvent, type ReactNode, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { ApiError, type Award, approveAward, declineAward, listPlans, type Plan } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  DefinitionList,
  Dialog,
  ErrorState,
  Field,
  LoadingState,
  Money,
  Notice,
  Select,
  UserText,
} from '@/ui';
import styles from './Awards.module.css';
import { awardsMessages } from './messages';

type DialogBaseProps = {
  open: boolean;
  award: Award;
  kidName: string;
  closeLabel: string;
  onClose(): void;
  /** The award was decided by someone else; the screen reloads its list. */
  onDecidedElsewhere(): void;
  onDone(): void;
};

/** Runs one decision; a conflict from the server means someone else decided first, anything else is shown. */
function useDecision(decide: () => Promise<unknown>, onDone: () => void, onDecidedElsewhere: () => void) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const run = async () => {
    setPending(true);
    setFailure(null);
    try {
      await decide();
      onDone();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'award_not_waiting') {
        onDecidedElsewhere();
      } else {
        setFailure(error instanceof ApiError ? error : new ApiError(0, 'unknown', String(error)));
      }
    } finally {
      setPending(false);
    }
  };
  return { run, pending, failure };
}

type ApproveDialogProps = DialogBaseProps & { limitAgorot: number };

/** Pays a waiting award. A usable target is approved as is; otherwise a plan must be chosen first. */
export function ApproveDialog({
  open,
  award,
  kidName,
  limitAgorot,
  closeLabel,
  onClose,
  onDecidedElsewhere,
  onDone,
}: ApproveDialogProps) {
  const t = useT(awardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const plans = useLoad((signal) => listPlans(award.kid_id, signal), [award.kid_id]);
  const [planChoice, setPlanChoice] = useState(
    award.suggested_plan_id === null ? '' : String(award.suggested_plan_id),
  );
  const [planMissing, setPlanMissing] = useState(false);
  // Set when the server says the target plan is no longer active, even if the list still showed it as active.
  const [targetRejected, setTargetRejected] = useState(false);

  const allPlans: Plan[] = plans.data ?? [];
  const activePlans = allPlans.filter((plan) => plan.status === 'active');
  const targetPlan = allPlans.find((plan) => plan.id === award.target_plan_id);
  const targetInactive =
    award.target_plan_id !== null &&
    plans.status === 'ready' &&
    !activePlans.some((plan) => plan.id === award.target_plan_id);
  const needsPlan = award.target_plan_id === null || targetInactive || targetRejected;
  const noActivePlan = needsPlan && plans.status === 'ready' && activePlans.length === 0;
  const canConfirm = !needsPlan || (plans.status === 'ready' && activePlans.length > 0);

  const decision = useDecision(
    () =>
      approveAward(award.id, needsPlan ? Number(planChoice) : undefined).catch((error: unknown) => {
        if (error instanceof ApiError && error.code === 'plan_not_active') setTargetRejected(true);
        throw error;
      }),
    onDone,
    onDecidedElsewhere,
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (needsPlan && planChoice === '') {
      setPlanMissing(true);
      return;
    }
    void decision.run();
  };

  const facts: { term: string; description: ReactNode }[] = [
    { term: t('col_kid'), description: <UserText>{kidName}</UserText> },
    { term: t('col_what'), description: <UserText>{award.title}</UserText> },
    { term: t('col_bonus'), description: <Money agorot={award.bonus_agorot} format={format.money} /> },
  ];
  // The target row shows while the target may still take the bonus; a plan that is no longer active is replaced by the choice below.
  if (award.target_plan_id !== null && !targetInactive && !targetRejected) {
    const goesInto: ReactNode =
      plans.status === 'loading' ? (
        tCommon('loading')
      ) : (
        <UserText>{targetPlan?.name ?? t('approve_plan_fallback', { id: award.target_plan_id })}</UserText>
      );
    facts.push({ term: t('approve_goes_into'), description: goesInto });
  }

  let planField = null;
  if (needsPlan) {
    if (plans.status === 'loading') {
      planField = <LoadingState label={tCommon('loading')} />;
    } else if (plans.status === 'error' && plans.error) {
      planField = (
        <ErrorState
          title={t('approve_title')}
          detail={errorMessage(tErrors, plans.error)}
          onRetry={plans.reload}
          retryLabel={tCommon('retry')}
        />
      );
    } else if (noActivePlan) {
      planField = (
        <Notice tone="warning">
          <span>{t('approve_no_plans')}</span>{' '}
          <AppLink to={paths.parentOpenPlan(award.kid_id)} className={styles.inlineLink}>
            {t('open_plan')}
          </AppLink>
        </Notice>
      );
    } else if (plans.status === 'ready') {
      planField = (
        <Field
          label={t('approve_plan_label')}
          hint={t('approve_plan_helper')}
          error={planMissing ? t('approve_plan_required') : ''}
        >
          <Select
            value={planChoice}
            onChange={(event) => {
              setPlanChoice(event.target.value);
              setPlanMissing(false);
            }}
            options={[
              { value: '', label: t('approve_plan_choose') },
              ...activePlans.map((plan) => ({ value: String(plan.id), label: plan.name })),
            ]}
          />
        </Field>
      );
    }
  }

  const payNotice = needsPlan
    ? t('approve_pays_now')
    : t('approve_pays_over_limit', { limit: format.money(limitAgorot) });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('approve_title')}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="approve-award-form" pending={decision.pending} disabled={!canConfirm}>
            {t('approve_confirm')}
          </Button>
        </>
      }
    >
      <form id="approve-award-form" onSubmit={submit} className={styles.dialogForm}>
        <DefinitionList items={facts} />
        <Notice tone="info">{payNotice}</Notice>
        {planField}
        {decision.failure ? <Notice tone="error">{errorMessage(tErrors, decision.failure)}</Notice> : null}
      </form>
    </Dialog>
  );
}

type DeclineDialogProps = DialogBaseProps;

/** Declining closes a waiting award without paying; the reward it came from stays earned. */
export function DeclineDialog({
  open,
  award,
  kidName,
  closeLabel,
  onClose,
  onDecidedElsewhere,
  onDone,
}: DeclineDialogProps) {
  const t = useT(awardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const decision = useDecision(() => declineAward(award.id), onDone, onDecidedElsewhere);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('decline_title')}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" pending={decision.pending} onClick={() => void decision.run()}>
            {t('decline_confirm')}
          </Button>
        </>
      }
    >
      <p>
        {t('decline_text', {
          amount: format.money(award.bonus_agorot),
          title: isolate(award.title),
          kid: isolate(kidName),
        })}
      </p>
      <p className={styles.muted}>{t('decline_undo')}</p>
      {decision.failure ? <Notice tone="error">{errorMessage(tErrors, decision.failure)}</Notice> : null}
    </Dialog>
  );
}
