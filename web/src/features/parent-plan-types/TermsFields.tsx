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
};

const RULES: WithdrawalRule[] = ['locked', 'penalty', 'free'];

/**
 * Every field of a plan type's terms; the caller owns the draft and validates it with draftToTerms.
 * The group error "at least one source" arrives under `errors.accepts_pocket_money`.
 */
export function TermsFields({ draft, onChange, errors }: TermsFieldsProps) {
  const t = useT(planTypesMessages);
  const tTerms = useT(termsCatalog);

  const set = <K extends keyof TermsDraft>(key: K, value: TermsDraft[K]) =>
    onChange({ ...draft, [key]: value });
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
      <div className={styles.section}>
        <fieldset className={styles.group} aria-describedby={sourcesError ? sourcesErrorId : undefined}>
          <legend className={styles.legend}>{t('sources_legend')}</legend>
          <div className={styles.checks}>
            {sources.map((source) => (
              <Checkbox
                key={source}
                label={label(source)}
                checked={draft[source]}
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
      </div>

      <div className={styles.section}>
        <div className={styles.grid}>
          <Field label={label('bonus_rate_bp')} hint={hint('bonus_rate_bp')} {...errorOf('bonus_rate_bp')}>
            <PercentInput
              value={parsePercentToBP(draft.bonus_rate_bp)}
              parse={parsePercentToBP}
              toText={amountText}
              onChange={(_, raw) => set('bonus_rate_bp', raw)}
            />
          </Field>
          <Field label={label('bonus_months')} hint={hint('bonus_months')} {...errorOf('bonus_months')}>
            <TextInput
              inputMode="numeric"
              autoComplete="off"
              value={draft.bonus_months}
              onChange={(event) => set('bonus_months', event.target.value)}
            />
          </Field>
          <Field label={label('base_rate_bp')} hint={hint('base_rate_bp')} {...errorOf('base_rate_bp')}>
            <PercentInput
              value={parsePercentToBP(draft.base_rate_bp)}
              parse={parsePercentToBP}
              toText={amountText}
              onChange={(_, raw) => set('base_rate_bp', raw)}
            />
          </Field>
          <Field label={label('term_months')} hint={hint('term_months')} {...errorOf('term_months')}>
            <TextInput
              inputMode="numeric"
              autoComplete="off"
              value={draft.term_months}
              onChange={(event) => set('term_months', event.target.value)}
            />
          </Field>
        </div>
        <p className={styles.note}>{t('rates_hint')}</p>
      </div>

      <div className={styles.section}>
        <div className={styles.grid}>
          <div className={styles.cap}>
            <Field
              label={label('monthly_cap_agorot')}
              hint={t('hint_monthly_cap')}
              {...errorOf('monthly_cap_agorot')}
            >
              {/* The key remounts the input when the box changes, so typed text cannot survive a tick. */}
              <MoneyInput
                key={String(draft.monthly_cap_none)}
                value={parseMoney(draft.monthly_cap_agorot)}
                parse={parseMoney}
                toText={amountText}
                onChange={(_, raw) => set('monthly_cap_agorot', raw)}
                disabled={draft.monthly_cap_none}
              />
            </Field>
            <Checkbox
              label={t('no_monthly_cap')}
              checked={draft.monthly_cap_none}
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
              {/* The key remounts the input when the box changes, so typed text cannot survive a tick. */}
              <MoneyInput
                key={String(draft.total_cap_none)}
                value={parseMoney(draft.total_cap_agorot)}
                parse={parseMoney}
                toText={amountText}
                onChange={(_, raw) => set('total_cap_agorot', raw)}
                disabled={draft.total_cap_none}
              />
            </Field>
            <Checkbox
              label={t('no_total_cap')}
              checked={draft.total_cap_none}
              onChange={(event) =>
                onChange({ ...draft, total_cap_none: event.target.checked, total_cap_agorot: '' })
              }
            />
          </div>
        </div>
      </div>

      <div className={styles.section}>
        <fieldset className={styles.group} aria-label={label('withdrawal_rule')}>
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
          <div className={styles.grid}>
            <Field
              label={label('penalty_months')}
              hint={hint('penalty_months')}
              {...errorOf('penalty_months')}
            >
              <TextInput
                inputMode="numeric"
                autoComplete="off"
                value={draft.penalty_months}
                onChange={(event) => set('penalty_months', event.target.value)}
              />
            </Field>
          </div>
        ) : null}
      </div>

      <div className={styles.section}>
        <div className={styles.grid}>
          <Field label={label('tax_rate_bp')} hint={hint('tax_rate_bp')} {...errorOf('tax_rate_bp')}>
            <PercentInput
              value={parsePercentToBP(draft.tax_rate_bp)}
              parse={parsePercentToBP}
              toText={amountText}
              onChange={(_, raw) => set('tax_rate_bp', raw)}
            />
          </Field>
        </div>
      </div>

      <div className={styles.section}>
        <fieldset className={styles.group} aria-label={t('kind_legend')}>
          <RadioGroup
            legend={t('kind_legend')}
            value={draft.is_goal ? 'goal' : 'long_term'}
            onChange={(value) => set('is_goal', value === 'goal')}
            options={[
              { value: 'goal', label: t('kind_goal'), description: t('kind_goal_description') },
              {
                value: 'long_term',
                label: t('kind_long_term'),
                description: t('kind_long_term_description'),
              },
            ]}
          />
        </fieldset>
      </div>
    </div>
  );
}
