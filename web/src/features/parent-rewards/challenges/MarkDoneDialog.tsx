import { useState } from 'react';
import { Monogram } from '@/art';
import {
  ApiError,
  type Challenge,
  listAwards,
  markChallengeCompleted,
  type RewardSettings,
  type User,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Dialog, ErrorState, LoadingState, Notice, Tag, UserText } from '@/ui';
import styles from './Challenges.module.css';
import { todayIso } from './kinds';
import { challengesMessages } from './messages';

type MarkDoneDialogProps = {
  open: boolean;
  challenge: Challenge;
  kids: User[];
  settings: RewardSettings;
  onClose(): void;
};

type Outcome = { tone: 'success' | 'error'; text: string };

/** One row per kid the challenge applies to: a button, or the reason there is none. */
export function MarkDoneDialog({ open, challenge, kids, settings, onClose }: MarkDoneDialogProps) {
  const t = useT(challengesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const awards = useLoad((signal) => listAwards({}, signal), []);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pendingKid, setPendingKid] = useState<number | null>(null);

  const applicable = challenge.applies_to_all
    ? kids
    : kids.filter((kid) => challenge.kid_ids.includes(kid.id));

  const mark = useAction(async (kid: User) => {
    setPendingKid(kid.id);
    try {
      await markChallengeCompleted(challenge.id, kid.id);
      setOutcome({ tone: 'success', text: t('mark_success', { name: isolate(kid.display_name) }) });
      awards.reload();
      return true;
    } catch (error) {
      const name = isolate(kid.display_name);
      if (error instanceof ApiError && error.code === 'already_awarded') {
        setOutcome({ tone: 'error', text: t('mark_already', { name }) });
        awards.reload();
      } else if (error instanceof ApiError && error.code === 'conflict') {
        setOutcome({ tone: 'error', text: t('mark_conflict', { name }) });
      } else {
        throw error;
      }
      return false;
    } finally {
      setPendingKid(null);
    }
  });

  const awardOf = (kid: User) =>
    awards.data?.find(
      (award) =>
        award.source_kind === 'challenge' && award.challenge_id === challenge.id && award.kid_id === kid.id,
    );
  const kidSwitchedOff = (kid: User) =>
    settings.kids.find((entry) => entry.kid_id === kid.id)?.challenges === false;

  const rowStatus = (kid: User) => {
    const award = awardOf(kid);
    if (award)
      return <Tag tone="positive">{t('mark_done_on', { date: format.date(award.earned_on, 'short') })}</Tag>;
    if (!kid.active) return <span className={styles.muted}>{t('mark_inactive')}</span>;
    if (kidSwitchedOff(kid)) return <span className={styles.muted}>{t('mark_kid_off')}</span>;
    return (
      <Button
        aria-label={t('mark_for', { name: isolate(kid.display_name) })}
        pending={pendingKid === kid.id}
        disabled={mark.pending}
        onClick={() => {
          setOutcome(null);
          void mark.run(kid);
        }}
      >
        {t('mark_button')}
      </Button>
    );
  };

  let body = null;
  if (awards.status === 'error' && awards.error) {
    body = (
      <ErrorState
        title={t('mark_load_error')}
        detail={errorMessage(tErrors, awards.error)}
        onRetry={awards.reload}
        retryLabel={tCommon('retry')}
      />
    );
  } else if (!awards.data) {
    body = <LoadingState label={tCommon('loading')} />;
  } else {
    body = (
      <ul className={styles.kidRows}>
        {applicable.map((kid) => (
          <li key={kid.id} className={styles.kidRow}>
            <span className={styles.kidName}>
              <Monogram name={kid.display_name} size={36} />
              <UserText>{kid.display_name}</UserText>
            </span>
            {rowStatus(kid)}
          </li>
        ))}
      </ul>
    );
  }

  const ended = challenge.ends_on < todayIso();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('mark_title', { name: isolate(challenge.name) })}
      closeLabel={t('close')}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('close')}
        </Button>
      }
    >
      <p className={styles.muted}>
        {challenge.bonus_agorot > 0
          ? t('mark_intro_bonus', { amount: format.money(challenge.bonus_agorot) })
          : t('mark_intro_none')}
      </p>
      {ended ? <p className={styles.muted}>{t('mark_ended')}</p> : null}
      {body}
      {outcome ? <Notice tone={outcome.tone}>{outcome.text}</Notice> : null}
      {mark.error ? <Notice tone="error">{errorMessage(tErrors, mark.error)}</Notice> : null}
    </Dialog>
  );
}
