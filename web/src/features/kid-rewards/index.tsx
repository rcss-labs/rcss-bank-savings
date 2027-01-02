import type { ReactNode } from 'react';
import { useMe } from '@/app/session';
import { Slot } from '@/app/slots';
import { getKidRewards, type KidAward, type KidRewards } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  AchievementBadge,
  BonusStatusTag,
  ChallengeCard,
  type FinishedChallenge,
  type OpenChallenge,
  StreakMarksKey,
  StreakProgress,
} from '@/rewards';
import { type Column, DataList, EmptyState, ErrorState, LoadingState, Money, Page, UserText } from '@/ui';
import styles from './kid-rewards.module.css';
import { kidRewardsMessages } from './messages';
import { Recaps } from './Recaps';
import { SectionEmpty } from './SectionEmpty';

export default function KidRewardsScreen() {
  const t = useT(kidRewardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const me = useMe();
  const rewards = useLoad((signal) => getKidRewards(me.id, signal), [me.id]);

  const achievements = rewards.data?.features.achievements ? rewards.data.achievements : [];

  return (
    <Page
      title={t('title')}
      tone="kid"
      band={
        achievements.length > 0 ? (
          <p className={styles.count}>
            {t('earned_count', {
              earned: achievements.filter((a) => a.earned).length,
              total: achievements.length,
            })}
          </p>
        ) : undefined
      }
    >
      <div className={styles.layout}>
        {rewards.status === 'loading' && !rewards.data ? <LoadingState label={tCommon('loading')} /> : null}
        {rewards.status === 'error' && rewards.error ? (
          <ErrorState
            title={errorMessage(tErrors, rewards.error)}
            onRetry={rewards.reload}
            retryLabel={tCommon('retry')}
          />
        ) : null}
        {rewards.data ? <RewardSections kidId={me.id} rewards={rewards.data} /> : null}
        <Slot name="kid-rewards-requests" props={{}} />
      </div>
    </Page>
  );
}

/** The sections in the order the design gives; each one is left out when its feature is off. */
function RewardSections({ kidId, rewards }: { kidId: number; rewards: KidRewards }) {
  const t = useT(kidRewardsMessages);
  const { features } = rewards;
  const anyFeatureOn = features.streaks || features.challenges || features.achievements || features.recap;
  // Earned entries stay visible whatever the switches say. With none, the list follows the three features that earn.
  const earnedOn =
    rewards.awards.length > 0 || features.streaks || features.challenges || features.achievements;
  if (!anyFeatureOn && !earnedOn) {
    return <EmptyState title={t('all_off_title')}>{t('all_off_hint')}</EmptyState>;
  }

  return (
    <>
      {anyFeatureOn ? null : <EmptyState title={t('all_off_title')}>{t('all_off_hint')}</EmptyState>}
      {features.streaks ? <StreaksSection streaks={rewards.streaks} /> : null}
      {features.challenges ? <ChallengesSection challenges={rewards.challenges} /> : null}
      {features.achievements ? (
        <AchievementsSection achievements={rewards.achievements} awards={rewards.awards} />
      ) : null}
      {earnedOn ? <EarnedSection awards={rewards.awards} /> : null}
      {features.recap ? <Recaps kidId={kidId} /> : null}
    </>
  );
}

type SectionProps = { title: string; headingId: string; children: ReactNode };

function Section({ title, headingId, children }: SectionProps) {
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  );
}

function StreaksSection({ streaks }: { streaks: KidRewards['streaks'] }) {
  const t = useT(kidRewardsMessages);
  return (
    <Section title={t('section_streaks')} headingId="kid-rewards-streaks">
      {streaks.length === 0 ? (
        <SectionEmpty title={t('no_streaks_title')} hint={t('no_streaks_hint')} />
      ) : (
        <>
          <div className={styles.stack}>
            {streaks.map((streak) => (
              <StreakProgress key={streak.rule_id} streak={streak} />
            ))}
          </div>
          <StreakMarksKey />
        </>
      )}
    </Section>
  );
}

