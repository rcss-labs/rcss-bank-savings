import { type ReactNode, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { useFlash } from '@/app/flash';
import { paths } from '@/app/paths';
import { useMe, useSession } from '@/app/session';
import { listPolicies, listUsers, type Policy, type Role, type User } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  type Column,
  DataList,
  ErrorState,
  LinkButton,
  LoadingState,
  Page,
  Tag,
  UserText,
} from '@/ui';
import { AddPersonDialog, EditParentDialog, ResetPasswordDialog, StatusDialog } from './dialogs';
import { peopleMessages } from './messages';
import styles from './People.module.css';

type DialogKind = 'add' | 'edit' | 'reset' | 'status';

/**
 * One Page for every state: the page heading (which the router focuses) stays the same element while the
 * list loads, so focus is not lost when the data arrives.
 */
export default function ParentPeople() {
  const t = useT(peopleMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const me = useMe();
  const { refresh } = useSession();
  const flash = useFlash();

  const state = useLoad(async (signal) => {
    const [users, policies] = await Promise.all([listUsers(signal), listPolicies(signal)]);
    return { users, policies };
  }, []);

  const [active, setActive] = useState<DialogKind | null>(null);
  // The last person acted on stays here after a dialog closes, so the dialog keeps its content and title while closing.
  const [target, setTarget] = useState<User | null>(null);
  // Bumped on every opening: each opening mounts a fresh dialog (empty form, focus captured from the opener).
  const [openings, setOpenings] = useState(0);

  const users = state.data?.users ?? [];
  const policies = state.data?.policies ?? [];
  const parents = users.filter((user) => user.role === 'parent');
  const kids = users.filter((user) => user.role === 'kid');
  const policyFor = (role: Role) => policies.find((policy) => policy.role === role);

  const openDialog = (kind: DialogKind, user?: User) => {
    if (user) setTarget(user);
    setActive(kind);
    setOpenings((count) => count + 1);
  };
  const close = () => setActive(null);
  const finish = (message: string | null) => {
    setActive(null);
    if (message) flash.show(message);
    state.reload();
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
        <Button variant="secondary" onClick={() => openDialog('edit', user)}>
          {t('edit')}
        </Button>
        {isSelf ? (
          <LinkButton to={paths.changePassword()} variant="secondary">
            {t('change_password')}
          </LinkButton>
        ) : (
          <ResetControl user={user} policy={policyFor(user.role)} onOpen={() => openDialog('reset', user)} />
        )}
        <StatusControl user={user} isSelf={isSelf} onOpen={() => openDialog('status', user)} />
      </>
    );
  };

  const kidActions = (user: User) => (
    <>
      <ResetControl user={user} policy={policyFor(user.role)} onOpen={() => openDialog('reset', user)} />
      <StatusControl user={user} isSelf={false} onOpen={() => openDialog('status', user)} />
    </>
  );

  const resetPolicy = target ? policyFor(target.role) : undefined;

  let body: ReactNode;
  if (state.status === 'error' && state.error) {
    body = (
      <ErrorState
        title={t('title')}
        detail={errorMessage(tErrors, state.error)}
        onRetry={state.reload}
        retryLabel={tCommon('retry')}
      />
    );
  } else if (!state.data) {
    body = <LoadingState label={tCommon('loading')} />;
  } else {
    body = (
      <>
        <section className={styles.section} aria-labelledby="people-parents">
          <h2 id="people-parents">{t('parents')}</h2>
          <DataList
            caption={t('parents')}
            className={styles.list}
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
            className={styles.list}
            columns={kidColumns}
            rows={kids}
            rowKey={(user) => user.id}
            rowAction={kidActions}
            actionsHeader={t('actions')}
            headingLevel={3}
            empty={<p className={styles.empty}>{t('no_kids')}</p>}
          />
        </section>

        <AddPersonDialog
          key={`add-${openings}`}
          open={active === 'add'}
          policies={policies}
          closeLabel={t('close')}
          onClose={close}
          onAdded={() => finish(t('added'))}
        />
        {target ? (
          <EditParentDialog
            key={`edit-${openings}`}
            open={active === 'edit'}
            user={target}
            closeLabel={t('close')}
            onClose={close}
            afterSave={async () => {
              // Saving your own language must switch the screen too, so the session is reloaded.
              if (target.id === me.id) await refresh();
            }}
            onSaved={() => finish(null)}
          />
        ) : null}
        {target && resetPolicy ? (
          <ResetPasswordDialog
            key={`reset-${openings}`}
            open={active === 'reset'}
            user={target}
            policy={resetPolicy}
            closeLabel={t('close')}
            onClose={close}
            onReset={() => finish(t('reset_done', { name: isolate(target.display_name) }))}
          />
        ) : null}
        {target ? (
          <StatusDialog
            key={`status-${openings}`}
            open={active === 'status'}
            user={target}
            closeLabel={t('close')}
            onClose={close}
            onChanged={() => finish(null)}
          />
        ) : null}
      </>
    );
  }

  return (
    <Page
      title={t('title')}
      actions={state.data ? <Button onClick={() => openDialog('add')}>{t('add_person')}</Button> : undefined}
    >
      {body}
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

/** Reset password, or a disabled one with the reason when the role's password rules did not load. */
function ResetControl({ user, policy, onOpen }: { user: User; policy: Policy | undefined; onOpen(): void }) {
  const t = useT(peopleMessages);
  if (policy) {
    return (
      <Button variant="secondary" onClick={onOpen}>
        {t('reset')}
      </Button>
    );
  }
  const reasonId = `people-reset-reason-${user.id}`;
  return (
    <span className={styles.selfStatus}>
      <Button variant="secondary" disabled aria-describedby={reasonId}>
        {t('reset')}
      </Button>
      <span id={reasonId} className={styles.hint}>
        {t('reset_unavailable')}
      </span>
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
