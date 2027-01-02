import { type FormEvent, useState } from 'react';
import { applicableRules } from '@/features/change-password/rules';
import {
  createUser,
  type Lang,
  type Policy,
  type PolicyRule,
  type Role,
  resetPassword,
  type User,
  updateUser,
} from '@/lib/api';
import { useAction } from '@/lib/async';
import { common, errorMessage, errors, policyRuleMessage, type Translator, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, CloseIcon, Dialog, Field, Notice, Select, TextInput } from '@/ui';
import { peopleMessages } from './messages';
import styles from './People.module.css';

type PeopleKey = keyof typeof peopleMessages.en;

/** The limits the API enforces; checked here first so a mistake is shown on its field. */
const USERNAME_MAX = 64;
const DISPLAY_NAME_MAX = 100;

/** Length after trimming, in characters (code points), as the server counts it. */
function characterCount(value: string): number {
  return [...value.trim()].length;
}

/** The message for a name that is empty or too long, or '' when it is fine. */
function nameError(value: string, max: number, t: Translator<PeopleKey>): string {
  const length = characterCount(value);
  if (length === 0) return t('field_required');
  if (length > max) return t('field_too_long', { max });
  return '';
}

type DialogBaseProps = {
  open: boolean;
  closeLabel: string;
  onClose(): void;
};

