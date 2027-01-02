import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  type Achievement,
  type AchievementInput,
  type AchievementKind,
  createAchievement,
  type IconId,
  type StreakRule,
  updateAchievement,
} from '@/lib/api';
import { useAction, useAttemptKey } from '@/lib/async';
import { amountText, parseMoney } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { AchievementBadge, type AchievementBadgeProps } from '@/rewards';
import { Badge } from '@/rewards/icons';
import {
  Button,
  Checkbox,
  CheckIcon,
  Dialog,
  Field,
  MoneyInput,
  Notice,
  RadioGroup,
  Select,
  TextArea,
  TextInput,
} from '@/ui';
import styles from './Achievements.module.css';
import {
  type AchievementDraft,
  checkDraft,
  type DraftProblem,
  draftFrom,
  isCountKind,
  KINDS,
  parameterFor,
  previewTarget,
} from './draft';
import { type AchievementMessageKey, achievementsMessages } from './messages';

type MessageKey = AchievementMessageKey;

const ICON_TEXT = {
  sprout: 'icon_sprout',
  coins: 'icon_coins',
  'piggy-bank': 'icon_piggy_bank',
  rocket: 'icon_rocket',
  flag: 'icon_flag',
  target: 'icon_target',
  flame: 'icon_flame',
  trophy: 'icon_trophy',
  star: 'icon_star',
  medal: 'icon_medal',
  gem: 'icon_gem',
  mountain: 'icon_mountain',
  calendar: 'icon_calendar',
  lock: 'icon_lock',
  gift: 'icon_gift',
  crown: 'icon_crown',
} as const satisfies Record<IconId, MessageKey>;

const KIND_TEXT = {
  interest_total: { label: 'kind_interest_total', note: 'kind_interest_total_note' },
  balance_multiple: { label: 'kind_balance_multiple', note: 'kind_balance_multiple_note' },
  plans_held_to_end: { label: 'kind_plans_held_to_end', note: 'kind_plans_held_to_end_note' },
  goals_reached: { label: 'kind_goals_reached', note: 'kind_goals_reached_note' },
  streak_completed: { label: 'kind_streak_completed', note: 'kind_streak_completed_note' },
  challenges_completed: { label: 'kind_challenges_completed', note: 'kind_challenges_completed_note' },
  parent_awarded: { label: 'kind_parent_awarded', note: 'kind_parent_awarded_note' },
  requests_deposited: { label: 'kind_requests_deposited', note: 'kind_requests_deposited_note' },
  requests_on_time: { label: 'kind_requests_on_time', note: 'kind_requests_on_time_note' },
} as const satisfies Record<AchievementKind, { label: MessageKey; note: MessageKey }>;

const COUNT_LABEL = {
  plans_held_to_end: 'plans_count_label',
  goals_reached: 'goals_count_label',
  challenges_completed: 'challenges_count_label',
  streak_completed: 'streak_count_label',
  requests_deposited: 'requests_count_label',
} as const satisfies Record<string, MessageKey>;

type AchievementDialogProps = {
  open: boolean;
  /** The achievement being edited, or null for a new one. */
  achievement: Achievement | null;
  /** True when a kid has already earned it: the kind and its parameter are then fixed. */
  locked: boolean;
  icons: IconId[];
  streakRules: StreakRule[];
  onClose(): void;
  /** Called after a save; the screen reloads its list and says what was saved. */
  onSaved(message: string): void;
};

