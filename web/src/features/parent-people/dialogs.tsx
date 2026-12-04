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
import { common, errorMessage, errors, policyRuleMessage, useT } from '@/lib/i18n';
import { Button, Dialog, Field, Notice, Select, TextInput } from '@/ui';
import { peopleMessages } from './messages';
import styles from './People.module.css';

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
        {applicableRules(policy).map((rule) => (
          <li key={rule}>
            <span>{policyRuleMessage(tErrors, rule, policy)}</span>
            {failed.includes(rule) ? <span className={styles.unmet}> {t('rule_not_met')}</span> : null}
          </li>
        ))}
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

export function AddPersonDialog({ open, closeLabel, onClose, policies, onAdded }: AddPersonDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [role, setRole] = useState<Role>('kid');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const create = useAction(async () => {
    await createUser({ role, username, display_name: displayName, password });
    return true;
  });

  const failure = create.error;
  const usernameTaken = failure?.code === 'username_taken';
  const policy = policies.find((candidate) => candidate.role === role);

  const changeRole = (next: Role) => {
    setRole(next);
    create.reset();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await create.run()) onAdded();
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
        <Field
          label={t('username')}
          hint={t('username_hint')}
          error={usernameTaken && failure ? errorMessage(tErrors, failure) : ''}
        >
          <TextInput
            value={username}
            autoComplete="off"
            dir="ltr"
            onChange={(event) => setUsername(event.target.value)}
          />
        </Field>
        <Field label={t('display_name')}>
          <TextInput value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </Field>
        <Field label={t('temporary_password')} hint={t('temporary_password_note')}>
          <TextInput
            value={password}
            autoComplete="off"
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
  onSaved(): void;
};

export function EditParentDialog({ open, closeLabel, onClose, user, onSaved }: EditParentDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [language, setLanguage] = useState<Lang>(user.language);
  const save = useAction(async () => {
    await updateUser(user.id, { display_name: displayName, language });
    return true;
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save.run()) onSaved();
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
        <Field label={t('display_name')}>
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
  const reset = useAction(async () => {
    await resetPassword(user.id, password);
    return true;
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await reset.run()) onReset();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('reset_title', { name: user.display_name })}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="people-reset-form" pending={reset.pending}>
            {t('reset_submit')}
          </Button>
        </>
      }
    >
      <form id="people-reset-form" className={styles.form} onSubmit={submit}>
        {reset.error ? <Notice tone="error">{errorMessage(tErrors, reset.error)}</Notice> : null}
        <Field label={t('temporary_password')} hint={t('reset_note')}>
          <TextInput
            value={password}
            autoComplete="off"
            dir="ltr"
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <RulesList policy={policy} failed={failedRulesOf(reset.error)} />
      </form>
    </Dialog>
  );
}

type StatusDialogProps = DialogBaseProps & {
  user: User;
  onChanged(): void;
};

export function StatusDialog({ open, closeLabel, onClose, user, onChanged }: StatusDialogProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const change = useAction(async () => {
    await updateUser(user.id, { active: !user.active });
    return true;
  });

  const confirm = async () => {
    if (await change.run()) onChanged();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        user.active
          ? t('deactivate_title', { name: user.display_name })
          : t('reactivate_title', { name: user.display_name })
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
      <p>{user.active ? t('deactivate_body') : t('reactivate_body')}</p>
      {change.error ? <Notice tone="error">{errorMessage(tErrors, change.error)}</Notice> : null}
    </Dialog>
  );
}