/** The rules of one policy, in plain words; the ones the server refused are marked. */
function RulesList({ policy, failed }: { policy: Policy; failed: PolicyRule[] }) {
  const t = useT(peopleMessages);
  const tErrors = useT(errors);
  return (
    <div className={styles.rules}>
      <p className={styles.rulesTitle}>{t('rules_title')}</p>
      <ul>
        {applicableRules(policy).map((rule) => {
          const unmet = failed.includes(rule);
          return (
            <li key={rule} className={unmet ? styles.unmet : undefined}>
              {unmet ? <CloseIcon /> : <span className={styles.dot} aria-hidden="true" />}
              <span>
                {policyRuleMessage(tErrors, rule, policy)}
                {unmet ? <span className="sr-only"> {t('rule_not_met')}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function failedRulesOf(error: { code: string; rules?: PolicyRule[] } | undefined): PolicyRule[] {
  return error?.code === 'password_policy_failed' ? (error.rules ?? []) : [];
}

type AddPersonDialogProps = DialogBaseProps & {
  policies: Policy[];
  onAdded(): void;
};

type NewPerson = { role: Role; username: string; display_name: string; password: string };

export function AddPersonDialog({ open, closeLabel, onClose, policies, onAdded }: AddPersonDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [role, setRole] = useState<Role>('kid');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  // A typed password does not outlive the dialog, however it was closed.
  if (!open && password !== '') setPassword('');
  const [clientErrors, setClientErrors] = useState({ username: '', displayName: '' });
  const create = useAction(async (person: NewPerson) => {
    await createUser(person);
    return true;
  });

  const failure = create.error;
  const usernameTaken = failure?.code === 'username_taken';
  const usernameMessage =
    clientErrors.username || (usernameTaken && failure ? errorMessage(tErrors, failure) : '');
  const policy = policies.find((candidate) => candidate.role === role);

  const changeRole = (next: Role) => {
    setRole(next);
    create.reset();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = {
      username: nameError(username, USERNAME_MAX, t),
      displayName: nameError(displayName, DISPLAY_NAME_MAX, t),
    };
    setClientErrors(next);
    if (next.username || next.displayName) return;
    if (await create.run({ role, username: username.trim(), display_name: displayName.trim(), password })) {
      onAdded();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('add_person')}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="people-add-form" pending={create.pending}>
            {t('add_submit')}
          </Button>
        </>
      }
    >
      <form id="people-add-form" className={styles.form} onSubmit={submit}>
        {failure && !usernameTaken ? <Notice tone="error">{errorMessage(tErrors, failure)}</Notice> : null}
        <Field label={t('role')}>
          <Select
            value={role}
            onChange={(event) => changeRole(event.target.value as Role)}
            options={[
              { value: 'kid', label: t('role_kid') },
              { value: 'parent', label: t('role_parent') },
            ]}
          />
        </Field>
        <Field label={t('username')} hint={t('username_hint')} error={usernameMessage}>
          <TextInput
            value={username}
            autoComplete="off"
            dir="ltr"
            onChange={(event) => setUsername(event.target.value)}
          />
        </Field>
        <Field label={t('display_name')} error={clientErrors.displayName}>
          <TextInput value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </Field>
        <Field label={t('temporary_password')} hint={t('temporary_password_note')}>
          <TextInput
            value={password}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {policy ? <RulesList policy={policy} failed={failedRulesOf(failure)} /> : null}
      </form>
    </Dialog>
  );
}

type EditParentDialogProps = DialogBaseProps & {
  user: User;
  /** Runs after the save succeeds (refreshes the session when the signed-in parent saved their own row). */
  afterSave(): Promise<void>;
  onSaved(): void;
};

export function EditParentDialog({
  open,
  closeLabel,
  onClose,
  user,
  afterSave,
  onSaved,
}: EditParentDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [language, setLanguage] = useState<Lang>(user.language);
  const [nameMessage, setNameMessage] = useState('');
  const save = useAction(async (input: { display_name: string; language: Lang }) => {
    await updateUser(user.id, input);
    await afterSave();
    return true;
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = nameError(displayName, DISPLAY_NAME_MAX, t);
    setNameMessage(problem);
    if (problem) return;
    if (await save.run({ display_name: displayName.trim(), language })) onSaved();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('edit_title')}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="people-edit-form" pending={save.pending}>
            {tCommon('save')}
          </Button>
        </>
      }
    >
      <form id="people-edit-form" className={styles.form} onSubmit={submit}>
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        <Field label={t('display_name')} error={nameMessage}>
          <TextInput value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </Field>
        <Field label={t('col_language')}>
          <Select
            value={language}
            onChange={(event) => setLanguage(event.target.value as Lang)}
            options={[
              { value: 'he', label: tCommon('language_he') },
              { value: 'en', label: tCommon('language_en') },
            ]}
          />
        </Field>
      </form>
    </Dialog>
  );
}

type ResetPasswordDialogProps = DialogBaseProps & {
  user: User;
  policy: Policy;
  onReset(): void;
};

export function ResetPasswordDialog({
  open,
  closeLabel,
  onClose,
  user,
  policy,
  onReset,
}: ResetPasswordDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [password, setPassword] = useState('');
  if (!open && password !== '') setPassword('');
  const [submitted, setSubmitted] = useState(false);
  const missing = submitted && password === '';
  const reset = useAction(async (temporary: string) => {
    await resetPassword(user.id, temporary);
    return true;
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (password === '') return;
    if (await reset.run(password)) onReset();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('reset_title', { name: isolate(user.display_name) })}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="people-reset-form" variant="danger" pending={reset.pending}>
            {t('reset_submit')}
          </Button>
        </>
      }
    >
      <form id="people-reset-form" className={styles.form} onSubmit={submit} noValidate>
        {reset.error ? <Notice tone="error">{errorMessage(tErrors, reset.error)}</Notice> : null}
        <Field
          label={t('reset_field')}
          hint={t('reset_note')}
          {...(missing ? { error: t('reset_required') } : {})}
        >
          <TextInput
            value={password}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            onChange={(event) => {
              reset.reset();
              setPassword(event.target.value);
            }}
          />
        </Field>
        <RulesList policy={policy} failed={failedRulesOf(reset.error)} />
        {policy.require_lower ? <p className={styles.note}>{t('reset_keyboard_note')}</p> : null}
      </form>
    </Dialog>
  );
}

type StatusDialogProps = DialogBaseProps & {
  user: User;
  /** Gets the account as the server saved it. */
  onChanged(saved: User): void;
};

export function StatusDialog({ open, closeLabel, onClose, user, onChanged }: StatusDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const change = useAction(() => updateUser(user.id, { active: !user.active }));

  const confirm = async () => {
    const saved = await change.run();
    if (saved) onChanged(saved);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        user.active
          ? t('deactivate_title', { name: isolate(user.display_name) })
          : t('reactivate_title', { name: isolate(user.display_name) })
      }
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant={user.active ? 'danger' : 'primary'}
            pending={change.pending}
            onClick={() => void confirm()}
          >
            {user.active ? t('deactivate') : t('reactivate')}
          </Button>
        </>
      }
    >
      <p>
        {user.active
          ? t(user.role === 'kid' ? 'deactivate_body_kid' : 'deactivate_body', {
              name: isolate(user.display_name),
            })
          : t('reactivate_body')}
      </p>
      {change.error ? <Notice tone="error">{errorMessage(tErrors, change.error)}</Notice> : null}
    </Dialog>
  );
}
