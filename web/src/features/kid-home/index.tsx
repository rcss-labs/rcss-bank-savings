import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { emblemFor, emblemVars, Stamp } from '@/art';
import { GoalTrack } from '@/charts';
import { getHome, type HomePlan } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState, Money, Page, Tag, UserText } from '@/ui';
import styles from './kid-home.module.css';
import { kidHomeMessages } from './messages';

export default function KidHome() {
  const t = useT(kidHomeMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const home = useLoad((signal) => getHome(signal), []);

  return (
    <Page
      title={t('title')}
      tone="kid"
      band={
        home.data ? (
          <div className={styles.band}>
            <div className={styles.stat}>
              <span className={styles.label}>{t('total_saved')}</span>
              <Money className={styles.figure} figure agorot={home.data.total_saved} format={format.money} />
              <p className={styles.earned}>
                <span>{t('interest_earned')}</span>{' '}
                <Money agorot={home.data.total_interest_earned} format={format.money} />
              </p>
            </div>
            <div>
              <Slot name="kid-home-reminder" props={{}} />
            </div>
          </div>
        ) : undefined
      }
    >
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
          <Slot name="kid-home-strip" props={{}} />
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
  const emblem = emblemFor({
    name: plan.name,
    goal_name: plan.goal_name,
    is_goal: isGoal,
    emblem: plan.emblem,
  });

  return (
    <AppLink to={paths.kidPlan(plan.plan_id)} className={styles.tile} style={emblemVars(emblem)}>
      <span className={styles.stamp}>
        <Stamp emblem={emblem} size={88} />
      </span>
      <h3>
        <UserText>{plan.name}</UserText>
      </h3>
      <p className={styles.balance}>
        <Money agorot={plan.balance} format={format.money} />
        {isGoal ? (
          <span className={styles.goal}>
            {' '}
            <span>{tCommon('of')}</span> <Money agorot={plan.goal_amount ?? 0} format={format.money} />
          </span>
        ) : null}
      </p>
      {isGoal ? (
        <>
          <GoalTrack
            balance={plan.goal_reached ? (plan.goal_amount ?? 0) : plan.balance}
            goal={plan.goal_amount ?? 0}
            emblem={emblem}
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
      {plan.status === 'matured' ? (
        <>
          <p className={styles.ready}>
            <Tag tone="positive" className={styles.readyTag}>
              {t('ready_to_collect')}
            </Tag>
            <span>{t('ask_payout')}</span>
          </p>
          <p className={styles.muted}>{t('ended', { date: format.date(plan.matures_on, 'month') })}</p>
        </>
      ) : (
        <p className={styles.muted}>
          <span>{t('rate_a_year', { rate: format.percent(plan.current_rate_bp) })}</span>
          {', '}
          <span>{t('until', { date: format.date(plan.matures_on, 'month') })}</span>
        </p>
      )}
    </AppLink>
  );
}
