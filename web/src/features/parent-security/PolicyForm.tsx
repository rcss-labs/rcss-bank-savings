import { type FormEvent, useId, useState } from 'react';
import { applicableRules } from '@/features/change-password/rules';
import { type Policy, type Role, savePolicy } from '@/lib/api';
import { useAction } from '@/lib/async';
import { errorMessage, errors, policyRuleMessage, useT } from '@/lib/i18n';
import { Button, Checkbox, Field, Notice, TextInput } from '@/ui';
import { securityMessages } from './messages';
import styles from './parent-security.module.css';
import {
  draftFromPolicy,
  type NumericField,
  outOfRangeFields,
  POLICY_LIMITS,
  type PolicyDraft,
  type PolicyInput,
  parseWhole,
  policyInputFromDraft,
} from './policyDraft';

type PolicyFormProps = {
  role: Role;
  title: string;
  policy: Policy;
};

/** One role's policy: edit it, see its rules in plain words, and save every field at once. */
export function PolicyForm({ role, title, policy }: PolicyFormProps) {
  const t = useT(securityMessages);
  const tErrors = useT(errors);
  const headingId = useId();

  const [saved, setSaved] = useState<Policy>(policy);
  const [draft, setDraft] = useState<PolicyDraft>(() => draftFromPolicy(policy));
  const [attempted, setAttempted] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const save = useAction((input: PolicyInput) => savePolicy(role, input));

  const changed = JSON.stringify(draft) !== JSON.stringify(draftFromPolicy(saved));
  const invalid = outOfRangeFields(draft);
  const shownErrors = attempted ? invalid : [];

  const edit = (patch: Partial<PolicyDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setJustSaved(false);
    save.reset();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (invalid.length > 0) return;
    const next = await save.run(policyInputFromDraft(draft));
    if (!next) return;
    setSaved(next);
    setDraft(draftFromPolicy(next));
    setAttempted(false);
    setJustSaved(true);
  };

  // The rules follow the typed values; a number that is not yet valid keeps the last saved length.
  const typedLength = parseWhole(draft.min_length);
  const lengthIsValid =
    typedLength !== null &&
    typedLength >= POLICY_LIMITS.min_length.min &&
    typedLength <= POLICY_LIMITS.min_length.max;
  const rulePolicy: Policy = {
    ...saved,
    role,
    min_length: lengthIsValid ? typedLength : saved.min_length,
    require_lower: draft.require_lower,
    require_upper: draft.require_upper,
    require_digit: draft.require_digit,
    require_symbol: draft.require_symbol,
    allow_username: draft.allow_username,
  };

  const numberField = (field: NumericField, label: string, hint?: string) => {
    const limits = POLICY_LIMITS[field];
    const error = shownErrors.includes(field)
      ? t('out_of_range', { min: limits.min, max: limits.max })
      : undefined;
    return (
      <Field label={label} {...(hint ? { hint } : {})} {...(error ? { error } : {})}>
        <TextInput
          inputMode="numeric"
          autoComplete="off"
          className={styles.number}
          value={draft[field]}
          readOnly={save.pending}
          onChange={(event) => edit({ [field]: event.target.value })}
        />
      </Field>
    );
  };

  const typeBox = (
    key: 'require_lower' | 'require_upper' | 'require_digit' | 'require_symbol',
    label: string,
  ) => (
    <Checkbox
      checked={draft[key]}
      disabled={save.pending}
      label={label}
      onChange={(event) => edit({ [key]: event.target.checked })}
    />
  );

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.group}>
          {numberField('min_length', t('min_length'))}
          <fieldset className={styles.types}>
            <legend>{t('types_legend')}</legend>
            {typeBox('require_lower', t('lower'))}
            {typeBox('require_upper', t('upper'))}
            {typeBox('require_digit', t('digit'))}
            {typeBox('require_symbol', t('symbol'))}
          </fieldset>
        </div>
        <div className={styles.group}>
          <Checkbox
            checked={draft.allow_username}
            disabled={save.pending}
            label={t('allow_username')}
            onChange={(event) => edit({ allow_username: event.target.checked })}
          />
        </div>
        <div className={styles.group}>{numberField('expiry_days', t('expiry_days'), t('expiry_hint'))}</div>
        <div className={styles.group}>
          {numberField('max_failed_attempts', t('max_failed_attempts'))}
          {numberField('lock_minutes', t('lock_minutes'))}
        </div>

        <div className={styles.preview}>
          <p className={styles.rulesTitle}>{t('rules_title')}</p>
          <ul className={styles.rules} aria-label={t('rules_title')}>
            {applicableRules(rulePolicy).map((rule) => (
              <li key={rule}>{policyRuleMessage(tErrors, rule, rulePolicy)}</li>
            ))}
          </ul>
        </div>

        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        {justSaved ? <Notice tone="success">{t('saved')}</Notice> : null}
        <div>
          <Button type="submit" disabled={!changed} pending={save.pending}>
            {save.pending ? t('saving') : t('save')}
          </Button>
        </div>
      </form>
    </section>
  );
}
