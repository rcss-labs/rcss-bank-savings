import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { getHome, type HomePlan } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { Card, EmptyState, ErrorState, LoadingState, Money, Page, ProgressBar, UserText } from '@/ui';
import styles from './kid-home.module.css';
import { kidHomeMessages } from './messages';

export default function KidHome() {
  const t = useT(kidHomeMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const home = useLoad((signal) => getHome(signal), []);

  return (
    <Page title={t('title')}>
      {home.status === 'loading' && !home.data ? <LoadingState label={tCommon('loading')} /> : null}
      {home.status === 'error' && home.error ? (
        <ErrorState
          title={errorMessage(tErrors, home.error)}
          onRetry={home.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {home.data ? (
        <>
          <Card className={styles.totals}>
            <div className={styles.stat}>
              <span className={styles.label}>{t('total_saved')}</span>
              <Money className={styles.figure} figure agorot={home.data.total_saved} format={format.money} />
            </div>
            <div className={styles.stat}>
              <span className={styles.label}>{t('interest_earned')}</span>
              <Money
                className={styles.figure}
                agorot={home.data.total_interest_earned}
                format={format.money}
              />
            </div>
          </Card>

          <Slot name="kid-home-reminder" props={{}} />
          <Slot name="kid-home-strip" props={{}} />

          <section className={styles.plansSection} aria-labelledby="kid-home-plans">
            <h2 id="kid-home-plans">{t('plans_heading')}</h2>
            {home.data.plans.length === 0 ? (
              <EmptyState title={t('no_plans_title')}>{t('no_plans_hint')}</EmptyState>
            ) : (
              <div className={styles.plans}>
                {home.data.plans.map((plan) => (
                  <PlanCard key={plan.plan_id} plan={plan} />
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </Page>
  );
}

function PlanCard({ plan }: { plan: HomePlan }) {
  const t = useT(kidHomeMessages);
  const tCommon = useT(common);
  const format = useFormat();
  const isGoal = plan.goal_amount !== undefined;

  return (
    <AppLink to={paths.kidPlan(plan.plan_id)} className={styles.planCard}>
      <h3>
        <UserText>{plan.name}</UserText>
      </h3>
      <p className={styles.balance}>
        <Money agorot={plan.balance} format={format.money} />
        {isGoal ? (
          <>
            {' '}
            <span className={styles.muted}>{tCommon('of')}</span>{' '}
            <Money agorot={plan.goal_amount ?? 0} format={format.money} />
          </>
        ) : null}
      </p>
      {isGoal ? (
        <>
          <ProgressBar
            label={t('goal_progress')}
            value={plan.goal_reached ? (plan.goal_amount ?? 0) : plan.balance}
            max={plan.goal_amount ?? 0}
            tone={plan.goal_reached ? 'done' : 'goal'}
          />
          {plan.goal_reached ? (
            <p>{t('goal_reached')}</p>
          ) : (
            <p>
              <span className={styles.muted}>{t('left')}</span>{' '}
              <Money agorot={plan.goal_remaining ?? 0} format={format.money} />
            </p>
          )}
        </>
      ) : null}
      <p className={styles.muted}>
        <span>
          {plan.status === 'matured'
            ? t('ready_to_collect')
            : t('rate_a_year', { rate: format.percent(plan.current_rate_bp) })}
        </span>
        {' · '}
        <span>
          {t(plan.status === 'matured' ? 'ended' : 'until', { date: format.date(plan.matures_on, 'month') })}
        </span>
      </p>
    </AppLink>
  );
}
