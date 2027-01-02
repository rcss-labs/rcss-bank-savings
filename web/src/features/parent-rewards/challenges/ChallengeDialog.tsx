import { type FormEvent, useState } from 'react';
import {
  type Challenge,
  type ChallengeInput,
  type ChallengeKind,
  createChallenge,
  type Plan,
  type User,
  updateChallenge,
} from '@/lib/api';
import { useAction, useAttemptKey } from '@/lib/async';
import { amountText, formatMonthName, parseMoney } from '@/lib/format';
import { common, errorMessage, errors, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  Checkbox,
  DateInput,
  Dialog,
  Field,
  MoneyInput,
  Notice,
  RadioGroup,
  Select,
  TextArea,
  TextInput,
} from '@/ui';
import { MAX_NAME_LENGTH } from '../limits';
import styles from './Challenges.module.css';
import { fullMonths, KIND_FIELDS, KINDS, todayIso } from './kinds';
import { challengesMessages } from './messages';

const MAX_DESCRIPTION_LENGTH = 500;
/** The server's message when a requests_every_month period holds no full calendar month. */
const PERIOD_REFUSED_MESSAGE = 'the period must include at least one full calendar month';

type PlanFieldKey = 'conditionPlan' | 'bonusPlan';

type ChallengeDialogProps = {
  open: boolean;
  /** The challenge being edited, or null for a new one. */
  challenge: Challenge | null;
  kids: User[];
  plans: Plan[];
  onClose(): void;
  onSaved(): void;
};

