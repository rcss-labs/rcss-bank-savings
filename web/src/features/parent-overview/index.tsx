import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { Monogram } from '@/art';
import { getOverview, type Overview } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { EmptyState, ErrorState, LinkButton, LoadingState, Money, Page, UserText } from '@/ui';
import { Accounts } from './Accounts';
import { overviewMessages } from './messages';
import styles from './parent-overview.module.css';
import rows from './rows.module.css';

export default function ParentOverview() {
  const t = useT(overviewMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const overview = useLoad((signal) => getOverview(signal), []);

  return (
    <Page
      title={t('title')}
      tone="brand"
      band={overview.data?.kids.length ? <Held overview={overview.data} /> : undefined}
      actions={
        <LinkButton to={paths.parentOpenPlan()} variant="primary">
          {t('open_plan')}
        </LinkButton>
      }
    >
      {overview.status === 'loading' && !overview.data ? <LoadingState label={tCommon('loading')} /> : null}
      {overview.status === 'error' && overview.error ? (
        <ErrorState
          title={errorMessage(tErrors, overview.error)}
          onRetry={overview.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {overview.data ? <OverviewBody overview={overview.data} onChanged={overview.reload} /> : null}
    </Page>
  );
}

/** The key figure of the band: everything saved, then each kid's share. */
function Held({ overview }: { overview: Overview }) {
  const t = useT(overviewMessages);
  const { money } = useFormat();
  const total = overview.kids.reduce((sum, kid) => sum + kid.total_saved, 0);
  return (
    <div className={styles.held}>
      <div>
        <p className={styles.soft}>{t('held')}</p>
        <p className={styles.figure}>
          <Money agorot={total} format={money} figure />
        </p>
      </div>
      <ul className={styles.legend}>
        {overview.kids.map((kid) => (
          <li key={kid.kid_id}>
            {/* The ink circle needs the light tokens to stay readable on the green band. */}
            <span data-surface="light">
              <Monogram name={kid.display_name} size={28} />
            </span>
            <span className={styles.soft}>
              <UserText>{kid.display_name}</UserText>
            </span>
            <Money agorot={kid.total_saved} format={money} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function OverviewBody({ overview, onChanged }: { overview: Overview; onChanged: () => void }) {
  const t = useT(overviewMessages);

  if (overview.kids.length === 0) {
    return (
      <EmptyState
        title={t('empty_title')}
        action={
          <LinkButton to={paths.parentPeople()} variant="secondary">
            {t('people_action')}
          </LinkButton>
        }
      >
        {t('empty_body')}
      </EmptyState>
    );
  }

  return (
    <div className={styles.body}>
      {/* Hidden by CSS while none of its parts has anything to show. */}
      <div className={styles.queue}>
        <h2>{t('queue_title')}</h2>
        <div className={styles.items}>
          <ReadyPlans overview={overview} />
          <Slot name="parent-overview-requests" props={{ overview, onChanged }} />
          <Slot name="parent-overview-extras" props={{ overview }} />
          <Shortfalls overview={overview} />
        </div>
      </div>
      <Accounts kids={overview.kids} />
    </div>
  );
}

function ReadyPlans({ overview }: { overview: Overview }) {
  const t = useT(overviewMessages);
  const { money, date } = useFormat();
  const plans = overview.kids.flatMap((kid) => kid.matured.map((plan) => ({ ...plan, kid })));
  if (plans.length === 0) return null;
  return (
    <section className={styles.part} aria-labelledby="ready-heading">
      <h3 id="ready-heading">{t('ready_heading')}</h3>
      <ul className={rows.rows} aria-label={t('ready_caption')}>
        {plans.map((plan) => (
          <li key={plan.plan_id} className={rows.row}>
            <Monogram name={plan.kid.display_name} size={36} />
            <div className={rows.main}>
              <p className={rows.title}>
                <LinkButton to={paths.parentPlan(plan.plan_id)} variant="quiet" className={rows.link}>
                  <UserText>{plan.name}</UserText>
                </LinkButton>
              </p>
              <p className={rows.title}>
                <LinkButton to={paths.parentKid(plan.kid.kid_id)} variant="quiet" className={rows.link}>
                  <UserText>{plan.kid.display_name}</UserText>
                </LinkButton>
                <span className={rows.sub}>{date(plan.matures_on)}</span>
              </p>
            </div>
            <Money agorot={plan.balance} format={money} className={rows.amount} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Shortfalls({ overview }: { overview: Overview }) {
  const t = useT(overviewMessages);
  const { money } = useFormat();
  const short = overview.kids.filter((kid) => kid.shortfall);
  if (short.length === 0) return null;
  return (
    <ul className={rows.rows}>
      {short.map((kid) => (
        <li key={kid.kid_id} className={rows.row}>
          <Monogram name={kid.display_name} size={36} />
          <div className={rows.main}>
            <p className={rows.title}>
              {t('short_line', {
                name: isolate(kid.display_name),
                amount: isolate(money(kid.min_saving - kid.pocket_money_deposited)),
              })}
            </p>
            <p className={rows.sub}>
              {t('short_detail', {
                done: isolate(money(kid.pocket_money_deposited)),
                min: isolate(money(kid.min_saving)),
              })}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
