import { paths } from '@/app/paths';
import { emblemFor, Monogram, Stamp } from '@/art';
import { Sparkline } from '@/charts';
import { todayIso } from '@/features/parent-rewards/challenges/kinds';
import { getLiability, getSeries, type Liability, listPlans, type OverviewKid, type Plan } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, LinkButton, Money, Notice, Tag, UserText } from '@/ui';
import { overviewMessages } from './messages';
import styles from './parent-overview.module.css';
import rows from './rows.module.css';

/** The kids with their open plans, and beside them what the bank owes. */
export function Accounts({ kids }: { kids: OverviewKid[] }) {
  const t = useT(overviewMessages);
  const tCommon = useT(common);
  const { money } = useFormat();
  const loaded = useLoad(async (signal) => {
    const [plans, liability] = await Promise.all([listPlans(undefined, signal), getLiability(signal)]);
    return { plans, liability };
  }, []);

  const balances = new Map(loaded.data?.liability.plans.map((plan) => [plan.plan_id, plan.owed_now]));
  const open = loaded.data?.plans.filter((plan) => plan.status !== 'closed') ?? [];

  return (
    <div className={styles.accounts}>
      <section className={styles.part} aria-labelledby="plans-heading">
        <h2 id="plans-heading">{t('plans_heading')}</h2>
        {loaded.status === 'error' ? (
          <Notice tone="error">
            {t('plans_failed')}{' '}
            <Button variant="secondary" onClick={loaded.reload}>
              {tCommon('retry')}
            </Button>
          </Notice>
        ) : null}
        <ul className={rows.rows} aria-label={t('kids_caption')}>
          {kids.map((kid) => (
            <li key={kid.kid_id} className={styles.kid}>
              <div className={styles.kidHead}>
                <Monogram name={kid.display_name} size={44} />
                <div className={rows.main}>
                  <LinkButton to={paths.parentKid(kid.kid_id)} variant="quiet" className={styles.name}>
                    <UserText>{kid.display_name}</UserText>
                  </LinkButton>
                  <p className={rows.sub}>
                    {t('col_month')}: <Money agorot={kid.pocket_money_deposited} format={money} />{' '}
                    <span className={styles.together}>
                      {t('min_note', { min: isolate(money(kid.min_saving)) })}
                    </span>{' '}
                    {kid.shortfall ? (
                      <Tag tone="warning">{t('status_below')}</Tag>
                    ) : (
                      <Tag tone="positive">{t('status_met')}</Tag>
                    )}
                  </p>
                </div>
                <Money agorot={kid.total_saved} format={money} className={styles.kidTotal} />
              </div>
              <ul className={rows.rows}>
                {open
                  .filter((plan) => plan.kid_id === kid.kid_id)
                  .map((plan) => (
                    <PlanRow key={plan.id} plan={plan} balance={balances.get(plan.id)} />
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      {loaded.data && loaded.status !== 'error' ? <Owes totals={loaded.data.liability.totals} /> : null}
    </div>
  );
}

function PlanRow({ plan, balance }: { plan: Plan; balance: number | undefined }) {
  const t = useT(overviewMessages);
  const { money, date, percent } = useFormat();
  // Decorative: a series that fails to load just leaves the sparkline out.
  const series = useLoad((signal) => getSeries(plan.id, signal), [plan.id]);
  const emblem = emblemFor(plan);
  // The server's rule (currentRateBP): an ended plan earns nothing, so no rate is shown for it.
  const today = todayIso();
  const ended = plan.status === 'matured' || today >= plan.matures_on;
  const rate = today < plan.bonus_until ? plan.bonus_rate_bp : plan.base_rate_bp;

  return (
    <li className={styles.plan}>
      <Stamp emblem={emblem} size={40} />
      <div className={rows.main}>
        <LinkButton to={paths.parentPlan(plan.id)} variant="quiet" className={styles.name}>
          <UserText>{plan.name}</UserText>
        </LinkButton>
        <p className={rows.sub}>
          {plan.goal_amount_agorot === null
            ? t('long_term')
            : t('goal_of', { amount: isolate(money(plan.goal_amount_agorot)) })}
          , {t(ended ? 'ended' : 'ends', { date: isolate(date(plan.matures_on)) })}
        </p>
      </div>
      <div className={styles.trend}>
        <Sparkline values={series.data?.history.map((point) => point.balance) ?? []} emblem={emblem} />
      </div>
      {ended ? null : <p className={styles.rate}>{t('rate', { rate: isolate(percent(rate)) })}</p>}
      {balance === undefined ? null : <Money agorot={balance} format={money} className={rows.amount} />}
    </li>
  );
}

const OWED = [
  ['owed_now', 'owes_now'],
  ['owed_now_after_tax', 'owes_now_tax'],
  ['at_maturity_no_deposits', 'owes_flat'],
  ['at_maturity_no_deposits_after_tax', 'owes_same_tax'],
  ['at_maturity_with_deposits', 'owes_more'],
  ['at_maturity_with_deposits_after_tax', 'owes_same_tax'],
] as const;

function Owes({ totals }: { totals: Liability['totals'] }) {
  const t = useT(overviewMessages);
  const { money } = useFormat();
  return (
    <section className={styles.part} aria-labelledby="owes-heading">
      <h2 id="owes-heading">{t('owes_heading')}</h2>
      <dl className={styles.owes}>
        {OWED.map(([field, label]) => (
          <div key={field}>
            <dt>{t(label)}</dt>
            <dd>
              <Money agorot={totals[field]} format={money} />
            </dd>
          </div>
        ))}
      </dl>
      <LinkButton to={paths.parentLiability()} variant="quiet" className={styles.name}>
        {t('owes_link')}
      </LinkButton>
    </section>
  );
}
