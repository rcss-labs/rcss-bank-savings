import type { AchievementView, KidBonusStatus } from '@/lib/api/types';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { CheckIcon, Money, ProgressBar, Tag, UserText } from '@/ui';
import styles from './AchievementBadge.module.css';
import { BonusStatusTag } from './BonusStatusTag';
import { RewardIcon } from './icons';
import { rewardMessages } from './messages';

export type AchievementBadgeProps = {
  achievement: AchievementView;
  size?: 'small' | 'large';
  /** What became of the bonus; the kid's awards say it, the achievement itself does not. */
  bonusStatus?: KidBonusStatus;
};

/** A badge: icon tile, name, description and a state told in words (solid tile = earned, dashed = not yet). */
export function AchievementBadge({
  achievement,
  size = 'large',
  bonusStatus = 'none',
}: AchievementBadgeProps) {
  const t = useT(rewardMessages);
  const format = useFormat();
  const { earned } = achievement;
  const showProgress = !earned && achievement.target > 0 && achievement.kind !== 'parent_awarded';
  // Current and target are in the unit of the achievement's kind.
  const amount = (value: number) =>
    achievement.kind === 'interest_total'
      ? format.money(value)
      : achievement.kind === 'balance_multiple'
        ? format.percent(value * 100)
        : String(value);
  const showBonus = earned && achievement.bonus_agorot > 0;
  return (
    <div
      className={`${styles.badge} ${earned ? styles.earned : styles.open} ${size === 'small' ? styles.small : ''}`}
    >
      <span className={styles.tile}>
        <RewardIcon id={achievement.icon} />
      </span>
      <div className={styles.body}>
        <strong>
          <UserText>{achievement.name}</UserText>
        </strong>
        {achievement.description && (
          <span className={styles.description}>
            <UserText>{achievement.description}</UserText>
          </span>
        )}
        <div className={styles.state}>
          {earned ? (
            <>
              <Tag tone="positive">
                <CheckIcon />
                {t('badge_earned')}
              </Tag>
              {achievement.earned_on && (
                <span className={styles.date}>{format.date(achievement.earned_on)}</span>
              )}
            </>
          ) : (
            <Tag tone="neutral">{t('badge_not_yet')}</Tag>
          )}
        </div>
        {showProgress && (
          <div>
            <ProgressBar value={achievement.current} max={achievement.target} label={t('badge_progress')} />
            <div className={styles.progressLine}>
              <span>
                {t('badge_progress_of', {
                  current: amount(achievement.current),
                  target: amount(achievement.target),
                })}
              </span>
              {achievement.kind !== 'balance_multiple' && (
                <span className={styles.date}>
                  {format.percent(Math.round((achievement.current / achievement.target) * 10000))}
                </span>
              )}
            </div>
          </div>
        )}
        {showBonus && (
          <div className={styles.bonus}>
            <span>
              {t('badge_bonus')}{' '}
              <Money agorot={achievement.bonus_agorot} format={format.money} tone="plain" />
            </span>
            <BonusStatusTag status={bonusStatus} />
          </div>
        )}
      </div>
    </div>
  );
}
