import { useId } from 'react';
import type { Terms, WithdrawalRule } from '@/lib/api';
import { amountText, parseMoney, parsePercentToBP } from '@/lib/format';
import {
  terms as termsCatalog,
  termsHintKey,
  termsLabelKey,
  useT,
  withdrawalRuleSentenceKey,
} from '@/lib/i18n';
import { Checkbox, Field, MoneyInput, PercentInput, RadioGroup, TextInput, WarningIcon } from '@/ui';
import { planTypesMessages } from './messages';
import styles from './TermsFields.module.css';
import type { TermsDraft, TermsErrorKey, TermsErrors } from './termsForm';

export type TermsFieldsProps = {
  draft: TermsDraft;
  onChange(draft: TermsDraft): void;
  errors: TermsErrors;
  /** Fields that are shown but cannot be edited. */
  disabledFields?: (keyof Terms)[];
};

const RULES: WithdrawalRule[] = ['locked', 'penalty', 'free'];

/**
 * Every field of a plan type's terms; the caller owns the draft and validates it with draftToTerms.
 * The group error "at least one source" arrives under `errors.accepts_pocket_money`.
 */
export function TermsFields({ draft, onChange, errors, disabledFields = [] }: TermsFieldsProps) {
  const t = useT(planTypesMessages);
  const tTerms = useT(termsCatalog);

  const set = <K extends keyof TermsDraft>(key: K, value: TermsDraft[K]) =>
    onChange({ ...draft, [key]: value });
  const locked = (field: keyof Terms) => disabledFields.includes(field);
  const errorOf = (field: keyof Terms): { error: string } | Record<string, never> => {
    const key: TermsErrorKey | undefined = errors[field];
    return key ? { error: t(`error_${key}`) } : {};
  };
  const label = (field: keyof Terms) => tTerms(termsLabelKey(field));
  const hint = (field: keyof Terms) => tTerms(termsHintKey(field));

  const sources = [
    'accepts_pocket_money',
    'accepts_external',
    'accepts_rollover',
  ] as const satisfies (keyof Terms)[];
  const sourcesErrorId = useId();
  // The "at least one source" error belongs to the group; it is carried by the first source's key.
  const sourcesError = errors.accepts_pocket_money;

  return (
    <div className={styles.fields}>
      <fieldset className={styles.group} aria-describedby={sourcesError ? sourcesErrorId : undefined}>
        <legend className={styles.legend}>{t('sources_legend')}</legend>
        <div className={styles.checks}>
          {sources.map((source) => (
            <Checkbox
              key={source}
              label={label(source)}
              checked={draft[source]}
              disabled={locked(source)}
              onChange={(event) => set(source, event.target.checked)}
            />
          ))}
        </div>
        {sourcesError ? (
          <div id={sourcesErrorId} role="alert" className={styles.error}>
            <WarningIcon />
            <span>{t(`error_${sourcesError}`)}</span>
          </div>
        ) : null}
      </fieldset>

      <div className={styles.grid}>
        <Field label={label('bonus_rate_bp')} hint={hint('bonus_rate_bp')} {...errorOf('bonus_rate_bp')}>
          <PercentInput
            value={parsePercentToBP(draft.bonus_rate_bp)}
            parse={parsePercentToBP}
            toText={amountText}
            onChange={(_, raw) => set('bonus_rate_bp', raw)}
            disabled={locked('bonus_rate_bp')}
          />
        </Field>
        <Field label={label('bonus_months')} hint={hint('bonus_months')} {...errorOf('bonus_months')}>
          <TextInput
            inputMode="numeric"
            autoComplete="off"
            value={draft.bonus_months}
            onChange={(event) => set('bonus_months', event.target.value)}
            disabled={locked('bonus_months')}
          />
        </Field>
        <Field label={label('base_rate_bp')} hint={hint('base_rate_bp')} {...errorOf('base_rate_bp')}>
          <PercentInput
            value={parsePercentToBP(draft.base_rate_bp)}
            parse={parsePercentToBP}
            toText={amountText}
            onChange={(_, raw) => set('base_rate_bp', raw)}
            disabled={locked('base_rate_bp')}
          />
        </Field>
        <Field label={label('term_months')} hint={hint('term_months')} {...errorOf('term_months')}>
          <TextInput
            inputMode="numeric"
            autoComplete="off"
            value={draft.term_months}
            onChange={(event) => set('term_months', event.target.value)}
            disabled={locked('term_months')}
          />
        </Field>
      </div>
      <p className={styles.note}>{t('rates_hint')}</p>

      <div className={styles.grid}>
        <div className={styles.cap}>
          <Field
            label={label('monthly_cap_agorot')}
            hint={t('hint_monthly_cap')}
            {...errorOf('monthly_cap_agorot')}
          >
            <MoneyInput
              value={parseMoney(draft.monthly_cap_agorot)}
              parse={parseMoney}
              toText={amountText}
              onChange={(_, raw) => set('monthly_cap_agorot', raw)}
              disabled={locked('monthly_cap_agorot') || draft.monthly_cap_none}
            />
          </Field>
          <Checkbox
            label={t('no_monthly_cap')}
            checked={draft.monthly_cap_none}
            disabled={locked('monthly_cap_agorot')}
            onChange={(event) =>
              onChange({ ...draft, monthly_cap_none: event.target.checked, monthly_cap_agorot: '' })
            }
          />
        </div>
        <div className={styles.cap}>
          <Field
            label={label('total_cap_agorot')}
            hint={t('hint_total_cap')}
            {...errorOf('total_cap_agorot')}
          >
            <MoneyInput
              value={parseMoney(draft.total_cap_agorot)}
              parse={parseMoney}
              toText={amountText}
              onChange={(_, raw) => set('total_cap_agorot', raw)}
              disabled={locked('total_cap_agorot') || draft.total_cap_none}
            />
          </Field>
          <Checkbox
            label={t('no_total_cap')}
            checked={draft.total_cap_none}
            disabled={locked('total_cap_agorot')}
            onChange={(event) =>
              onChange({ ...draft, total_cap_none: event.target.checked, total_cap_agorot: '' })
            }
          />
        </div>
      </div>

      <fieldset
        className={styles.group}
        disabled={locked('withdrawal_rule')}
        aria-label={label('withdrawal_rule')}
      >
        <RadioGroup
          legend={label('withdrawal_rule')}
          value={draft.withdrawal_rule}
          onChange={(value) => set('withdrawal_rule', value as WithdrawalRule)}
          options={RULES.map((rule) => ({
            value: rule,
            label: tTerms(`rule_${rule}`),
            description: tTerms(withdrawalRuleSentenceKey(rule)),
          }))}
        />
      </fieldset>
      {draft.withdrawal_rule === 'penalty' ? (
        <Field label={label('penalty_months')} hint={hint('penalty_months')} {...errorOf('penalty_months')}>
          <TextInput
            inputMode="numeric"
            autoComplete="off"
            value={draft.penalty_months}
            onChange={(event) => set('penalty_months', event.target.value)}
            disabled={locked('penalty_months')}
          />
        </Field>
      ) : null}

      <Field label={label('tax_rate_bp')} hint={hint('tax_rate_bp')} {...errorOf('tax_rate_bp')}>
        <PercentInput
          value={parsePercentToBP(draft.tax_rate_bp)}
          parse={parsePercentToBP}
          toText={amountText}
          onChange={(_, raw) => set('tax_rate_bp', raw)}
          disabled={locked('tax_rate_bp')}
        />
      </Field>

      <fieldset className={styles.group} disabled={locked('is_goal')} aria-label={t('kind_legend')}>
        <RadioGroup
          legend={t('kind_legend')}
          value={draft.is_goal ? 'goal' : 'long_term'}
          onChange={(value) => set('is_goal', value === 'goal')}
          options={[
            { value: 'goal', label: t('kind_goal'), description: t('kind_goal_description') },
            { value: 'long_term', label: t('kind_long_term'), description: t('kind_long_term_description') },
          ]}
        />
      </fieldset>
    </div>
  );
}
