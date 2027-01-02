import { Fragment, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import {
  deleteStreakRule,
  getRewardSettings,
  listStreakRules,
  listUsers,
  type StreakRule,
  type User,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { StreakMarks } from '@/rewards';
import {
  Button,
  type Column,
  DataList,
  Dialog,
  ErrorState,
  LoadingState,
  Money,
  Notice,
  Tag,
  UserText,
} from '@/ui';
import { streakRulesMessages } from './messages';
import { RuleDialog } from './RuleDialog';
import styles from './StreakRules.module.css';

/** Longer rules would draw a wall of squares. */
const MAX_MARKS = 6;

type Editing = { rule: StreakRule | null };

/** The Streak rules tab: what pays a bonus for several months of saving, and who it covers. */
export default function StreakRulesTab() {
  const t = useT(streakRulesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const state = useLoad(async (signal) => {
    const [rules, users, settings] = await Promise.all([
      listStreakRules(signal),
      listUsers(signal),
      getRewardSettings(signal),
    ]);
    return { rules, users, settings };
  }, []);

  const [editing, setEditing] = useState<Editing | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState<StreakRule | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Bumped on every opening, so each opening mounts a fresh form (focus returns to the opener).
  const [openings, setOpenings] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const remove = useAction(async (id: number) => {
    await deleteStreakRule(id);
    return true;
  });

  if (state.status === 'error' && state.error) {
    return (
      <ErrorState
        title={t('load_error')}
        detail={errorMessage(tErrors, state.error)}
        onRetry={state.reload}
        retryLabel={tCommon('retry')}
      />
    );
  }
  if (!state.data) return <LoadingState label={tCommon('loading')} />;

  const { rules, users, settings } = state.data;
  const kids = users.filter((user) => user.role === 'kid');
  const kidOf = (id: number): User | undefined => kids.find((kid) => kid.id === id);

  const openEditor = (rule: StreakRule | null) => {
    setEditing({ rule });
    setEditOpen(true);
    setOpenings((count) => count + 1);
    setFlash(null);
  };
  const openDelete = (rule: StreakRule) => {
    setDeleting(rule);
    setDeleteOpen(true);
    setOpenings((count) => count + 1);
    setFlash(null);
    remove.reset();
  };
  const saved = () => {
    setEditOpen(false);
    setFlash(t('saved'));
    state.reload();
  };
  const confirmDelete = async () => {
    if (!deleting) return;
    if (await remove.run(deleting.id)) {
      setDeleteOpen(false);
      setFlash(t('deleted'));
      state.reload();
    }
  };

  const who = (rule: StreakRule) => {
    if (rule.applies_to_all) return t('who_all');
    return rule.kid_ids.map((id, index) => (
      <Fragment key={id}>
        {index > 0 ? ', ' : null}
        <UserText>{kidOf(id)?.display_name ?? String(id)}</UserText>
      </Fragment>
    ));
  };

  const belowMinimumText = (rule: StreakRule) =>
    t('below_minimum', {
      count: rule.below_minimum_kid_ids.length,
      kids: rule.below_minimum_kid_ids.map((id) => isolate(kidOf(id)?.display_name ?? String(id))).join(', '),
    });

  const columns: Column<StreakRule>[] = [
    {
      key: 'name',
      header: t('col_name'),
      primary: true,
      cell: (rule) => (
        <div className={styles.stack}>
          <UserText className={styles.name}>{rule.name}</UserText>
          {/* A picture of the rule; the sentence in its own column carries the months. */}
          {rule.months <= MAX_MARKS ? (
            <div className={styles.marks} aria-hidden="true">
              <StreakMarks months={rule.months} run={0} />
            </div>
          ) : null}
        </div>
      ),
    },
    { key: 'who', header: t('col_who'), cell: (row) => <span className={styles.who}>{who(row)}</span> },
    {
      key: 'rule',
      header: t('col_rule'),
      cell: (rule) =>
        t('rule_sentence', { amount: format.money(rule.amount_agorot), months: format.months(rule.months) }),
    },
    {
      key: 'bonus',
      header: t('col_bonus'),
      cell: (rule) => (
        <span className={styles.stack}>
          {rule.bonus_agorot === 0 ? (
            <span>{t('bonus_none')}</span>
          ) : (
            <span className={styles.figure}>
              <Money agorot={rule.bonus_agorot} format={format.money} />
            </span>
          )}
          <span className={styles.muted}>{rule.repeats ? t('repeats_yes') : t('repeats_no')}</span>
        </span>
      ),
    },
    {
      key: 'status',
      header: t('col_status'),
      cell: (rule) => (
        <span className={styles.stack}>
          {rule.active ? <Tag tone="positive">{t('status_active')}</Tag> : <Tag>{t('status_off')}</Tag>}
          {rule.below_minimum_kid_ids.length > 0 ? <Tag tone="warning">{belowMinimumText(rule)}</Tag> : null}
        </span>
      ),
    },
  ];

  return (
    <div className={styles.sections}>
      <section className={styles.section} aria-labelledby="streak-rules-heading">
        <div className={styles.headingRow}>
          <h2 id="streak-rules-heading" className={styles.heading}>
            {t('title')}
          </h2>
          <Button onClick={() => openEditor(null)}>{t('new_rule')}</Button>
        </div>
        <p className={styles.muted}>{t('intro')}</p>
        {settings.bank.streaks ? null : (
          <Notice tone="warning" title={t('off_title')}>
            <span>{t('off_text')}</span>{' '}
            <AppLink to={paths.parentRewards('settings')} className={styles.link}>
              {t('off_link')}
            </AppLink>
          </Notice>
        )}
        {flash ? <Notice tone="success">{flash}</Notice> : null}
        <DataList
          caption={t('title')}
          columns={columns}
          rows={rules}
          rowKey={(rule) => rule.id}
          rowAction={(rule) => (
            <>
              <Button variant="secondary" onClick={() => openEditor(rule)}>
                {t('action_edit')}
              </Button>
              <Button variant="secondary" onClick={() => openDelete(rule)}>
                {t('action_delete')}
              </Button>
            </>
          )}
          actionsHeader={t('col_actions')}
          headingLevel={3}
          empty={
            <div className={styles.stack}>
              <p>
                <strong>{t('empty_title')}</strong>
              </p>
              <p className={styles.muted}>{t('empty_text')}</p>
            </div>
          }
        />
      </section>

      {editing ? (
        <RuleDialog
          key={`edit-${openings}`}
          open={editOpen}
          rule={editing.rule}
          kids={kids}
          onClose={() => setEditOpen(false)}
          onSaved={saved}
        />
      ) : null}
      {deleting ? (
        <Dialog
          key={`delete-${openings}`}
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          title={t('delete_title', { name: isolate(deleting.name) })}
          closeLabel={t('close')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                {tCommon('cancel')}
              </Button>
              <Button variant="danger" pending={remove.pending} onClick={() => void confirmDelete()}>
                {t('delete_confirm')}
              </Button>
            </>
          }
        >
          <p>{t('delete_text')}</p>
          {remove.error ? <Notice tone="error">{errorMessage(tErrors, remove.error)}</Notice> : null}
        </Dialog>
      ) : null}
    </div>
  );
}
