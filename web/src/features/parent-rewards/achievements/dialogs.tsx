import { type ReactNode, useId, useRef, useState } from 'react';
import { Monogram } from '@/art';
import {
  type Achievement,
  ApiError,
  deleteAchievement,
  grantAchievement,
  newIdempotencyKey,
  type User,
} from '@/lib/api';
import { useAction } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Dialog, Notice, UserText } from '@/ui';
import styles from './Achievements.module.css';
import { achievementsMessages } from './messages';

type AwardDialogProps = {
  open: boolean;
  achievement: Achievement;
  kids: User[];
  /** Kid id to the date that kid earned this achievement. */
  earnedOn: Map<number, string>;
  /** Kids whose achievements are switched off. */
  switchedOffKidIds: Set<number>;
  /** Why nobody can be awarded right now, in full and short form; null when awarding is possible. */
  unavailable: { long: string; short: string } | null;
  closeLabel: string;
  onClose(): void;
  /** Called after a grant or a refusal that changed the server's data; the screen reloads its list. */
  onChanged(): void;
};

type Outcome = { tone: 'success' | 'error'; text: string };

/** Grants a parent-awarded achievement to one kid per row. A kid who has it shows the date and no button. */
export function AwardDialog({
  open,
  achievement,
  kids,
  earnedOn,
  switchedOffKidIds,
  unavailable,
  closeLabel,
  onClose,
  onChanged,
}: AwardDialogProps) {
  const t = useT(achievementsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const idPrefix = useId();
  const [busyKidId, setBusyKidId] = useState<number | null>(null);
  const [granted, setGranted] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // One key per kid and achievement: a retry of the same grant reuses it.
  const keys = useRef(new Map<number, string>());

  const award = async (kid: User) => {
    setBusyKidId(kid.id);
    setOutcome(null);
    const key = keys.current.get(kid.id) ?? newIdempotencyKey();
    keys.current.set(kid.id, key);
    const kidName = isolate(kid.display_name);
    try {
      await grantAchievement(achievement.id, kid.id, key);
      keys.current.delete(kid.id);
      setGranted(true);
      setOutcome({ tone: 'success', text: t('award_done', { kid: kidName }) });
      onChanged();
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', String(caught));
      if (error.code === 'already_awarded') {
        keys.current.delete(kid.id);
        setOutcome({ tone: 'error', text: t('award_already', { kid: kidName }) });
        onChanged();
      } else if (error.code === 'conflict') {
        setOutcome({ tone: 'error', text: t('award_conflict') });
        onChanged();
      } else {
        setOutcome({ tone: 'error', text: errorMessage(tErrors, error) });
      }
    } finally {
      setBusyKidId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('award_title', { name: isolate(achievement.name) })}
      closeLabel={closeLabel}
      footer={
        granted ? (
          <Button variant="secondary" onClick={onClose}>
            {closeLabel}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
        )
      }
    >
      <div className={styles.dialogForm}>
        <p className={styles.muted}>{t('section_intro')}</p>
        {unavailable ? <Notice tone="warning">{unavailable.long}</Notice> : null}
        {outcome ? (
          <Notice tone={outcome.tone === 'success' ? 'success' : 'error'}>{outcome.text}</Notice>
        ) : null}
        <div className={styles.kidList}>
          {kids.map((kid) => {
            const nameId = `${idPrefix}-kid-${kid.id}`;
            const earned = earnedOn.get(kid.id);
            let action: ReactNode;
            if (earned !== undefined) {
              action = (
                <span className={styles.muted}>{t('award_earned', { date: format.date(earned) })}</span>
              );
            } else if (!kid.active) {
              action = <span className={styles.muted}>{t('award_inactive')}</span>;
            } else if (switchedOffKidIds.has(kid.id)) {
              action = <span className={styles.muted}>{t('kid_off')}</span>;
            } else {
              action = (
                <Button
                  pending={busyKidId === kid.id}
                  disabled={unavailable !== null || (busyKidId !== null && busyKidId !== kid.id)}
                  onClick={() => void award(kid)}
                >
                  {t('action_award')}
                </Button>
              );
            }
            return (
              <fieldset key={kid.id} aria-labelledby={nameId} className={styles.kidRow}>
                <span className={styles.kidName}>
                  <Monogram name={kid.display_name} size={36} />
                  <UserText id={nameId} className={styles.strong}>
                    {kid.display_name}
                  </UserText>
                </span>
                {action}
              </fieldset>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}

type DeleteDialogProps = {
  open: boolean;
  achievement: Achievement;
  closeLabel: string;
  onClose(): void;
  onDeleted(): void;
};

/** Asks first. What kids already earned is kept, and the dialog says so. */
export function DeleteDialog({ open, achievement, closeLabel, onClose, onDeleted }: DeleteDialogProps) {
  const t = useT(achievementsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  // A delete answers with no body, so the action reports success itself.
  const remove = useAction(async () => {
    await deleteAchievement(achievement.id);
    return true;
  });

  const confirm = async () => {
    const done = await remove.run();
    if (done) onDeleted();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('delete_title', { name: isolate(achievement.name) })}
      closeLabel={closeLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" pending={remove.pending} onClick={() => void confirm()}>
            {t('delete_confirm')}
          </Button>
        </>
      }
    >
      <p>{t('delete_text')}</p>
      {remove.error ? <Notice tone="error">{errorMessage(tErrors, remove.error)}</Notice> : null}
    </Dialog>
  );
}