function ChallengesSection({ challenges }: { challenges: KidRewards['challenges'] }) {
  const t = useT(kidRewardsMessages);
  const hasAny = challenges.open.length > 0 || challenges.finished.length > 0;
  return (
    <Section title={t('section_challenges')} headingId="kid-rewards-challenges">
      {hasAny ? null : <SectionEmpty title={t('no_challenges_title')} hint={t('no_challenges_hint')} />}
      {challenges.open.length > 0 ? (
        <div className={styles.stack}>
          {challenges.open.map((challenge: OpenChallenge) => (
            <ChallengeCard key={`open-${challenge.id}`} challenge={challenge} />
          ))}
        </div>
      ) : null}
      {challenges.finished.length > 0 ? (
        <div className={styles.stack}>
          <h3>{t('finished')}</h3>
          {challenges.finished.map((challenge: FinishedChallenge) => (
            <ChallengeCard key={`finished-${challenge.id}`} challenge={challenge} />
          ))}
        </div>
      ) : null}
    </Section>
  );
}

function AchievementsSection({
  achievements,
  awards,
}: {
  achievements: KidRewards['achievements'];
  awards: KidAward[];
}) {
  const t = useT(kidRewardsMessages);
  // Earned first; the server's order is kept within each group.
  const ordered = [...achievements].sort((a, b) => Number(b.earned) - Number(a.earned));
  return (
    <Section title={t('section_achievements')} headingId="kid-rewards-achievements">
      {ordered.length === 0 ? (
        <SectionEmpty title={t('no_achievements_title')} hint={t('no_achievements_hint')} />
      ) : (
        <ul className={styles.shelf}>
          {ordered.map((achievement) => (
            <li key={achievement.id}>
              <AchievementBadge
                achievement={achievement}
                bonusStatus={awardFor(achievement, awards)?.bonus_status ?? 'none'}
              />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

type SourceKey = 'source_streak' | 'source_challenge' | 'source_achievement' | 'source_manual';

const SOURCE_LABEL: Record<KidAward['source_kind'], SourceKey> = {
  streak: 'source_streak',
  challenge: 'source_challenge',
  achievement: 'source_achievement',
  manual: 'source_manual',
};

/** The award an achievement earned, matched by id rather than by title. */
function awardFor(achievement: KidRewards['achievements'][number], awards: KidAward[]): KidAward | undefined {
  return awards.find((award) => award.source_kind === 'achievement' && award.source_id === achievement.id);
}

function EarnedSection({ awards }: { awards: KidAward[] }) {
  const t = useT(kidRewardsMessages);
  const format = useFormat();
  const caption = t('section_earned');
  const columns: Column<KidAward>[] = [
    {
      key: 'what',
      header: t('col_what'),
      primary: true,
      cell: (award) => (
        <span className={styles.cellStack}>
          <span className={styles.strong}>
            <UserText>{award.title}</UserText>
          </span>
          <span className={styles.muted}>{t(SOURCE_LABEL[award.source_kind])}</span>
        </span>
      ),
    },
    { key: 'date', header: t('col_date'), cell: (award) => format.date(award.earned_on) },
    {
      key: 'bonus',
      header: t('col_bonus'),
      align: 'end',
      cell: (award) =>
        award.bonus_status === 'none' ? (
          <span className={styles.muted}>{t('no_bonus')}</span>
        ) : (
          <Money agorot={award.bonus_agorot} format={format.money} tone="plain" />
        ),
    },
    {
      key: 'status',
      header: t('col_status'),
      cell: (award) => <BonusStatusTag status={award.bonus_status} reversed={award.bonus_reversed} />,
    },
  ];

  return (
    <Section title={caption} headingId="kid-rewards-earned">
      <DataList
        className={styles.earnedTable}
        columns={columns}
        rows={awards}
        rowKey={(award) => award.id}
        caption={caption}
        headingLevel={3}
        empty={<SectionEmpty title={t('earned_empty_title')} hint={t('earned_empty_hint')} />}
      />
      {awards.length > 0 ? <p className={styles.muted}>{t('earned_note')}</p> : null}
    </Section>
  );
}
