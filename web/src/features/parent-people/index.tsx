import { useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { useMe, useSession } from '@/app/session';
import { listPolicies, listUsers, type Policy, type Role, type User } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  Button,
  type Column,
  DataList,
  ErrorState,
  LinkButton,
  LoadingState,
  Notice,
  Page,
  Tag,
  UserText,
} from '@/ui';
import { AddPersonDialog, EditParentDialog, ResetPasswordDialog, StatusDialog } from './dialogs';
import { peopleMessages } from './messages';
import styles from './People.module.css';

type OpenDialog =
  | { kind: 'add' }
  | { kind: 'edit'; user: User }
  | { kind: 'reset'; user: User }
  | { kind: 'status'; user: User };

export default function ParentPeople() {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const state = useLoad(async (signal) => {
    const [users, policies] = await Promise.all([listUsers(signal), listPolicies(signal)]);
    return { users, policies };
  }, []);

  if (state.status === 'error' && state.error) {
    return (
      <Page title={t('title')}>
        <ErrorState
          title={t('title')}
          detail={errorMessage(tErrors, state.error)}
          onRetry={state.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (!state.data) {
    return (
      <Page title={t('title')}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  return <PeopleView users={state.data.users} policies={state.data.policies} onChanged={state.reload} />;
}

type PeopleViewProps = {
  users: User[];
  policies: Policy[];
  onChanged(): void;
};

function PeopleView({ users, policies, onChanged }: PeopleViewProps) {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const me = useMe();
  const { refresh } = useSession();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parents = users.filter((user) => user.role === 'parent');
  const kids = users.filter((user) => user.role === 'kid');
  const policyFor = (role: Role) => policies.find((policy) => policy.role === role);
  const close = () => setDialog(null);

  const finish = (message: string | null) => {
    setDialog(null);
    setNotice(message);
    onChanged();
  };

  const sharedColumns: Column<User>[] = [
    { key: 'username', header: t('col_username'), cell: (user) => <bdi dir="ltr">{user.username}</bdi> },
    {
      key: 'language',
      header: t('col_language'),
      cell: (user) => tCommon(user.language === 'he' ? 'language_he' : 'language_en'),
    },
    { key: 'status', header: t('col_status'), cell: (user) => <StatusTags user={user} /> },
  ];
  const parentColumns: Column<User>[] = [
    {
      key: 'name',
      header: t('col_name'),
      primary: true,
      cell: (user) => <UserText className={styles.name}>{user.display_name}</UserText>,
    },
    ...sharedColumns,
  ];
  const kidColumns: Column<User>[] = [
    {
      key: 'name',
      header: t('col_name'),
      primary: true,
      cell: (user) => (
        <AppLink to={paths.parentKid(user.id)} className={styles.nameLink}>
          <UserText className={styles.name}>{user.display_name}</UserText>
        </AppLink>
      ),
    },
    ...sharedColumns,
  ];

  const parentActions = (user: User) => {
    const isSelf = user.id === me.id;
    return (
      <>
        <Button variant="secondary" onClick={() => setDialog({ kind: 'edit', user })}>
          {t('edit')}
        </Button>
        {isSelf ? (
          <LinkButton to={paths.changePassword()} variant="secondary">
            {t('change_password')}
          </LinkButton>
        ) : (
          <Button variant="secondary" onClick={() => setDialog({ kind: 'reset', user })}>
            {t('reset')}
          </Button>
        )}
        <StatusControl user={user} isSelf={isSelf} onOpen={() => setDialog({ kind: 'status', user })} />
      </>
    );
  };

  const kidActions = (user: User) => (
    <>
      <Button variant="secondary" onClick={() => setDialog({ kind: 'reset', user })}>
        {t('reset')}
      </Button>
      <StatusControl user={user} isSelf={false} onOpen={() => setDialog({ kind: 'status', user })} />
    </>
  );

  const resetPolicy = dialog?.kind === 'reset' ? policyFor(dialog.user.role) : undefined;

  return (
    <Page
      title={t('title')}
      actions={<Button onClick={() => setDialog({ kind: 'add' })}>{t('add_person')}</Button>}
    >
      {notice ? (
        <Notice tone="success" className={styles.notice}>
          {notice}
        </Notice>
      ) : null}

      <section className={styles.section} aria-labelledby="people-parents">
        <h2 id="people-parents">{t('parents')}</h2>
        <DataList
          caption={t('parents')}
          columns={parentColumns}
          rows={parents}
          rowKey={(user) => user.id}
          rowAction={parentActions}
          actionsHeader={t('actions')}
          headingLevel={3}
        />
      </section>

      <section className={styles.section} aria-labelledby="people-kids">
        <h2 id="people-kids">{t('kids')}</h2>
        <DataList
          caption={t('kids')}
          columns={kidColumns}
          rows={kids}
          rowKey={(user) => user.id}
          rowAction={kidActions}
          actionsHeader={t('actions')}
          headingLevel={3}
          empty={<p className={styles.empty}>{t('no_kids')}</p>}
        />
      </section>

      {dialog?.kind === 'add' ? (
        <AddPersonDialog
          open
          policies={policies}
          closeLabel={t('close')}
          onClose={close}
          onAdded={() => finish(t('added'))}
        />
      ) : null}
      {dialog?.kind === 'edit' ? (
        <EditParentDialog
          open
          user={dialog.user}
          closeLabel={t('close')}
          onClose={close}
          onSaved={async () => {
            // Saving your own language must switch the screen too, so reload the session.
            if (dialog.user.id === me.id) await refresh();
            finish(null);
          }}
        />
      ) : null}
      {dialog?.kind === 'reset' && resetPolicy ? (
        <ResetPasswordDialog
          open
          user={dialog.user}
          policy={resetPolicy}
          closeLabel={t('close')}
          onClose={close}
          onReset={() => finish(t('reset_done', { name: dialog.user.display_name }))}
        />
      ) : null}
      {dialog?.kind === 'status' ? (
        <StatusDialog
          open
          user={dialog.user}
          closeLabel={t('close')}
          onClose={close}
          onChanged={() => finish(null)}
        />
      ) : null}
    </Page>
  );
}

function StatusTags({ user }: { user: User }) {
  const t = useT(peopleMessages);
  return (
    <span className={styles.tags}>
      <Tag tone={user.active ? 'positive' : 'neutral'}>
        {user.active ? t('status_active') : t('status_deactivated')}
      </Tag>
      {user.must_change_password ? <Tag tone="warning">{t('must_choose')}</Tag> : null}
    </span>
  );
}

function StatusControl({ user, isSelf, onOpen }: { user: User; isSelf: boolean; onOpen(): void }) {
  const t = useT(peopleMessages);
  const label = user.active ? t('deactivate') : t('reactivate');
  if (!isSelf) {
    return (
      <Button variant={user.active ? 'danger' : 'secondary'} onClick={onOpen}>
        {label}
      </Button>
    );
  }
  const reasonId = `people-self-reason-${user.id}`;
  return (
    <span className={styles.selfStatus}>
      <Button variant="danger" disabled aria-describedby={reasonId}>
        {label}
      </Button>
      <span id={reasonId} className={styles.hint}>
        {t('self_deactivate')}
      </span>
    </span>
  );
}
