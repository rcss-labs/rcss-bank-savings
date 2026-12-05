import { useEffect, useState } from 'react';
import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { useMe } from '@/app/session';
import {
  type AchievementView,
  getEarnings,
  getKidRewards,
  type KidRewards,
  listRecaps,
  markRecapSeen,
  type Recap,
  type StreakView,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { AchievementBadge, ChallengeCard, isFinishedOnce, StreakProgress } from '@/rewards';
import { Card, Money } from '@/ui';
import styles from './kid-home-strip.module.css';
import { kidHomeStripMessages } from './messages';
import { RecapDialog } from './RecapDialog';

type OpenChallenge = KidRewards['challenges']['open'][number];

/** Months still to count before the streak pays; a month that already counts is one less. */
function monthsToGo(streak: StreakView): number {
  return streak.months - streak.run - (streak.needed_agorot <= 0 ? 1 : 0);
}

function closestStreak(streaks: StreakView[]): StreakView | undefined {
  return streaks
    .filter((streak) => !isFinishedOnce(streak))
    .sort(
      (a, b) => monthsToGo(a) - monthsToGo(b) || a.needed_agorot - b.needed_agorot || a.rule_id - b.rule_id,
    )[0];
}

function soonestChallenge(challenges: OpenChallenge[]): OpenChallenge | undefined {
  return [...challenges].sort((a, b) => a.days_left - b.days_left || a.id - b.id)[0];
}

function newestAchievement(achievements: AchievementView[]): AchievementView | undefined {
  return achievements
    .filter((achievement) => achievement.earned && achievement.earned_on)
    .sort((a, b) => (b.earned_on ?? '').localeCompare(a.earned_on ?? '') || b.id - a.id)[0];
}

/** Unseen recaps, newest first. The recap month is YYYY-MM-01, which sorts as text. */
function unseenRecaps(recaps: Recap[]): Recap[] {
  return recaps.filter((recap) => !recap.seen).sort((a, b) => b.month.localeCompare(a.month));
}

/** The rewards strip on the kid's Home and, once a month, the recap of the month that closed. */
export default function KidHomeStrip() {
  const me = useMe();
  return me.role === 'kid' ? <KidStrip kidId={me.id} /> : null;
}

function KidStrip({ kidId }: { kidId: number }) {
  const t = useT(kidHomeStripMessages);
  const format = useFormat();
  const rewards = useLoad((signal) => getKidRewards(kidId, signal), [kidId]);
  const recaps = useLoad((signal) => listRecaps(kidId, signal), [kidId]);
  // A refusal (feature switched off) or any failure only hides the interest line.
  const earnings = useLoad((signal) => getEarnings(kidId, signal), [kidId]);
  const [dismissed, setDismissed] = useState(false);
  const [shownRecap, setShownRecap] = useState<Recap | undefined>(undefined);

  const features = rewards.data?.features;
  const pendingRecaps = features?.recap && recaps.data ? unseenRecaps(recaps.data) : [];
  const newestUnseen = pendingRecaps[0];

  // Opens once: the dialog keeps the recap it opened with, whatever the lists do afterwards.
  useEffect(() => {
    if (newestUnseen && !shownRecap && !dismissed) setShownRecap(newestUnseen);
  }, [newestUnseen, shownRecap, dismissed]);

  const dismiss = () => {
    if (dismissed) return;
    setDismissed(true);
    // Newest first; the first failure stops the rest and the recap simply comes back next time.
    void (async () => {
      for (const recap of pendingRecaps) {
        try {
          await markRecapSeen(kidId, recap.month.slice(0, 7));
        } catch {
          return;
        }
      }
    })();
  };

  const streak = features?.streaks ? closestStreak(rewards.data?.streaks ?? []) : undefined;
  const challenge = features?.challenges ? soonestChallenge(rewards.data?.challenges.open ?? []) : undefined;
  const achievement = features?.achievements
    ? newestAchievement(rewards.data?.achievements ?? [])
    : undefined;
  const interest =
    features?.earnings && earnings.data && earnings.data.interest_this_month > 0
      ? earnings.data.interest_this_month
      : undefined;
  const hasItems = streak || challenge || achievement;

  return (
    <>
      {hasItems || interest !== undefined ? (
        <Card className={styles.strip} role="region" aria-labelledby="kid-home-strip-heading">
          <div className={styles.head}>
            <h2 id="kid-home-strip-heading">{t('strip_heading')}</h2>
            <AppLink to={paths.kidRewards()} className={styles.link}>
              {t('strip_all')}
            </AppLink>
          </div>
          {hasItems ? (
            <div className={styles.items}>
              {streak ? (
                <div className={styles.item}>
                  <span className={styles.kicker}>{t('strip_streak')}</span>
                  <StreakProgress streak={streak} compact />
                </div>
              ) : null}
              {challenge ? (
                <div className={styles.item}>
                  <span className={styles.kicker}>{t('strip_challenge')}</span>
                  <ChallengeCard challenge={challenge} />
                </div>
              ) : null}
              {achievement ? (
                <div className={styles.item}>
                  <span className={styles.kicker}>{t('strip_achievement')}</span>
                  <AchievementBadge achievement={achievement} size="small" />
                </div>
              ) : null}
            </div>
          ) : null}
          {interest !== undefined ? (
            <p className={styles.interest}>
              {t('strip_interest')}: <Money agorot={interest} format={format.money} tone="plain" />
            </p>
          ) : null}
        </Card>
      ) : null}
      <RecapDialog recap={shownRecap} open={shownRecap !== undefined && !dismissed} onDismiss={dismiss} />
    </>
  );
}