/** Adds or edits one achievement: name, icon, kind, its one parameter, bonus, hidden and active, with a live preview. */
export function AchievementDialog({
  open,
  achievement,
  locked,
  icons,
  streakRules,
  onClose,
  onSaved,
}: AchievementDialogProps) {
  const t = useT(achievementsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const idPrefix = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<AchievementDraft>(() => draftFrom(achievement));
  const [submitted, setSubmitted] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const { problems, input } = checkDraft(draft);
  const attemptKey = useAttemptKey(input);

  // A failed submit moves focus to the first field the server or the form marked invalid.
  useEffect(() => {
    if (focusRequest === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusRequest]);

  const save = useAction(async (input: AchievementInput) => {
    if (achievement) return updateAchievement(achievement.id, input);
    return createAchievement(input, attemptKey);
  });

  const change = (next: Partial<AchievementDraft>) => setDraft((current) => ({ ...current, ...next }));
  const problemText = (problem: DraftProblem, text: MessageKey) =>
    submitted && problems.includes(problem) ? t(text) : '';
  const parameter = parameterFor(draft.kind);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (input === null) {
      setFocusRequest((count) => count + 1);
      return;
    }
    const saved = await save.run(input);
    if (saved) onSaved(t(achievement ? 'saved_updated' : 'saved_created'));
  };

  const kindOptions = KINDS.map((kind) => ({
    value: kind,
    label: t(KIND_TEXT[kind].label),
    description: t(KIND_TEXT[kind].note),
  }));

  let parameterField: ReactNode = null;
  switch (parameter) {
    case 'amount':
      parameterField = (
        <Field label={t('amount_label')} error={problemText('amount', 'amount_error')}>
          <MoneyInput
            value={draft.amount}
            parse={parseMoney}
            toText={amountText}
            onChange={(value) => change({ amount: value })}
          />
        </Field>
      );
      break;
    case 'multiple':
      parameterField = (
        <Field
          label={t('multiple_label')}
          hint={t('multiple_hint')}
          error={problemText('multiple', 'multiple_error')}
        >
          <TextInput
            inputMode="decimal"
            value={draft.multiple}
            onChange={(event) => change({ multiple: event.target.value })}
          />
        </Field>
      );
      break;
    case 'count':
      parameterField = (
        <Field
          label={isCountKind(draft.kind) ? t(COUNT_LABEL[draft.kind]) : ''}
          error={problemText('count', 'count_error')}
        >
          <TextInput
            inputMode="numeric"
            value={draft.count}
            onChange={(event) => change({ count: event.target.value })}
          />
        </Field>
      );
      break;
    case 'count_day':
      parameterField = (
        <>
          <Field label={t('on_time_count_label')} error={problemText('count', 'count_error')}>
            <TextInput
              inputMode="numeric"
              value={draft.count}
              onChange={(event) => change({ count: event.target.value })}
            />
          </Field>
          <Field label={t('day_label')} hint={t('day_hint')} error={problemText('day', 'day_error')}>
            <TextInput
              inputMode="numeric"
              value={draft.day}
              onChange={(event) => change({ day: event.target.value })}
            />
          </Field>
        </>
      );
      break;
    case 'streak': {
      const ruleKnown = streakRules.some((rule) => String(rule.id) === draft.streakRuleId);
      const ruleOptions = streakRules.map((rule) => ({ value: String(rule.id), label: rule.name }));
      // A rule that was deleted keeps its place so the field is not blank; saving then fails on the server.
      if (draft.streakRuleId !== '' && !ruleKnown) {
        ruleOptions.push({ value: draft.streakRuleId, label: t('streak_rule_deleted') });
      }
      parameterField = (
        <>
          <Field
            label={t('streak_rule_label')}
            hint={streakRules.length === 0 ? t('no_streak_rules') : ''}
            error={problemText('streak', 'streak_rule_error')}
          >
            <Select
              value={draft.streakRuleId}
              onChange={(event) => change({ streakRuleId: event.target.value })}
              options={[{ value: '', label: t('streak_rule_choose') }, ...ruleOptions]}
            />
          </Field>
          <Field label={t('streak_count_label')} error={problemText('count', 'count_error')}>
            <TextInput
              inputMode="numeric"
              value={draft.count}
              onChange={(event) => change({ count: event.target.value })}
            />
          </Field>
        </>
      );
      break;
    }
    case 'none':
      parameterField = <p className={styles.muted}>{t('kind_no_field')}</p>;
      break;
  }

  const hiddenHintId = `${idPrefix}-hidden-hint`;
  const preview: AchievementBadgeProps['achievement'] = {
    id: achievement?.id ?? 0,
    name: draft.name,
    description: draft.description,
    icon: draft.icon,
    kind: draft.kind,
    earned: false,
    earned_on: null,
    current: 0,
    target: previewTarget(draft),
    bonus_agorot: draft.bonus ?? 0,
  };

  const conflict = achievement !== null && save.error?.code === 'conflict';
  const formId = `${idPrefix}-form`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(achievement ? 'dialog_edit' : 'dialog_create')}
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
      <form id={formId} ref={formRef} onSubmit={submit} className={styles.dialogForm} noValidate>
        {locked || conflict ? <Notice tone="warning">{t('conflict_locked')}</Notice> : null}
        {save.error && !conflict ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}

        <div className={styles.group}>
          <Field label={t('name_label')} error={problemText('name', 'name_error')}>
            <TextInput value={draft.name} onChange={(event) => change({ name: event.target.value })} />
          </Field>
          <Field label={t('description_label')}>
            <TextArea
              value={draft.description}
              maxLength={1000}
              onChange={(event) => change({ description: event.target.value })}
            />
          </Field>
        </div>

        <div className={`${styles.group} ${styles.field}`}>
          <div className={styles.legend} id={`${idPrefix}-icon-legend`}>
            {t('icon_legend')}
          </div>
          <div className={styles.iconGrid} role="radiogroup" aria-labelledby={`${idPrefix}-icon-legend`}>
            {icons.map((id) => {
              const checked = draft.icon === id;
              return (
                <label key={id} className={styles.iconChoice}>
                  <input
                    type="radio"
                    name={`${idPrefix}-icon`}
                    value={id}
                    checked={checked}
                    onChange={() => change({ icon: id })}
                    className={styles.radioInput}
                  />
                  <Badge icon={id} earned size={48} />
                  <span>{t(ICON_TEXT[id])}</span>
                  {checked ? (
                    <span className={styles.tick}>
                      <CheckIcon />
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </div>

        <div className={styles.group}>
          <fieldset disabled={locked} className={styles.plainFieldset}>
            <RadioGroup
              legend={t('kind_legend')}
              options={kindOptions}
              value={draft.kind}
              onChange={(value) => change({ kind: value as AchievementKind })}
            />
            {parameterField}
          </fieldset>
        </div>

        <div className={styles.group}>
          <Field label={t('bonus_label')} hint={t('bonus_hint')} error={problemText('bonus', 'bonus_error')}>
            <MoneyInput
              value={draft.bonus}
              parse={parseMoney}
              toText={amountText}
              onChange={(value) => change({ bonus: value })}
            />
          </Field>
        </div>

        <div className={styles.group}>
          <div>
            <Checkbox
              label={t('hidden_label')}
              checked={draft.hidden}
              aria-describedby={hiddenHintId}
              onChange={(event) => change({ hidden: event.target.checked })}
            />
            <p id={hiddenHintId} className={styles.hint}>
              {t('hidden_hint')}
            </p>
          </div>
          <Checkbox
            label={t('active_label')}
            checked={draft.active}
            onChange={(event) => change({ active: event.target.checked })}
          />
        </div>

        <div className={`${styles.group} ${styles.field}`}>
          <span className={styles.legend}>{t('preview_title')}</span>
          <div className={styles.preview}>
            <AchievementBadge achievement={preview} />
          </div>
        </div>
      </form>
    </Dialog>
  );
}