/** Adds or edits one challenge: the common fields, then only what the chosen kind takes. */
export function ChallengeDialog({ open, challenge, kids, plans, onClose, onSaved }: ChallengeDialogProps) {
  const t = useT(challengesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const { lang } = useLanguage();

  const [name, setName] = useState(challenge?.name ?? '');
  const [description, setDescription] = useState(challenge?.description ?? '');
  const [everyone, setEveryone] = useState(challenge?.applies_to_all ?? true);
  const [chosen, setChosen] = useState<number[]>(challenge?.kid_ids ?? []);
  const [startsOn, setStartsOn] = useState(challenge?.starts_on ?? '');
  const [endsOn, setEndsOn] = useState(challenge?.ends_on ?? '');
  const [kind, setKind] = useState<ChallengeKind>(challenge?.kind ?? 'deposit_total');
  const [amount, setAmount] = useState<number | null>(challenge?.amount_agorot ?? null);
  const [source, setSource] = useState<string>(challenge?.source ?? '');
  const [conditionPlan, setConditionPlan] = useState(String(challenge?.condition_plan_id ?? ''));
  const [bonus, setBonus] = useState<number | null>(challenge?.bonus_agorot ?? null);
  const [bonusPlan, setBonusPlan] = useState(String(challenge?.bonus_plan_id ?? ''));
  const [day, setDay] = useState(challenge?.day_of_month == null ? '' : String(challenge.day_of_month));
  const [active, setActive] = useState(challenge?.active ?? true);
  const [submitted, setSubmitted] = useState(false);
  const attemptKey = useAttemptKey({
    name,
    description,
    everyone,
    chosen,
    startsOn,
    endsOn,
    kind,
    amount,
    source,
    conditionPlan,
    bonus,
    bonusPlan,
    day,
    active,
  });

  const save = useAction((input: ChallengeInput) =>
    challenge ? updateChallenge(challenge.id, input) : createChallenge(input, attemptKey),
  );

  const kidNameOf = (id: number) => kids.find((kid) => kid.id === id)?.display_name ?? String(id);
  const planById = (id: string) => plans.find((plan) => String(plan.id) === id);
  const fields = KIND_FIELDS[kind];
  const soleKid = !everyone && chosen.length === 1 ? (chosen[0] ?? null) : null;

  /** Changes who the challenge is for; a plan that is not the one chosen kid's is dropped. */
  const changeWho = (nextEveryone: boolean, nextChosen: number[]) => {
    setEveryone(nextEveryone);
    setChosen(nextChosen);
    const owner = !nextEveryone && nextChosen.length === 1 ? nextChosen[0] : null;
    const belongs = (id: string) => id === '' || planById(id)?.kid_id === owner;
    if (!belongs(conditionPlan)) setConditionPlan('');
    if (!belongs(bonusPlan)) setBonusPlan('');
  };

  /** A condition plan the new kind cannot use (no plan, or not a goal plan) is dropped. */
  const changeKind = (next: ChallengeKind) => {
    setKind(next);
    const picked = planById(conditionPlan);
    const nextFields = KIND_FIELDS[next];
    const usable =
      picked !== undefined &&
      nextFields.plan !== 'none' &&
      (next !== 'goal_reached' || (picked.is_goal && picked.goal_amount_agorot !== null));
    if (!usable) setConditionPlan('');
  };

  /** Choosing a plan limits the challenge to that plan's kid, and drops the other plan if it is another kid's. */
  const choosePlan = (field: PlanFieldKey, value: string) => {
    (field === 'conditionPlan' ? setConditionPlan : setBonusPlan)(value);
    const picked = planById(value);
    if (!picked) return;
    setEveryone(false);
    setChosen([picked.kid_id]);
    const other = field === 'conditionPlan' ? bonusPlan : conditionPlan;
    if (planById(other)?.kid_id !== picked.kid_id)
      (field === 'conditionPlan' ? setBonusPlan : setConditionPlan)('');
  };

  const planOptions = (current: string, goalOnly: boolean) => {
    const offered = plans.filter((plan) => {
      const kidOk = soleKid === null || plan.kid_id === soleKid;
      const ownerActive = kids.find((kid) => kid.id === plan.kid_id)?.active ?? false;
      const usable =
        plan.status === 'active' &&
        ownerActive &&
        (!goalOnly || (plan.is_goal && plan.goal_amount_agorot !== null));
      return (kidOk && usable) || String(plan.id) === current;
    });
    return offered.map((plan) => {
      const plain = isolate(plan.name);
      const label =
        plan.status !== 'active'
          ? t('plan_closed', { plan: plain })
          : soleKid === null
            ? t('plan_with_kid', { plan: plain, kid: isolate(kidNameOf(plan.kid_id)) })
            : plain;
      return { value: String(plan.id), label };
    });
  };

  const today = todayIso();
  const endChanged = !challenge || endsOn !== challenge.ends_on;
  let endsError = '';
  if (submitted && endsOn === '') endsError = t('date_required');
  else if (submitted && startsOn !== '' && endsOn < startsOn) endsError = t('ends_before_start');
  else if (submitted && endChanged && endsOn < today) endsError = t('ends_in_past');
  const months = fields.day && startsOn !== '' && endsOn !== '' ? fullMonths(startsOn, endsOn) : [];
  const periodOrdered = startsOn !== '' && endsOn !== '' && endsOn >= startsOn;
  const noFullMonth = fields.day && periodOrdered && months.length === 0;
  // The server also refuses a period with no full month; its invalid_input is shown on the dates.
  const periodRefused =
    fields.day && save.error?.code === 'invalid_input' && save.error.message === PERIOD_REFUSED_MESSAGE;
  if (endsError === '' && ((submitted && noFullMonth) || periodRefused)) endsError = t('no_full_month');
  const dayNumber = /^\d+$/.test(day.trim()) ? Number(day.trim()) : 0;
  const dayValid = dayNumber >= 1 && dayNumber <= 28;
  const dayError = submitted && fields.day && !dayValid ? t('day_error') : '';
  const startsError = submitted && startsOn === '' ? t('date_required') : '';
  const nameError = submitted && (name.trim() === '' || name.length > MAX_NAME_LENGTH) ? t('name_error') : '';
  const kidsError = submitted && !everyone && chosen.length === 0 ? t('kids_error') : '';
  const amountError = submitted && fields.amount && (amount === null || amount <= 0) ? t('amount_error') : '';
  const goalError =
    submitted && fields.plan === 'required' && conditionPlan === '' ? t('plan_goal_required') : '';
  const bonusError = submitted && bonus === null ? t('bonus_error') : '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const invalid =
      nameError !== '' ||
      name.trim() === '' ||
      name.length > MAX_NAME_LENGTH ||
      (!everyone && chosen.length === 0) ||
      startsOn === '' ||
      endsOn === '' ||
      endsOn < startsOn ||
      (endChanged && endsOn < today) ||
      (fields.amount && (amount === null || amount <= 0)) ||
      (fields.day && (!dayValid || noFullMonth)) ||
      (fields.plan === 'required' && conditionPlan === '') ||
      bonus === null;
    if (invalid || bonus === null) return;
    const kidScopeUnchanged =
      challenge !== null &&
      everyone === challenge.applies_to_all &&
      (everyone ||
        (chosen.length === challenge.kid_ids.length && chosen.every((id) => challenge.kid_ids.includes(id))));
    const saved = await save.run({
      name: name.trim(),
      description,
      applies_to_all: everyone,
      kid_ids: everyone ? [] : chosen,
      starts_on: startsOn,
      ends_on: endsOn,
      kind,
      amount_agorot: fields.amount ? amount : null,
      source: fields.source && (source === 'pocket_money' || source === 'external') ? source : null,
      condition_plan_id: fields.plan !== 'none' && conditionPlan !== '' ? Number(conditionPlan) : null,
      day_of_month: fields.day ? dayNumber : null,
      bonus_agorot: bonus,
      // With no bonus the plan field is hidden; keep the stored plan so the terms do not look changed,
      // but only while the kids are the same: the stored plan belongs to the old kid scope.
      bonus_plan_id:
        bonus === 0
          ? kidScopeUnchanged
            ? (challenge?.bonus_plan_id ?? null)
            : null
          : bonusPlan !== ''
            ? Number(bonusPlan)
            : null,
      active,
    });
    if (saved) onSaved();
  };

  const toggleKid = (kidId: number, on: boolean) =>
    changeWho(false, on ? [...chosen, kidId] : chosen.filter((id) => id !== kidId));

  const shownKids = kids.filter((kid) => kid.active || challenge?.kid_ids.includes(kid.id));
  const planLabelKey = {
    deposit_total: 'plan_label_deposit_total',
    no_withdrawals: 'plan_label_no_withdrawals',
    balance_at_least: 'plan_label_balance_at_least',
    goal_reached: 'plan_label_goal_reached',
    parent_decides: 'plan_label_goal_reached',
    requests_every_month: 'plan_label_goal_reached',
  } as const;
  const kindText = {
    deposit_total: ['kind_deposit_total', 'kind_deposit_total_text'],
    no_withdrawals: ['kind_no_withdrawals', 'kind_no_withdrawals_text'],
    goal_reached: ['kind_goal_reached', 'kind_goal_reached_text'],
    balance_at_least: ['kind_balance_at_least', 'kind_balance_at_least_text'],
    parent_decides: ['kind_parent_decides', 'kind_parent_decides_text'],
    requests_every_month: ['kind_requests_every_month', 'kind_requests_every_month_text'],
  } as const;

  const formId = 'challenge-form';
  const conflictOnEdit = challenge !== null && save.error?.code === 'conflict';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={challenge ? t('dialog_edit_title') : t('dialog_new_title')}
      closeLabel={t('close')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form={formId} pending={save.pending}>
            {tCommon('save')}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.group}>
          <Field label={t('field_name')} error={nameError}>
            <TextInput
              value={name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label={t('field_description')}>
            <TextArea
              value={description}
              maxLength={MAX_DESCRIPTION_LENGTH}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </div>
        <div className={styles.group}>
          <RadioGroup
            legend={t('who_legend')}
            value={everyone ? 'all' : 'chosen'}
            onChange={(value) => changeWho(value === 'all', value === 'all' ? [] : chosen)}
            options={[
              { value: 'all', label: t('who_all_option') },
              { value: 'chosen', label: t('who_chosen_option'), description: t('who_plan_hint') },
            ]}
          />
          {everyone ? null : (
            <fieldset className={styles.kidList}>
              <legend>{t('kids_legend')}</legend>
              {shownKids.map((kid) => (
                <Checkbox
                  key={kid.id}
                  label={kid.active ? kid.display_name : t('kid_inactive', { name: kid.display_name })}
                  checked={chosen.includes(kid.id)}
                  onChange={(event) => toggleKid(kid.id, event.target.checked)}
                />
              ))}
              {kidsError ? <Notice tone="error">{kidsError}</Notice> : null}
            </fieldset>
          )}
        </div>
        <div className={styles.group}>
          <div className={styles.dateRow}>
            <Field label={t('field_starts')} error={startsError}>
              <DateInput
                value={startsOn}
                onChange={(value) => {
                  setStartsOn(value);
                  save.reset();
                }}
              />
            </Field>
            <Field label={t('field_ends')} hint={t('ends_hint')} error={endsError}>
              <DateInput
                value={endsOn}
                {...(startsOn ? { min: startsOn } : {})}
                onChange={(value) => {
                  setEndsOn(value);
                  save.reset();
                }}
              />
            </Field>
          </div>
          {fields.day && periodOrdered && months.length > 0 ? (
            <Notice tone="info">
              {t('months_count', {
                months: months.map((month) => formatMonthName(month, lang, true)).join(', '),
              })}
            </Notice>
          ) : null}
        </div>
        <div className={styles.group}>
          <RadioGroup
            legend={t('kind_legend')}
            value={kind}
            onChange={(value) => changeKind(value as ChallengeKind)}
            options={KINDS.map((option) => ({
              value: option,
              label: t(kindText[option][0]),
              description: t(kindText[option][1]),
            }))}
          />
          {fields.amount ? (
            <Field label={t('field_amount')} error={amountError}>
              <MoneyInput value={amount} parse={parseMoney} toText={amountText} onChange={setAmount} />
            </Field>
          ) : null}
          {fields.day ? (
            <Field label={t('field_day')} error={dayError}>
              <TextInput inputMode="numeric" value={day} onChange={(event) => setDay(event.target.value)} />
            </Field>
          ) : null}
          {fields.source ? (
            <Field label={t('field_source')}>
              <Select
                value={source}
                onChange={(event) => setSource(event.target.value)}
                options={[
                  { value: '', label: t('source_any') },
                  { value: 'pocket_money', label: t('source_pocket') },
                  { value: 'external', label: t('source_external') },
                ]}
              />
            </Field>
          ) : null}
          {fields.plan === 'none' ? null : (
            <Field
              label={t(planLabelKey[kind])}
              hint={fields.plan === 'required' ? t('plan_goal_hint') : ''}
              error={goalError}
            >
              <Select
                value={conditionPlan}
                onChange={(event) => choosePlan('conditionPlan', event.target.value)}
                options={[
                  { value: '', label: fields.plan === 'required' ? t('plan_choose') : t('plan_none') },
                  ...planOptions(conditionPlan, kind === 'goal_reached'),
                ]}
              />
            </Field>
          )}
        </div>
        <div className={styles.group}>
          <Field label={t('field_bonus')} hint={t('bonus_hint')} error={bonusError}>
            <MoneyInput value={bonus} parse={parseMoney} toText={amountText} onChange={setBonus} />
          </Field>
          {bonus === 0 ? null : (
            <Field label={t('field_bonus_plan')} hint={t('bonus_plan_hint')}>
              <Select
                value={bonusPlan}
                onChange={(event) => choosePlan('bonusPlan', event.target.value)}
                options={[{ value: '', label: t('plan_none') }, ...planOptions(bonusPlan, false)]}
              />
            </Field>
          )}
        </div>
        <div className={styles.group}>
          <Checkbox
            label={t('field_active')}
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
        </div>
        {conflictOnEdit ? <Notice tone="error">{t('locked_terms')}</Notice> : null}
        {save.error && !conflictOnEdit && !periodRefused ? (
          <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
