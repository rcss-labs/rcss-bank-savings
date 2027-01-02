import { type FormEvent, useState } from 'react';
import {
  ApiError,
  createStreakRule,
  listUsers,
  type StreakRule,
  type StreakRuleInput,
  type User,
  updateStreakRule,
} from '@/lib/api';
import { useAction, useAttemptKey } from '@/lib/async';
import { amountText, parseMoney, useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Checkbox, Dialog, Field, MoneyInput, Notice, RadioGroup, TextInput } from '@/ui';
import { MAX_NAME_LENGTH } from '../limits';
import { streakRulesMessages } from './messages';
import styles from './StreakRules.module.css';

const MIN_MONTHS = 1;
const MAX_MONTHS = 36;

type RuleDialogProps = {
  open: boolean;
  /** The rule being edited, or null for a new one. */
  rule: StreakRule | null;
  kids: User[];
  onClose(): void;
  onSaved(): void;
};

/** A whole number of months from 1 to 36, or null for anything else. */
function parseMonths(raw: string): number | null {
  if (!/^\d{1,2}$/.test(raw.trim())) return null;
  const months = Number(raw.trim());
  return months >= MIN_MONTHS && months <= MAX_MONTHS ? months : null;
}

/** Adds or edits one streak rule. The amount must beat the monthly minimum of every kid the rule covers. */
export function RuleDialog({ open, rule, kids: initialKids, onClose, onSaved }: RuleDialogProps) {
  const t = useT(streakRulesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();

  // Refreshed after the server refuses an amount, so the message names the minimums as they are now.
  const [kids, setKids] = useState(initialKids);
  const [name, setName] = useState(rule?.name ?? '');
  const [everyone, setEveryone] = useState(rule?.applies_to_all ?? true);
  const [chosen, setChosen] = useState<number[]>(rule?.kid_ids ?? []);
  const [amount, setAmount] = useState<number | null>(rule?.amount_agorot ?? null);
  const [monthsText, setMonthsText] = useState(rule ? String(rule.months) : '');
  const [bonus, setBonus] = useState<number | null>(rule?.bonus_agorot ?? null);
  const [repeats, setRepeats] = useState(rule?.repeats ?? false);
  const [active, setActive] = useState(rule?.active ?? true);
  const [submitted, setSubmitted] = useState(false);
  const attemptKey = useAttemptKey({ name, everyone, chosen, amount, monthsText, bonus, repeats, active });

  const save = useAction(async (input: StreakRuleInput) => {
    try {
      return await (rule ? updateStreakRule(rule.id, input) : createStreakRule(input, attemptKey));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'streak_amount_too_low') {
        // Show the refusal with current minimums; if they cannot be fetched the generic message stands.
        await listUsers()
          .then((users) => setKids(users.filter((user) => user.role === 'kid')))
          .catch(() => undefined);
      }
      throw error;
    }
  });

  const activeKids = kids.filter((kid) => kid.active);
  const covered = everyone ? activeKids : activeKids.filter((kid) => chosen.includes(kid.id));
  const highestMinimum = covered.reduce((highest, kid) => Math.max(highest, kid.min_saving_agorot), 0);
  const limitingNames = (agorot: number, among: User[]) =>
    among
      .filter((kid) => kid.min_saving_agorot === agorot)
      .map((kid) => isolate(kid.display_name))
      .join(', ');
  const limitingCount = covered.filter((kid) => kid.min_saving_agorot === highestMinimum).length;
  const minimumSentence = (key: 'amount_hint' | 'amount_low') =>
    t(key, {
      count: limitingCount,
      min: format.money(highestMinimum),
      kids: limitingNames(highestMinimum, covered),
    });

  const months = parseMonths(monthsText);
  const restarts =
    rule !== null &&
    ((amount !== null && amount !== rule.amount_agorot) ||
      (months !== null && months !== rule.months) ||
      active !== rule.active);
  // The server checks the minimum only for a new rule or when the amount or the covered kids change,
  // so a flagged rule can still be renamed or switched off.
  const sameKids =
    rule !== null &&
    everyone === rule.applies_to_all &&
    (everyone || (chosen.length === rule.kid_ids.length && chosen.every((id) => rule.kid_ids.includes(id))));
  const minimumApplies = rule === null || amount !== rule.amount_agorot || !sameKids;

  const refusedAmount = save.error?.code === 'streak_amount_too_low';
  const belowMinimum = minimumApplies && amount !== null && highestMinimum > 0 && amount <= highestMinimum;
  let amountError = '';
  if (submitted && (amount === null || amount <= 0)) amountError = t('amount_required');
  else if (belowMinimum && (submitted || refusedAmount)) amountError = minimumSentence('amount_low');
  else if (refusedAmount && save.error) amountError = errorMessage(tErrors, save.error);

  const nameError = submitted && (name.trim() === '' || name.length > MAX_NAME_LENGTH) ? t('name_error') : '';
  const kidsError = submitted && !everyone && chosen.length === 0 ? t('kids_error') : '';
  const monthsError = submitted && months === null ? t('months_error') : '';
  const bonusError = submitted && bonus === null ? t('bonus_error') : '';

  const toggleKid = (kidId: number, on: boolean) =>
    setChosen((current) => (on ? [...current, kidId] : current.filter((id) => id !== kidId)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const invalid =
      name.trim() === '' ||
      name.length > MAX_NAME_LENGTH ||
      (!everyone && chosen.length === 0) ||
      amount === null ||
      amount <= 0 ||
      belowMinimum ||
      months === null ||
      bonus === null;
    if (invalid) return;
    // Either every kid, or an explicit list: never a list on a rule that applies to all.
    const saved = await save.run({
      name: name.trim(),
      applies_to_all: everyone,
      kid_ids: everyone ? [] : chosen,
      amount_agorot: amount,
      months,
      bonus_agorot: bonus,
      repeats,
      active,
    });
    if (saved) onSaved();
  };

  const formId = 'streak-rule-form';
  const shownKids = kids.filter((kid) => kid.active || rule?.kid_ids.includes(kid.id));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={rule ? t('dialog_edit_title') : t('dialog_new_title')}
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
        </div>
        <div className={styles.group}>
          <RadioGroup
            legend={t('who_legend')}
            value={everyone ? 'all' : 'chosen'}
            onChange={(value) => setEveryone(value === 'all')}
            options={[
              { value: 'all', label: t('who_all_option') },
              { value: 'chosen', label: t('who_chosen_option'), description: t('kids_hint') },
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
          <div className={styles.pair}>
            <Field
              label={t('field_amount')}
              hint={highestMinimum > 0 ? minimumSentence('amount_hint') : t('amount_hint_zero')}
              error={amountError}
            >
              <MoneyInput
                value={amount}
                parse={parseMoney}
                toText={amountText}
                onChange={(value) => {
                  setAmount(value);
                  save.reset();
                }}
              />
            </Field>
            <Field label={t('field_months')} hint={t('months_hint')} error={monthsError}>
              <TextInput
                inputMode="numeric"
                value={monthsText}
                onChange={(event) => setMonthsText(event.target.value)}
              />
            </Field>
          </div>
          {restarts ? <Notice tone="warning">{t('restart_warning')}</Notice> : null}
        </div>
        <div className={styles.group}>
          <Field label={t('field_bonus')} hint={t('bonus_hint')} error={bonusError}>
            <MoneyInput value={bonus} parse={parseMoney} toText={amountText} onChange={setBonus} />
          </Field>
          <div>
            <Checkbox
              label={t('field_repeats')}
              checked={repeats}
              onChange={(event) => setRepeats(event.target.checked)}
            />
            <p className={styles.muted}>{t('repeats_hint')}</p>
          </div>
        </div>
        <div className={styles.group}>
          <Checkbox
            label={t('field_active')}
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
        </div>
        {save.error && !refusedAmount ? (
          <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
