import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { Slot } from '@/app/slots';
import { getLiability, type Liability } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import {
  Card,
  type Column,
  DataList,
  DefinitionList,
  EmptyState,
  ErrorState,
  LoadingState,
  Money,
  Notice,
  Page,
  Tag,
  UserText,
  WarningIcon,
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
      <Page title={t('title')}>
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
      <Page title={t('title')}>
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
      {money(beforeTax)}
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
      cell: (plan) =>
        plan.no_monthly_cap ? (
          <Tag tone="warning">
            <WarningIcon />
            {t('no_monthly_cap')}
          </Tag>
        ) : null,
    },
  ];

  return (
    <Page title={t('title')}>
      <p className={styles.explain}>{t('subtitle')}</p>
      <div className={styles.totals}>
        <Card>
          <h2>{t('owed_today')}</h2>
          <DefinitionList
            items={[
              { term: t('before_tax'), description: money(totals.owed_now) },
              { term: t('after_tax'), description: money(totals.owed_now_after_tax), total: true },
            ]}
          />
        </Card>
        <Card>
          <h2>{t('at_end_no_deposits')}</h2>
          <DefinitionList
            items={[
              { term: t('before_tax'), description: money(totals.at_maturity_no_deposits) },
              {
                term: t('after_tax'),
                description: money(totals.at_maturity_no_deposits_after_tax),
                total: true,
              },
            ]}
          />
        </Card>
        <Card>
          <h2>{t('at_end_with_deposits')}</h2>
          <DefinitionList
            items={[
              { term: t('before_tax'), description: money(totals.at_maturity_with_deposits) },
              {
                term: t('after_tax'),
                description: money(totals.at_maturity_with_deposits_after_tax),
                total: true,
              },
            ]}
          />
        </Card>
      </div>
      <p className={styles.explain}>{t('explain')}</p>
      {totals.no_monthly_cap ? (
        <Notice tone="warning" className={styles.notice}>
          {t('no_cap_warning')}
        </Notice>
      ) : null}
      <Slot name="parent-liability-extras" props={{ liability }} />
      <h2>{t('by_plan')}</h2>
      <div className={styles.plans}>
        <DataList
          caption={t('by_plan')}
          columns={columns}
          rows={plans}
          rowKey={(plan) => plan.plan_id}
          empty={<EmptyState title={t('empty_title')}>{t('empty_hint')}</EmptyState>}
        />
      </div>
    </Page>
  );
}
