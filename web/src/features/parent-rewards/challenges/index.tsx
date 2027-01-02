import { Fragment, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import {
  type Challenge,
  deleteChallenge,
  getRewardSettings,
  listChallenges,
  listPlans,
  listUsers,
  type Plan,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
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
import { ChallengeDialog } from './ChallengeDialog';
import styles from './Challenges.module.css';
import { daysBetween, todayIso } from './kinds';
import { MarkDoneDialog } from './MarkDoneDialog';
import { challengesMessages } from './messages';
import { passedShare } from './timeline';

type Opened = { kind: 'edit' | 'delete' | 'mark'; challenge: Challenge | null };

/** The Challenges tab: goals for a period, who they are for, and what each one pays. */
export default function ChallengesTab() {
  const t = useT(challengesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const state = useLoad(async (signal) => {
    const [challenges, users, settings, allPlans] = await Promise.all([
      listChallenges(signal),
      listUsers(signal),
      getRewardSettings(signal),
      listPlans(undefined, signal),
    ]);
    const kids = users.filter((user) => user.role === 'kid');
    const kidIds = new Set(kids.map((kid) => kid.id));
    // Only plans of kids in the list, as the per-kid requests used to return.
    const plans = allPlans.filter((plan) => kidIds.has(plan.kid_id));
    return { challenges, kids, settings, plans };
  }, []);

  const [opened, setOpened] = useState<Opened | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Bumped on every opening, so each opening mounts a fresh dialog (empty form, focus returns to the opener).
  const [openings, setOpenings] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const remove = useAction(async (id: number) => {
    await deleteChallenge(id);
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

  const { challenges, kids, settings, plans } = state.data;
  const today = todayIso();
  const planOf = (id: number): Plan | undefined => plans.find((plan) => plan.id === id);
  const planName = (id: number) => isolate(planOf(id)?.name ?? `#${id}`);

  const open = (kind: Opened['kind'], challenge: Challenge | null) => {
    setOpened({ kind, challenge });
    setDialogOpen(true);
    setOpenings((count) => count + 1);
    setFlash(null);
    remove.reset();
  };
  const close = () => setDialogOpen(false);
  const saved = () => {
    setDialogOpen(false);
    setFlash(t('saved'));
    state.reload();
  };
  const confirmDelete = async (challenge: Challenge) => {
    if (await remove.run(challenge.id)) {
      setDialogOpen(false);
      setFlash(t('deleted'));
      state.reload();
    }
  };

  const who = (challenge: Challenge) => {
    if (challenge.applies_to_all) return t('who_all');
    return challenge.kid_ids.map((id, index) => (
      <Fragment key={id}>
        {index > 0 ? ', ' : null}
        <UserText>{kids.find((kid) => kid.id === id)?.display_name ?? String(id)}</UserText>
      </Fragment>
    ));
  };

  const condition = (challenge: Challenge): string => {
    const amount = format.money(challenge.amount_agorot ?? 0);
    const plan = challenge.condition_plan_id === null ? null : planName(challenge.condition_plan_id);
    switch (challenge.kind) {
      case 'deposit_total': {
        const sourceKey = { pocket_money: 'pocket', external: 'external' } as const;
        const key =
          `cond_deposit_${challenge.source === null ? 'any' : sourceKey[challenge.source]}` as const;
        return plan === null ? t(key, { amount }) : t(`${key}_plan`, { amount, plan });
      }
      case 'no_withdrawals':
        return plan === null ? t('cond_no_withdrawals') : t('cond_no_withdrawals_plan', { plan });
      case 'goal_reached':
        return t('cond_goal_reached', { plan: plan ?? '' });
      case 'balance_at_least':
        return plan === null ? t('cond_balance', { amount }) : t('cond_balance_plan', { amount, plan });
      case 'parent_decides':
        return t('cond_parent_decides');
      case 'requests_every_month':
        return t('cond_requests_every_month', { day: challenge.day_of_month ?? 0 });
    }
  };

  const status = (challenge: Challenge): string => {
    if (!challenge.active) return t('status_off');
    if (challenge.ends_on < today) return t('status_ended');
    if (challenge.starts_on > today) return t('status_upcoming');
    // The kid's days_left includes the end date.
    const left = daysBetween(today, challenge.ends_on) + 1;
    return left === 1 ? t('status_last_day') : t('status_running', { count: left });
  };

  /** Why Mark done cannot be used on this challenge right now, or null when it can. */
  const markUnavailable = (challenge: Challenge): string | null => {
    if (!settings.bank.challenges) return t('mark_off_bank');
    if (!challenge.active) return t('mark_off_challenge');
    if (challenge.starts_on > today)
      return t('mark_not_started', { date: format.date(challenge.starts_on, 'short') });
    return null;
  };

  const columns: Column<Challenge>[] = [
    {
      key: 'name',
      header: t('col_name'),
      primary: true,
      cell: (challenge) => <UserText className={styles.name}>{challenge.name}</UserText>,
    },
    { key: 'who', header: t('col_who'), cell: (row) => <span className={styles.who}>{who(row)}</span> },
    {
      key: 'dates',
      header: t('col_dates'),
      cell: (challenge) => (
        <span className={styles.stack}>
          <span>
            {t('dates_range', {
              start: format.date(challenge.starts_on, 'short'),
              end: format.date(challenge.ends_on, 'short'),
            })}
          </span>
          <Timeline challenge={challenge} today={today} />
          <Tag tone={challenge.active && challenge.ends_on >= today ? 'positive' : 'neutral'}>
            {status(challenge)}
          </Tag>
        </span>
      ),
    },
    {
      key: 'condition',
      header: t('col_condition'),
      cell: (challenge) => <span className={styles.condition}>{condition(challenge)}</span>,
    },
    {
      key: 'bonus',
      header: t('col_bonus'),
      cell: (challenge) => (
        <span className={styles.stack}>
          {challenge.bonus_agorot === 0 ? (
            <span>{t('bonus_none')}</span>
          ) : (
            <Money agorot={challenge.bonus_agorot} format={format.money} />
          )}
          {challenge.bonus_plan_id === null || challenge.bonus_agorot === 0 ? null : (
            <span className={styles.muted}>
              {t('bonus_into', { plan: planName(challenge.bonus_plan_id) })}
            </span>
          )}
        </span>
      ),
    },
  ];

  const rowActions = (challenge: Challenge) => {
    const reason = challenge.kind === 'parent_decides' ? markUnavailable(challenge) : null;
    const reasonId = `mark-reason-${challenge.id}`;
    return (
      <>
        {challenge.kind === 'parent_decides' ? (
          <span className={styles.stack}>
            <Button
              disabled={reason !== null}
              {...(reason === null ? {} : { 'aria-describedby': reasonId })}
              onClick={() => open('mark', challenge)}
            >
              {t('action_mark_done')}
            </Button>
            {reason === null ? null : (
              <span id={reasonId} className={styles.reason}>
                {reason}
              </span>
            )}
          </span>
        ) : null}
        <Button variant="secondary" onClick={() => open('edit', challenge)}>
          {t('action_edit')}
        </Button>
        <Button variant="secondary" onClick={() => open('delete', challenge)}>
          {t('action_delete')}
        </Button>
      </>
    );
  };

  const target = opened?.challenge ?? null;
  return (
    <div className={styles.sections}>
      <section className={styles.section} aria-labelledby="challenges-heading">
        <div className={styles.headingRow}>
          <h2 id="challenges-heading" className={styles.heading}>
            {t('title')}
          </h2>
          <Button onClick={() => open('edit', null)}>{t('new_challenge')}</Button>
        </div>
        {settings.bank.challenges ? null : (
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
          rows={challenges}
          rowKey={(challenge) => challenge.id}
          rowAction={rowActions}
          actionsHeader={t('col_actions')}
          headingLevel={3}
          tableFrom={1200}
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

      {opened?.kind === 'edit' ? (
        <ChallengeDialog
          key={`edit-${openings}`}
          open={dialogOpen}
          challenge={target}
          kids={kids}
          plans={plans}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
      {opened?.kind === 'mark' && target ? (
        <MarkDoneDialog
          key={`mark-${openings}`}
          open={dialogOpen}
          challenge={target}
          kids={kids}
          settings={settings}
          onClose={close}
        />
      ) : null}
      {opened?.kind === 'delete' && target ? (
        <Dialog
          key={`delete-${openings}`}
          open={dialogOpen}
          onClose={close}
          title={t('delete_title', { name: isolate(target.name) })}
          closeLabel={t('close')}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                {tCommon('cancel')}
              </Button>
              <Button variant="danger" pending={remove.pending} onClick={() => void confirmDelete(target)}>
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

/** How far a challenge has run. Decoration only: the dates and the status say it in words. */
function Timeline({ challenge, today }: { challenge: Challenge; today: string }) {
  const started = challenge.starts_on <= today;
  const running = challenge.active && challenge.ends_on >= today;
  const share = running ? passedShare(challenge, today) : 1;
  const percent = `${share * 100}%`;
  return (
    <span className={styles.track} aria-hidden="true">
      <span className={running ? styles.fill : styles.settled} style={{ inlineSize: percent }} />
      {running && started ? <span className={styles.mark} style={{ insetInlineStart: percent }} /> : null}
    </span>
  );
}
