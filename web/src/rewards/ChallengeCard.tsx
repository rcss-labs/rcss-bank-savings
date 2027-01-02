import type { CSSProperties } from 'react';
import type { ChallengeView } from '@/lib/api/types';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Money, Tag, UserText } from '@/ui';
import styles from './ChallengeCard.module.css';
import { RewardIcon } from './icons';
import { rewardMessages } from './messages';

export type OpenChallenge = ChallengeView['open'][number];
export type FinishedChallenge = ChallengeView['finished'][number];

function ClockIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" />
    </svg>
  );
}

function OpenCard({ challenge }: { challenge: OpenChallenge }) {
  const t = useT(rewardMessages);
  const format = useFormat();
  const hasTarget = challenge.target_agorot > 0;
  const current = Math.min(Math.max(challenge.current_agorot, 0), challenge.target_agorot);
  // Rounded down, so that a challenge never reads as done before it is.
  const percent = hasTarget ? Math.floor((current * 100) / challenge.target_agorot) : 0;
  // days_left counts the end date too: 1 is the last day, 0 or less means the challenge is over.
  const timeLeft =
    challenge.days_left <= 0
      ? t('challenge_ended')
      : challenge.days_left === 1
        ? t('challenge_last_day')
        : t('challenge_days_left', { count: challenge.days_left });
  return (
    <article className={styles.card}>
      {hasTarget ? (
        <div
          className={styles.ring}
          style={{ '--share': percent } as CSSProperties}
          role="progressbar"
          aria-label={t('challenge_progress')}
          aria-valuemin={0}
          aria-valuemax={challenge.target_agorot}
          aria-valuenow={current}
          aria-valuetext={`${percent}%`}
        >
          <bdi>{percent}%</bdi>
        </div>
      ) : (
        <span className={styles.flag}>
          <RewardIcon id="flag" />
        </span>
      )}
      <div className={styles.body}>
        <div className={styles.head}>
          <h3 className={styles.name}>
            <UserText>{challenge.name}</UserText>
          </h3>
          <Tag>
            <ClockIcon />
            {timeLeft}
          </Tag>
        </div>
        {challenge.description && (
          <p className={styles.description}>
            <UserText>{challenge.description}</UserText>
          </p>
        )}
        {hasTarget && (
          <div className={styles.progressLine}>
            <bdi>
              {challenge.kind === 'requests_every_month'
                ? t('challenge_months_progress_of', {
                    count: challenge.target_agorot,
                    current: challenge.current_agorot,
                    target: challenge.target_agorot,
                  })
                : t('challenge_progress_of', {
                    current: format.money(challenge.current_agorot),
                    target: format.money(challenge.target_agorot),
                  })}
            </bdi>
            <span className={styles.muted}>
              {t('challenge_until', { date: format.date(challenge.ends_on) })}
            </span>
          </div>
        )}
        <p className={styles.small}>
          {!hasTarget && <>{t('challenge_until', { date: format.date(challenge.ends_on) })}. </>}
          {challenge.kind === 'parent_decides' && <>{t('challenge_parent_marks')}. </>}
          {challenge.bonus_agorot > 0
            ? t('challenge_bonus', { bonus: format.money(challenge.bonus_agorot) })
            : t('challenge_no_money')}
        </p>
      </div>
    </article>
  );
}

function FinishedCard({ challenge }: { challenge: FinishedChallenge }) {
  const t = useT(rewardMessages);
  const format = useFormat();
  const completed = challenge.outcome === 'completed';
  return (
    <article className={styles.finished}>
      <h3 className={styles.name}>
        <UserText>{challenge.name}</UserText>
      </h3>
      <span className={styles.muted}>{format.date(challenge.ended_on)}</span>
      {challenge.bonus_agorot > 0 && (
        <Money agorot={challenge.bonus_agorot} format={format.money} tone="plain" />
      )}
      <Tag tone={completed ? 'positive' : 'neutral'}>
        {completed ? t('challenge_completed') : t('challenge_not_completed')}
      </Tag>
    </article>
  );
}

/** One challenge: an open one with its days left and progress, or a finished one with its outcome in words. */
export function ChallengeCard({ challenge }: { challenge: OpenChallenge | FinishedChallenge }) {
  return 'outcome' in challenge ? <FinishedCard challenge={challenge} /> : <OpenCard challenge={challenge} />;
}
