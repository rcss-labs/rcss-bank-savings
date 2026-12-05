import { useMemo, useState } from 'react';
import { listRecaps, type Recap, type RecapData } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, type Lang, LOCALE, useLanguage, useT } from '@/lib/i18n';
import { RewardIcon, rewardMessages } from '@/rewards';
import { Button, CheckIcon, Dialog, ErrorState, LoadingState, Money, ProgressBar, Tag, UserText } from '@/ui';
import styles from './kid-rewards.module.css';
import { kidRewardsMessages } from './messages';
import { SectionEmpty } from './SectionEmpty';

/** "November 2026", or "November" without the year, in the page language. */
export function monthName(month: string, lang: Lang, withYear: boolean): string {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE[lang], {
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(Date.UTC(year, monthNumber - 1, 1));
}

/** The monthly recap list (newest first) and the recap dialog it opens. Reading a recap never marks it seen. */
export function Recaps({ kidId }: { kidId: number }) {
  const t = useT(kidRewardsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const { lang } = useLanguage();
  const recaps = useLoad((signal) => listRecaps(kidId, signal), [kidId]);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const newestFirst = useMemo(
    () => [...(recaps.data ?? [])].sort((a, b) => b.month.localeCompare(a.month)),
    [recaps.data],
  );
  const opened = newestFirst.find((recap) => recap.month === openMonth) ?? null;

  return (
    <section className={[styles.section, styles.recaps].join(' ')} aria-labelledby="kid-rewards-recaps">
      <h2 id="kid-rewards-recaps">{t('section_recaps')}</h2>
      {recaps.status === 'loading' && !recaps.data ? <LoadingState label={tCommon('loading')} /> : null}
      {recaps.status === 'error' && recaps.error ? (
        <ErrorState
          title={errorMessage(tErrors, recaps.error)}
          onRetry={recaps.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {recaps.data && newestFirst.length === 0 ? (
        <SectionEmpty title={t('no_recaps_title')} hint={t('no_recaps_hint')} />
      ) : null}
      {newestFirst.length > 0 ? (
        <ul className={styles.card}>
          {newestFirst.map((recap) => {
            const name = monthName(recap.month, lang, true);
            return (
              <li key={recap.month} className={styles.recapRow}>
                <span className={styles.strong}>{name}</span>
                <Button
                  variant="secondary"
                  aria-label={t('recap_open_named', { month: name })}
                  onClick={() => setOpenMonth(recap.month)}
                >
                  {t('recap_open')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <RecapDialog recap={opened} lang={lang} onClose={() => setOpenMonth(null)} />
    </section>
  );
}

/** Kept mounted so the dialog can return focus to its opener when it closes. */
function RecapDialog({ recap, lang, onClose }: { recap: Recap | null; lang: Lang; onClose: () => void }) {
  const t = useT(kidRewardsMessages);
  const title = recap ? t('recap_dialog_title', { month: monthName(recap.month, lang, true) }) : '';
  return (
    <Dialog
      open={recap !== null}
      onClose={onClose}
      title={title}
      closeLabel={t('recap_close')}
      footer={<Button onClick={onClose}>{t('recap_got_it')}</Button>}
    >
      {recap ? <RecapBody recap={recap} lang={lang} /> : null}
    </Dialog>
  );
}

function RecapBody({ recap, lang }: { recap: Recap; lang: Lang }) {
  const t = useT(kidRewardsMessages);
  const format = useFormat();
  const data: RecapData = recap.data;
  const hasAchievementsOrChallenges =
    data.challenges_completed.length > 0 || data.achievements_earned.length > 0;

  return (
    <div className={styles.recapBody}>
      <p className={styles.muted}>{t('recap_intro')}</p>

      <RecapFacts
        heading={t('recap_put_in')}
        rows={[
          [t('recap_pocket_money'), data.pocket_money_deposited_agorot],
          [t('recap_other_money'), data.other_deposited_agorot],
        ]}
      />
      <RecapFacts
        heading={t('recap_earned_itself')}
        rows={[
          [t('recap_interest'), data.interest_earned_agorot],
          [t('recap_bonuses_paid'), data.bonuses_paid_agorot],
        ]}
      />

      {data.streaks.length > 0 ? (
        <div className={styles.recapSection}>
          <h3>{t('recap_streaks')}</h3>
          <ul className={styles.recapList}>
            {data.streaks.map((streak) => (
              <RecapStreak key={streak.rule_id} streak={streak} month={monthName(recap.month, lang, false)} />
            ))}
          </ul>
        </div>
      ) : null}

      {hasAchievementsOrChallenges ? (
        <div className={styles.recapSection}>
          <h3>{t('recap_challenges_achievements')}</h3>
          <ul className={styles.recapList}>
            {data.challenges_completed.map((item) => (
              <RecapItemRow
                key={`challenge-${item.id}`}
                item={item}
                tag={t('recap_challenge_completed')}
                format={format}
              />
            ))}
            {data.achievements_earned.map((item) => (
              <RecapItemRow
                key={`achievement-${item.id}`}
                item={item}
                tag={t('recap_achievement_new')}
                format={format}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {data.goals.length > 0 ? (
        <div className={styles.recapSection}>
          <h3>{t('recap_goals')}</h3>
          <ul className={styles.recapList}>
            {data.goals.map((goal) => (
              <li key={goal.plan_id}>
                <p className={styles.strong}>
                  <UserText>{goal.name}</UserText>
                </p>
                {goal.reached ? (
                  <Tag tone="positive">
                    <CheckIcon />
                    {t('recap_goal_reached')}
                  </Tag>
                ) : (
                  <>
                    <ProgressBar
                      value={goal.balance_agorot}
                      max={goal.goal_amount_agorot}
                      label={t('recap_goal_progress')}
                    />
                    <p className={styles.progressLine}>
                      <span>
                        {t('recap_goal_of', {
                          current: format.money(goal.balance_agorot),
                          target: format.money(goal.goal_amount_agorot),
                        })}
                      </span>
                      <span className={styles.muted}>
                        {t('recap_left', { amount: format.money(goal.remaining_agorot) })}
                      </span>
                    </p>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function RecapFacts({ heading, rows }: { heading: string; rows: Array<[string, number]> }) {
  const format = useFormat();
  return (
    <div className={styles.recapSection}>
      <h3>{heading}</h3>
      <dl className={styles.facts}>
        {rows.map(([label, agorot]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Money agorot={agorot} format={format.money} tone="plain" />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One streak in the recap: a reset month says so in a sentence only; a closed month has no "this month" mark. */
function RecapStreak({ streak, month }: { streak: RecapData['streaks'][number]; month: string }) {
  const t = useT(kidRewardsMessages);
  const tRewards = useT(rewardMessages);
  const monthsText = tRewards('months_count', { count: streak.months });

  return (
    <li>
      <p className={styles.strong}>
        <UserText>{streak.name}</UserText>
      </p>
      {streak.completed ? (
        <>
          <Tag tone="positive">
            <CheckIcon />
            {t('recap_streak_completed')}
          </Tag>
          <p>{t('recap_completed_progress', { run: streak.run, months: monthsText })}</p>
        </>
      ) : streak.qualified ? (
        <>
          <ol className={styles.recapMarks}>
            {Array.from({ length: streak.months }, (_, index) => {
              const counted = index < streak.run;
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed-length list that never reorders
                  key={index}
                  className={`${styles.recapMark} ${counted ? styles.recapMarkCounted : styles.recapMarkTodo}`}
                >
                  {counted ? <CheckMark /> : null}
                  <span className="sr-only">
                    {tRewards(counted ? 'mark_counted' : 'mark_todo', { n: index + 1 })}
                  </span>
                </li>
              );
            })}
          </ol>
          <p>{t('recap_counted', { month, run: streak.run, months: monthsText })}</p>
        </>
      ) : (
        <p>{t('recap_did_not_count', { month, run: streak.run, months: monthsText })}</p>
      )}
    </li>
  );
}

function CheckMark() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function RecapItemRow({
  item,
  tag,
  format,
}: {
  item: RecapData['challenges_completed'][number];
  tag: string;
  format: ReturnType<typeof useFormat>;
}) {
  return (
    <li className={styles.recapItem}>
      <RewardIcon id={item.icon} />
      <span className={styles.recapItemText}>
        <span className={styles.strong}>
          <UserText>{item.name}</UserText>
        </span>
        <span>
          <Tag tone="positive">{tag}</Tag>
          {item.bonus_agorot > 0 ? (
            <>
              {' '}
              <Money agorot={item.bonus_agorot} format={format.money} tone="plain" />
            </>
          ) : null}
        </span>
      </span>
    </li>
  );
}
