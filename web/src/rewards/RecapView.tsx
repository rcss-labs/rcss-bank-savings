import type { Recap } from '@/lib/api';
import { formatMonthName, useFormat } from '@/lib/format';
import { common, useLanguage, useT } from '@/lib/i18n';
import { CheckIcon, Money, ProgressBar, Tag, UserText } from '@/ui';
import { RewardIcon } from './icons';
import styles from './RecapView.module.css';
import { recapMessages } from './recapMessages';
import { StreakMarks } from './StreakProgress';

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** The recap body: five short sections; a section with nothing to say is left out. */
export function RecapView({ recap }: { recap: Recap }) {
  const t = useT(recapMessages);
  const tCommon = useT(common);
  const format = useFormat();
  const { lang } = useLanguage();
  const { data } = recap;
  const monthName = formatMonthName(recap.month, lang, false);
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;

  return (
    <div className={styles.recap}>
      <p className={styles.intro}>{t('recap_intro')}</p>

      <Section id="recap-put-in" title={t('recap_put_in')}>
        <dl className={styles.facts}>
          <dt>{t('recap_pocket')}</dt>
          <dd>{money(data.pocket_money_deposited_agorot)}</dd>
          <dt>{t('recap_other')}</dt>
          <dd>{money(data.other_deposited_agorot)}</dd>
        </dl>
        {(data.requests_made ?? 0) > 0 && (
          <p>
            {(data.requests_deposited ?? 0) > 0
              ? t('recap_requests_line', {
                  count: data.requests_made ?? 0,
                  deposited: t('recap_requests_deposited', { count: data.requests_deposited ?? 0 }),
                })
              : t('recap_requests_made_only', { count: data.requests_made ?? 0 })}
          </p>
        )}
      </Section>

      <Section id="recap-earned" title={t('recap_earned')}>
        <dl className={styles.facts}>
          <dt>{t('recap_interest')}</dt>
          <dd>{money(data.interest_earned_agorot)}</dd>
          <dt>{t('recap_bonuses')}</dt>
          <dd>{money(data.bonuses_paid_agorot)}</dd>
        </dl>
      </Section>

      {data.streaks.length > 0 ? (
        <Section id="recap-streaks" title={t('recap_streaks')}>
          <ul className={styles.list}>
            {data.streaks.map((streak) => {
              const counted = streak.completed ? streak.months : streak.run;
              return (
                <li key={streak.rule_id}>
                  <strong>
                    <UserText>{streak.name}</UserText>
                  </strong>
                  {streak.qualified ? <StreakMarks months={streak.months} run={counted} /> : null}
                  <div>
                    {!streak.qualified ? (
                      t('recap_streak_reset', { month: monthName, months: streak.months })
                    ) : streak.completed ? (
                      <>
                        <Tag tone="positive">
                          <CheckIcon />
                          {t('recap_streak_done')}
                        </Tag>{' '}
                        {t('recap_streak_done_line', { months: streak.months })}
                      </>
                    ) : (
                      t('recap_streak_counted', { month: monthName, run: streak.run, months: streak.months })
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {data.challenges_completed.length > 0 || data.achievements_earned.length > 0 ? (
        <Section id="recap-items" title={t('recap_items')}>
          <ul className={styles.list}>
            {[
              ...data.challenges_completed.map((item) => ({ item, tag: 'recap_challenge_done' as const })),
              ...data.achievements_earned.map((item) => ({ item, tag: 'recap_achievement_new' as const })),
            ].map(({ item, tag }) => (
              <li key={`${tag}-${item.id}`} className={styles.item}>
                <span className={styles.tile}>
                  <RewardIcon id={item.icon} />
                </span>
                <div>
                  <strong>
                    <UserText>{item.name}</UserText>
                  </strong>
                  <div>
                    <Tag tone="positive">
                      <CheckIcon />
                      {t(tag)}
                    </Tag>
                    {item.bonus_agorot > 0 ? (
                      <>
                        {' '}
                        {t('recap_bonus')} {money(item.bonus_agorot)}
                      </>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {data.goals.length > 0 ? (
        <Section id="recap-goals" title={t('recap_goals')}>
          <ul className={styles.list}>
            {data.goals.map((goal) => (
              <li key={goal.plan_id}>
                <strong>
                  <UserText>{goal.name}</UserText>
                </strong>
                {goal.reached ? (
                  <div>
                    <Tag tone="positive">
                      <CheckIcon />
                      {t('recap_goal_reached')}
                    </Tag>
                  </div>
                ) : (
                  <>
                    <ProgressBar
                      value={goal.balance_agorot}
                      max={goal.goal_amount_agorot}
                      label={t('recap_goal_progress')}
                    />
                    <div className={styles.progressLine}>
                      <span>
                        {money(goal.balance_agorot)} {tCommon('of')} {money(goal.goal_amount_agorot)}
                      </span>
                      <span className={styles.muted}>
                        {t('recap_goal_left')}: {money(goal.remaining_agorot)}
                      </span>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
