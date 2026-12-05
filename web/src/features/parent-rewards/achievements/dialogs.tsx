import { useRef, useState } from 'react';
import {
  type Achievement,
  ApiError,
  deleteAchievement,
  grantAchievement,
  newIdempotencyKey,
  type User,
} from '@/lib/api';
import { useAction } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Dialog, Notice, UserText } from '@/ui';
import styles from './Achievements.module.css';
import { achievementsMessages } from './messages';

type AwardDialogProps = {
  open: boolean;
  achievement: Achievement;
  kids: User[];
  /** Why nobody can be awarded right now (feature off, or the achievement is switched off); null when awarding is possible. */
  unavailable: string | null;
  closeLabel: string;
  onClose(): void;
};

/** Grants a parent-awarded achievement to one kid per row; each grant has its own idempotency key. */
export function AwardDialog({ open, achievement, kids, unavailable, closeLabel, onClose }: AwardDialogProps) {
  const t = useT(achievementsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [busyKidId, setBusyKidId] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<{ kidId: number; tone: 'success' | 'error'; text: string } | null>(
    null,
  );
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
      setOutcome({ kidId: kid.id, tone: 'success', text: t('award_done', { kid: kidName }) });
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', String(caught));
      if (error.code === 'already_awarded') {
        keys.current.delete(kid.id);
        setOutcome({ kidId: kid.id, tone: 'error', text: t('award_already', { kid: kidName }) });
      } else {
        setOutcome({ kidId: kid.id, tone: 'error', text: errorMessage(tErrors, error) });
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
        <Button variant="secondary" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
      }
    >
      <div className={styles.dialogForm}>
        <p className={styles.muted}>{t('section_intro')}</p>
        {unavailable ? <Notice tone="warning">{unavailable}</Notice> : null}
        {outcome ? (
          <Notice tone={outcome.tone === 'success' ? 'success' : 'error'}>{outcome.text}</Notice>
        ) : null}
        <ul className={styles.kidList}>
          {kids.map((kid) => (
            <li key={kid.id} className={styles.kidRow}>
              <UserText className={styles.strong}>{kid.display_name}</UserText>
              {kid.active ? (
                <Button
                  pending={busyKidId === kid.id}
                  disabled={unavailable !== null || (busyKidId !== null && busyKidId !== kid.id)}
                  onClick={() => void award(kid)}
                >
                  {t('action_award')}
                </Button>
              ) : (
                <span className={styles.muted}>{t('award_inactive')}</span>
              )}
            </li>
          ))}
        </ul>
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
