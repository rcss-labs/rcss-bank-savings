import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { getLiability, type Liability } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  type Column,
  DataList,
  EmptyState,
  ErrorState,
  LoadingState,
  Money,
  Notice,
  Page,
  Tag,
  UserText,
} from '@/ui';
import { liabilityMessages } from './messages';
import styles from './parent-liability.module.css';

type PlanRow = Liability['plans'][number];

export default function ParentLiability() {
  const t = useT(liabilityMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const { status, data, error, reload } = useLoad((signal) => getLiability(signal), []);

  if (status === 'error') {
    return (
      <Page title={t('title')} tone="brand">
        <ErrorState
          title={errorMessage(tErrors, error ?? { code: 'unknown', status: 0 })}
          onRetry={reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }

  if (!data) {
    return (
      <Page title={t('title')} tone="brand">
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }

  return <LiabilityContent liability={data} />;
}

function LiabilityContent({ liability }: { liability: Liability }) {
  const t = useT(liabilityMessages);
  const fmt = useFormat();
  const { totals, plans } = liability;

  const money = (agorot: number) => <Money agorot={agorot} format={fmt.money} />;

  // Each projection cell stacks the before-tax figure over the after-tax one, so the table keeps six columns.
  const figures = (beforeTax: number, afterTax: number) => (
    <>
      <span>
        <span className={styles.beforeTax}>{t('before_tax')}</span> {money(beforeTax)}
      </span>
      <span className={styles.afterTax}>
        {t('after_tax')} {money(afterTax)}
      </span>
    </>
  );

  const columns: Column<PlanRow>[] = [
    {
      key: 'kid',
      header: t('kid'),
      cell: (plan) => (
        <AppLink to={paths.parentKid(plan.kid_id)} className={`${styles.link} ${styles.kidLink}`}>
          <UserText>{plan.kid_name}</UserText>
        </AppLink>
      ),
    },
    {
      key: 'plan',
      header: t('plan'),
      primary: true,
      cell: (plan) => (
        <AppLink to={paths.parentPlan(plan.plan_id)} className={`${styles.link} ${styles.planLink}`}>
          <UserText>{plan.name}</UserText>
        </AppLink>
      ),
    },
    {
      key: 'owed_now',
      header: t('owed_today_col'),
      cell: (plan) => figures(plan.owed_now, plan.owed_now_after_tax),
      align: 'end',
    },
    {
      key: 'at_maturity_no_deposits',
      header: t('end_no_deposits_col'),
      cell: (plan) => figures(plan.at_maturity_no_deposits, plan.at_maturity_no_deposits_after_tax),
      align: 'end',
    },
    {
      key: 'at_maturity_with_deposits',
      header: t('end_with_deposits_col'),
      cell: (plan) => figures(plan.at_maturity_with_deposits, plan.at_maturity_with_deposits_after_tax),
      align: 'end',
    },
    {
      key: 'note',
      header: t('note'),
      cell: (plan) => (plan.no_monthly_cap ? <Tag tone="warning">{t('no_monthly_cap')}</Tag> : null),
    },
  ];

  const rows = [
    ['owed_today', totals.owed_now, totals.owed_now_after_tax],
    ['at_end_no_deposits', totals.at_maturity_no_deposits, totals.at_maturity_no_deposits_after_tax],
    ['at_end_with_deposits', totals.at_maturity_with_deposits, totals.at_maturity_with_deposits_after_tax],
  ] as const;
  const largest = Math.max(...rows.map(([, beforeTax]) => beforeTax));
  const share = (agorot: number) => (largest > 0 ? Math.round((agorot * 100) / largest) : 0);

  const band = (
    <>
      <p className={styles.subtitle}>{t('subtitle')}</p>
      <div className={styles.totals}>
        {rows.map(([heading, beforeTax, afterTax]) => (
          <div key={heading}>
            <div className={styles.totalHead}>
              <h2>{t(heading)}</h2>
              <div>
                <span className={styles.after}>{t('before_tax')}</span>{' '}
                <Money agorot={beforeTax} format={fmt.money} className={styles.figure} />
              </div>
            </div>
            <div className={styles.bar} aria-hidden="true">
              <div data-bar="" style={{ inlineSize: `${share(beforeTax)}%` }} />
            </div>
            <div className={styles.after}>
              {t('after_tax')} {money(afterTax)}
            </div>
          </div>
        ))}
      </div>
    </>
  );

  return (
    <Page title={t('title')} tone="brand" band={band}>
      <p className={styles.explain}>{t('explain')}</p>
      {totals.no_monthly_cap ? (
        <Notice tone="warning" className={styles.notice}>
          {t('no_cap_warning')}
        </Notice>
      ) : null}
      <h2 className={styles.byPlan}>{t('by_plan')}</h2>
      <div className={styles.plans}>
        <DataList
          caption={t('by_plan')}
          columns={columns}
          rows={plans}
          rowKey={(plan) => plan.plan_id}
          empty={<EmptyState title={t('empty_title')}>{t('empty_hint')}</EmptyState>}
        />
      </div>
      <Slot name="parent-liability-extras" props={{ liability }} />
    </Page>
  );
}
