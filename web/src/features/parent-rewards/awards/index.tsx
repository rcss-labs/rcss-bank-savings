import { type ReactNode, useState } from 'react';
import { Monogram } from '@/art';
import { type Award, getRewardSettings, listAwards, listUsers } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  Button,
  type Column,
  DataList,
  ErrorState,
  Field,
  LoadingState,
  Money,
  Notice,
  Select,
  Tag,
  UserText,
} from '@/ui';
import styles from './Awards.module.css';
import { ApproveDialog, DeclineDialog } from './dialogs';
import { awardsMessages } from './messages';

type Decision = { kind: 'approve' | 'decline'; award: Award };
type Flash = { tone: 'success' | 'warning'; text: string };

/** The Waiting bonuses tab: what waits for a parent, and every award in History. */
export default function AwardsTab({ onChanged }: { onChanged(): void }) {
  const t = useT(awardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const state = useLoad(async (signal) => {
    const [awards, users, settings] = await Promise.all([
      listAwards({}, signal),
      listUsers(signal),
      getRewardSettings(signal),
    ]);
    return { awards, users, settings };
  }, []);

  const [decision, setDecision] = useState<Decision | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Bumped on every opening, so each opening mounts a fresh dialog (empty choices, focus from the opener).
  const [openings, setOpenings] = useState(0);
  const [notice, setNotice] = useState<Flash | null>(null);
  const [kidFilter, setKidFilter] = useState('');

  if (state.status === 'error' && state.error) {
    return (
      <ErrorState
        title={t('waiting_title')}
        detail={errorMessage(tErrors, state.error)}
        onRetry={state.reload}
        retryLabel={tCommon('retry')}
      />
    );
  }
  if (!state.data) return <LoadingState label={tCommon('loading')} />;

  const { awards, users, settings } = state.data;
  const userOf = (kidId: number) => users.find((user) => user.id === kidId);
  const nameOf = (kidId: number) => userOf(kidId)?.display_name ?? '';
  const limitOf = (kidId: number) =>
    settings.kids.find((kid) => kid.kid_id === kidId)?.monthly_bonus_limit_agorot ?? 0;
  const kids = users.filter((user) => user.role === 'kid');
  // Only the server's waiting awards need a decision; a due award is being paid and is not waiting.
  const waiting = awards.filter((award) => award.status === 'waiting');
  const history = awards.filter((award) => kidFilter === '' || award.kid_id === Number(kidFilter));

  const openDecision = (kind: Decision['kind'], award: Award) => {
    setDecision({ kind, award });
    setDialogOpen(true);
    setOpenings((count) => count + 1);
    setNotice(null);
  };
  const close = () => setDialogOpen(false);
  const finish = (text: string) => {
    setDialogOpen(false);
    setNotice({ tone: 'success', text });
    state.reload();
    onChanged();
  };
  const decidedElsewhere = () => {
    setDialogOpen(false);
    setNotice({ tone: 'warning', text: t('decided_elsewhere') });
    state.reload();
    onChanged();
  };

  const sourceLabel = (award: Award) => {
    const keys = {
      streak: 'source_streak',
      challenge: 'source_challenge',
      achievement: 'source_achievement',
      manual: 'source_manual',
    } as const;
    return t(keys[award.source_kind]);
  };

  const whatFor = (award: Award) => (
    <span className={styles.stack}>
      <UserText className={styles.strong}>{award.title}</UserText>
      <span className={styles.muted}>{sourceLabel(award)}</span>
    </span>
  );

  const bonus = (award: Award) => (
    <span className={styles.figure}>
      <Money agorot={award.bonus_agorot} format={format.money} />
    </span>
  );

  const waitingReason = (award: Award) =>
    award.waiting_reason === 'no_plan'
      ? t('why_no_plan')
      : t('why_monthly_limit', { limit: format.money(limitOf(award.kid_id)) });

  const waitingColumns: Column<Award>[] = [
    {
      key: 'kid',
      header: t('col_kid'),
      primary: true,
      cell: (award) => (
        <span className={styles.kid}>
          <Monogram name={nameOf(award.kid_id)} size={36} />
          <UserText>{nameOf(award.kid_id)}</UserText>
        </span>
      ),
    },
    { key: 'what', header: t('col_what'), cell: whatFor },
    {
      key: 'bonus',
      header: t('col_bonus'),
      cell: bonus,
    },
    { key: 'why', header: t('col_why'), cell: waitingReason },
  ];

  const waitingActions = (award: Award) => (
    <>
      <Button onClick={() => openDecision('approve', award)}>{t('action_approve')}</Button>
      <Button variant="secondary" onClick={() => openDecision('decline', award)}>
        {t('action_decline')}
      </Button>
    </>
  );

  const statusTag = (award: Award): ReactNode => {
    if (award.bonus_reversed) return <Tag>{t('status_reversed')}</Tag>;
    if (award.status === 'paid') return <Tag tone="positive">{t('status_paid')}</Tag>;
    if (award.status === 'waiting') return <Tag tone="warning">{t('status_waiting')}</Tag>;
    if (award.status === 'due') return <Tag>{t('status_due')}</Tag>;
    if (award.status === 'declined') return <Tag tone="negative">{t('status_declined')}</Tag>;
    return <Tag>{t('status_no_bonus')}</Tag>;
  };

  const historyColumns: Column<Award>[] = [
    { key: 'what', header: t('col_what'), primary: true, cell: whatFor },
    { key: 'date', header: t('col_date'), cell: (award) => format.date(award.earned_on, 'short') },
    {
      key: 'kid',
      header: t('col_kid'),
      cell: (award) => (
        <span className={styles.stack}>
          <UserText>{nameOf(award.kid_id)}</UserText>
          {userOf(award.kid_id)?.active === false ? <Tag>{t('inactive')}</Tag> : null}
        </span>
      ),
    },
    {
      key: 'bonus',
      header: t('col_bonus'),
      cell: bonus,
    },
    { key: 'status', header: t('col_status'), cell: statusTag },
  ];

  const selectedAward = decision?.award;

  return (
    <div className={styles.sections}>
      <section className={`${styles.section} ${styles.queue}`} aria-labelledby="awards-waiting-heading">
        <h2 id="awards-waiting-heading">{t('waiting_title')}</h2>
        <p className={styles.muted}>{t('waiting_intro')}</p>
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <DataList
          caption={t('waiting_title')}
          columns={waitingColumns}
          rows={waiting}
          rowKey={(award) => award.id}
          rowAction={waitingActions}
          actionsHeader={t('col_actions')}
          headingLevel={3}
          empty={<p className={styles.muted}>{t('waiting_empty')}</p>}
        />
      </section>

      <section className={styles.section} aria-labelledby="awards-history-heading">
        <h2 id="awards-history-heading">{t('history_title')}</h2>
        <div className={styles.filter}>
          <Field label={t('filter_kid')}>
            <Select
              value={kidFilter}
              onChange={(event) => setKidFilter(event.target.value)}
              options={[
                { value: '', label: t('filter_all') },
                ...kids.map((kid) => ({ value: String(kid.id), label: kid.display_name })),
              ]}
            />
          </Field>
        </div>
        <DataList
          caption={t('history_title')}
          columns={historyColumns}
          rows={history}
          rowKey={(award) => award.id}
          headingLevel={3}
        />
      </section>

      {selectedAward && decision?.kind === 'approve' ? (
        <ApproveDialog
          key={`approve-${openings}`}
          open={dialogOpen}
          award={selectedAward}
          kidName={nameOf(selectedAward.kid_id)}
          limitAgorot={limitOf(selectedAward.kid_id)}
          closeLabel={t('close')}
          onClose={close}
          onDone={() => finish(t('paid_done'))}
          onDecidedElsewhere={decidedElsewhere}
        />
      ) : null}
      {selectedAward && decision?.kind === 'decline' ? (
        <DeclineDialog
          key={`decline-${openings}`}
          open={dialogOpen}
          award={selectedAward}
          kidName={nameOf(selectedAward.kid_id)}
          closeLabel={t('close')}
          onClose={close}
          onDone={() => finish(t('declined_done'))}
          onDecidedElsewhere={decidedElsewhere}
        />
      ) : null}
    </div>
  );
}
