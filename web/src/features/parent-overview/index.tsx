import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { getOverview, type Overview, type OverviewKid } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  CheckIcon,
  type Column,
  DataList,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  Money,
  Page,
  Tag,
  UserText,
  WarningIcon,
} from '@/ui';
import { overviewMessages } from './messages';
import styles from './parent-overview.module.css';

type ReadyPlan = OverviewKid['matured'][number] & { kid: OverviewKid };

export default function ParentOverview() {
  const t = useT(overviewMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const overview = useLoad((signal) => getOverview(signal), []);

  return (
    <Page
      title={t('title')}
      actions={
        <LinkButton to={paths.parentOpenPlan()} variant="primary">
          {t('open_plan')}
        </LinkButton>
      }
    >
      {overview.status === 'loading' ? <LoadingState label={tCommon('loading')} /> : null}
      {overview.status === 'error' && overview.error ? (
        <ErrorState
          title={errorMessage(tErrors, overview.error)}
          onRetry={overview.reload}
          retryLabel={tCommon('retry')}
        />
      ) : null}
      {overview.status === 'ready' && overview.data ? (
        <OverviewBody overview={overview.data} onChanged={overview.reload} />
      ) : null}
    </Page>
  );
}

function OverviewBody({ overview, onChanged }: { overview: Overview; onChanged: () => void }) {
  const t = useT(overviewMessages);
  const tCommon = useT(common);
  const { money, date } = useFormat();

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

  const readyPlans: ReadyPlan[] = overview.kids.flatMap((kid) =>
    kid.matured.map((plan) => ({ ...plan, kid })),
  );

  const kidColumns: Column<OverviewKid>[] = [
    {
      key: 'kid',
      header: t('col_name'),
      primary: true,
      cell: (kid) => (
        <LinkButton
          to={paths.parentKid(kid.kid_id)}
          variant="quiet"
          className={`${styles.kidLink} ${styles.nameLink}`}
        >
          <UserText>{kid.display_name}</UserText>
        </LinkButton>
      ),
    },
    {
      key: 'total',
      header: t('col_total'),
      cell: (kid) => <Money agorot={kid.total_saved} format={money} />,
    },
    {
      key: 'month',
      header: t('col_month'),
      cell: (kid) => (
        <>
          <Money agorot={kid.pocket_money_deposited} format={money} /> {tCommon('of')}{' '}
          <Money agorot={kid.min_saving} format={money} />
        </>
      ),
    },
    {
      key: 'status',
      header: t('col_status'),
      cell: (kid) =>
        kid.shortfall ? (
          <Tag tone="warning">
            <WarningIcon />
            {t('status_below')}
          </Tag>
        ) : (
          <Tag tone="positive">
            <CheckIcon />
            {t('status_met')}
          </Tag>
        ),
    },
    {
      key: 'ready',
      header: t('col_ready'),
      cell: (kid) =>
        kid.matured.length === 0 ? (
          tCommon('none')
        ) : (
          <ul className={styles.readyList}>
            {kid.matured.map((plan) => (
              <li key={plan.plan_id}>
                <LinkButton to={paths.parentPlan(plan.plan_id)} variant="quiet" className={styles.nameLink}>
                  <UserText>{plan.name}</UserText>
                </LinkButton>
                <span className={styles.readyLine}>
                  <Money agorot={plan.balance} format={money} />
                </span>
                <span className={styles.readyLine}>{date(plan.matures_on)}</span>
              </li>
            ))}
          </ul>
        ),
    },
  ];

  const readyColumns: Column<ReadyPlan>[] = [
    {
      key: 'kid',
      header: t('col_name'),
      primary: true,
      cell: (plan) => (
        <LinkButton
          to={paths.parentKid(plan.kid.kid_id)}
          variant="quiet"
          className={`${styles.kidLink} ${styles.nameLink}`}
        >
          <UserText>{plan.kid.display_name}</UserText>
        </LinkButton>
      ),
    },
    {
      key: 'plan',
      header: t('col_plan'),
      cell: (plan) => (
        <LinkButton to={paths.parentPlan(plan.plan_id)} variant="quiet" className={styles.nameLink}>
          <UserText>{plan.name}</UserText>
        </LinkButton>
      ),
    },
    {
      key: 'balance',
      header: t('col_balance'),
      cell: (plan) => <Money agorot={plan.balance} format={money} />,
    },
    { key: 'matured', header: t('col_matured'), cell: (plan) => date(plan.matures_on) },
  ];

  return (
    <div className={styles.body}>
      {readyPlans.length > 0 ? (
        <section className={styles.section} aria-labelledby="ready-heading">
          <h2 id="ready-heading">{t('ready_heading')}</h2>
          <DataList
            caption={t('ready_caption')}
            columns={readyColumns}
            rows={readyPlans}
            rowKey={(plan) => plan.plan_id}
          />
        </section>
      ) : null}
      <Slot name="parent-overview-requests" props={{ overview, onChanged }} />
      <section className={styles.section} aria-labelledby="kids-heading">
        <h2 id="kids-heading">{t('kids_heading')}</h2>
        <DataList
          caption={t('kids_caption')}
          columns={kidColumns}
          rows={overview.kids}
          rowKey={(kid) => kid.kid_id}
        />
      </section>
      <Slot name="parent-overview-extras" props={{ overview }} />
    </div>
  );
}
