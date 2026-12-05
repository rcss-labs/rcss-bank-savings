import { useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import {
  type Achievement,
  getRewardSettings,
  type IconId,
  listAchievements,
  listIcons,
  listStreakRules,
  listUsers,
  type RewardSettings,
  type StreakRule,
  type User,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { RewardIcon } from '@/rewards';
import { Button, type Column, DataList, ErrorState, LoadingState, Money, Notice, Tag, UserText } from '@/ui';
import { AchievementDialog } from './AchievementDialog';
import styles from './Achievements.module.css';
import { conditionText } from './condition';
import { AwardDialog, DeleteDialog } from './dialogs';
import { achievementsMessages } from './messages';

type Flash = { tone: 'success' | 'warning'; text: string };
type OpenDialog =
  | { kind: 'edit'; achievement: Achievement | null }
  | { kind: 'award'; achievement: Achievement }
  | { kind: 'delete'; achievement: Achievement };

type Loaded = {
  achievements: Achievement[];
  users: User[];
  settings: RewardSettings;
  streakRules: StreakRule[];
  icons: IconId[];
};

/** The Achievements tab: the list of achievements, and add, edit, award and delete in dialogs. */
export default function AchievementsTab() {
  const t = useT(achievementsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const state = useLoad(async (signal): Promise<Loaded> => {
    const [achievements, users, settings, streakRules, icons] = await Promise.all([
      listAchievements(signal),
      listUsers(signal),
      getRewardSettings(signal),
      listStreakRules(signal),
      listIcons(signal),
    ]);
    return { achievements, users, settings, streakRules, icons };
  }, []);

  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Bumped on every opening, so each opening mounts a fresh dialog with its own state.
  const [openings, setOpenings] = useState(0);
  const [flash, setFlash] = useState<Flash | null>(null);

  if (state.status === 'error' && state.error) {
    return (
      <ErrorState
        title={t('title')}
        detail={errorMessage(tErrors, state.error)}
        onRetry={state.reload}
        retryLabel={tCommon('retry')}
      />
    );
  }
  if (!state.data) return <LoadingState label={tCommon('loading')} />;

  const { achievements, users, settings, streakRules, icons } = state.data;
  const kids = users.filter((user) => user.role === 'kid');
  const featureOff = !settings.bank.achievements;

  const open = (next: OpenDialog) => {
    setDialog(next);
    setDialogOpen(true);
    setOpenings((count) => count + 1);
    setFlash(null);
  };
  const close = () => setDialogOpen(false);
  const finish = (text: string) => {
    setDialogOpen(false);
    setFlash({ tone: 'success', text });
    state.reload();
  };

  // The server refuses an award when the feature is off, or when the achievement is switched off.
  const awardUnavailable = (achievement: Achievement): string | null => {
    if (featureOff) return t('unavailable_bank');
    if (!achievement.active) return t('unavailable_inactive');
    return null;
  };

  const columns: Column<Achievement>[] = [
    {
      key: 'name',
      header: t('col_achievement'),
      primary: true,
      cell: (achievement) => (
        <span className={styles.nameCell}>
          <RewardIcon id={achievement.icon} />
          <UserText>{achievement.name}</UserText>
        </span>
      ),
    },
    {
      key: 'condition',
      header: t('col_condition'),
      cell: (achievement) => <span>{conditionText(achievement, streakRules, t, format)}</span>,
    },
    {
      key: 'bonus',
      header: t('col_bonus'),
      align: 'end',
      cell: (achievement) =>
        achievement.bonus_agorot > 0 ? (
          <Money agorot={achievement.bonus_agorot} format={format.money} />
        ) : (
          <span className={styles.muted}>{t('bonus_none')}</span>
        ),
    },
    {
      key: 'kids',
      header: t('col_kids_see'),
      cell: (achievement) =>
        achievement.hidden ? (
          <Tag>
            <RewardIcon id="lock" />
            {t('kids_hidden')}
          </Tag>
        ) : (
          <span>{t('kids_visible')}</span>
        ),
    },
    {
      key: 'status',
      header: t('col_status'),
      cell: (achievement) =>
        achievement.active ? <Tag tone="positive">{t('status_active')}</Tag> : <Tag>{t('status_off')}</Tag>,
    },
  ];

  const rowActions = (achievement: Achievement) => {
    const reason = achievement.kind === 'parent_awarded' ? awardUnavailable(achievement) : null;
    return (
      <div className={styles.rowActions}>
        {achievement.kind === 'parent_awarded' ? (
          <>
            <Button disabled={reason !== null} onClick={() => open({ kind: 'award', achievement })}>
              {t('action_award')}
            </Button>
            {reason ? <span className={styles.reason}>{reason}</span> : null}
          </>
        ) : null}
        <Button variant="secondary" onClick={() => open({ kind: 'edit', achievement })}>
          {t('action_edit')}
        </Button>
        <Button variant="danger" onClick={() => open({ kind: 'delete', achievement })}>
          {t('action_delete')}
        </Button>
      </div>
    );
  };

  return (
    <section className={styles.section} aria-labelledby="achievements-heading">
      <div className={styles.heading}>
        <h2 id="achievements-heading">{t('title')}</h2>
        <Button onClick={() => open({ kind: 'edit', achievement: null })}>{t('new_achievement')}</Button>
      </div>
      <p className={styles.muted}>{t('section_intro')}</p>
      {featureOff ? (
        <Notice tone="warning" title={t('feature_off_title')}>
          {t('feature_off_text')}{' '}
          <AppLink to={paths.parentRewards('settings')} className={styles.inlineLink}>
            {t('go_to_settings')}
          </AppLink>
        </Notice>
      ) : null}
      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}
      <DataList
        caption={t('table_caption')}
        columns={columns}
        rows={achievements}
        rowKey={(achievement) => achievement.id}
        rowAction={rowActions}
        actionsHeader={t('col_actions')}
        headingLevel={3}
        empty={<p className={styles.muted}>{t('empty')}</p>}
      />

      {dialog?.kind === 'edit' ? (
        <AchievementDialog
          key={`edit-${openings}`}
          open={dialogOpen}
          achievement={dialog.achievement}
          icons={icons}
          streakRules={streakRules}
          onClose={close}
          onSaved={finish}
        />
      ) : null}
      {dialog?.kind === 'award' ? (
        <AwardDialog
          key={`award-${openings}`}
          open={dialogOpen}
          achievement={dialog.achievement}
          kids={kids}
          unavailable={awardUnavailable(dialog.achievement)}
          closeLabel={t('close')}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <DeleteDialog
          key={`delete-${openings}`}
          open={dialogOpen}
          achievement={dialog.achievement}
          closeLabel={t('close')}
          onClose={close}
          onDeleted={() => finish(t('saved_deleted'))}
        />
      ) : null}
    </section>
  );
}
