import { type FormEvent, useState } from 'react';
import { useFlash } from '@/app/flash';
import { app } from '@/app/messages';
import { paths, startPath } from '@/app/paths';
import { useMe, useSession } from '@/app/session';
import { changeOwnPassword, getOwnPolicy, type Policy, type PolicyRule } from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { common, errorMessage, errors, policyRuleMessage, useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { Button, ErrorState, Field, LoadingState, Notice, Page, PasswordInput } from '@/ui';
import styles from './change-password.module.css';
import { changePasswordMessages } from './messages';
import { applicableRules, ruleIsMet } from './rules';

type Passwords = { current: string; next: string; repeat: string };

function RuleList({
  policy,
  password,
  username,
  failedRules,
}: {
  policy: Policy;
  password: string;
  username: string;
  failedRules: PolicyRule[];
}) {
  const t = useT(changePasswordMessages);
  const tErrors = useT(errors);
  return (
    <ul className={styles.rules}>
      {applicableRules(policy).map((rule) => {
        const met = ruleIsMet(rule, password, policy, username) && !failedRules.includes(rule);
        return (
          <li key={rule} className={met ? styles.met : styles.unmet}>
            <span>
              {policyRuleMessage(tErrors, rule, policy)}{' '}
              <span className="sr-only">{met ? t('rule_met') : t('rule_not_met')}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function ChangePassword() {
  const t = useT(changePasswordMessages);
  const tApp = useT(app);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const me = useMe();
  const { refresh, signOut } = useSession();
  const { show } = useFlash();
  const navigate = useNavigate();
  const forced = me.password_change_required;

  const policy = useLoad((signal) => getOwnPolicy(signal), []);
  const [values, setValues] = useState<Passwords>({ current: '', next: '', repeat: '' });
  const [submitted, setSubmitted] = useState(false);

  const save = useAction(async () => {
    await changeOwnPassword({ current_password: values.current, new_password: values.next });
    // The session now says the change is no longer required; if this lookup fails the guard recovers on the next request.
    await refresh().catch(() => undefined);
    show(tApp('password_changed'));
    navigate(startPath(me.role), { replace: true });
  });
  const leave = useAction(signOut);

  const edit = (field: keyof Passwords) => (value: string) => {
    // A new password is a new attempt: the server's verdict on the old one no longer applies.
    if (field === 'next') save.reset();
    setValues((current) => ({ ...current, [field]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!values.current || !values.next || values.next !== values.repeat) return;
    await save.run();
  };

  const failure = save.error;
  const failedRules: PolicyRule[] = failure?.code === 'password_policy_failed' ? (failure.rules ?? []) : [];

  const mismatch = values.repeat !== '' && values.repeat !== values.next;
  const repeatError = mismatch
    ? t('mismatch')
    : submitted && values.repeat === '' && values.next !== ''
      ? t('repeat_required')
      : undefined;
  const currentError =
    submitted && !values.current
      ? t('current_required')
      : failure?.code === 'invalid_credentials'
        ? t('current_wrong')
        : undefined;
  const newError =
    submitted && !values.next
      ? t('new_required')
      : failure?.code === 'password_unchanged'
        ? errorMessage(tErrors, failure)
        : undefined;
  const bannerFailure =
    failure && !['invalid_credentials', 'password_unchanged'].includes(failure.code) ? failure : leave.error;

  return (
    <Page
      title={forced ? t('title_forced') : t('title')}
      {...(forced ? {} : { back: { to: paths.account(), label: t('back') } })}
    >
      {forced ? (
        <Notice tone="info" title={t('forced_title')} className={styles.block}>
          {t('forced_body')}
        </Notice>
      ) : null}
      {policy.status === 'loading' ? <LoadingState label={tCommon('loading')} /> : null}
      {policy.status === 'error' && policy.error ? (
        <ErrorState
          title={errorMessage(tErrors, policy.error)}
          onRetry={policy.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {policy.status === 'ready' && policy.data ? (
        <form className={styles.form} onSubmit={submit} noValidate>
          <Field label={t('current')} {...(currentError ? { error: currentError } : {})}>
            <PasswordInput
              value={values.current}
              onChange={(event) => edit('current')(event.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              showLabel={tCommon('show_password')}
              hideLabel={tCommon('hide_password')}
            />
          </Field>
          <div className={styles.newPassword}>
            <Field label={t('new_password')} {...(newError ? { error: newError } : {})}>
              <PasswordInput
                value={values.next}
                onChange={(event) => edit('next')(event.target.value)}
                autoComplete="new-password"
                autoCapitalize="none"
                showLabel={tCommon('show_password')}
                hideLabel={tCommon('hide_password')}
              />
            </Field>
            <div>
              <h2 className={styles.rulesTitle}>{t('rules_title')}</h2>
              <RuleList
                policy={policy.data}
                password={values.next}
                username={me.username}
                failedRules={failedRules}
              />
            </div>
          </div>
          <Field label={t('repeat')} {...(repeatError ? { error: repeatError } : {})}>
            <PasswordInput
              value={values.repeat}
              onChange={(event) => edit('repeat')(event.target.value)}
              autoComplete="new-password"
              autoCapitalize="none"
              showLabel={tCommon('show_password')}
              hideLabel={tCommon('hide_password')}
            />
          </Field>
          {me.role === 'kid' && policy.data.require_lower ? (
            <p className={styles.hint}>{t('kid_keyboard_note')}</p>
          ) : null}
          {bannerFailure ? <Notice tone="error">{errorMessage(tErrors, bannerFailure)}</Notice> : null}
          <Button type="submit" pending={save.pending}>
            {save.pending ? t('submitting') : t('submit')}
          </Button>
        </form>
      ) : null}
      {forced ? (
        <div className={styles.signOut}>
          <Button variant="quiet" pending={leave.pending} onClick={() => void leave.run()}>
            {t('sign_out')}
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
