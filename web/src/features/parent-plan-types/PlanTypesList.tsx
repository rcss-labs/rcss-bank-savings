import { useState } from 'react';
import { paths } from '@/app/paths';
import { listPlanTypes, type PlanType, updatePlanType } from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { type Formatter, useFormat } from '@/lib/format';
import { common, errorMessage, errors, type Translator, terms as termsCatalog, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  type Column,
  DataList,
  Dialog,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  Money,
  Notice,
  Page,
  Tag,
  UserText,
} from '@/ui';
import { type PlanTypesKey, planTypesMessages } from './messages';
import styles from './PlanTypesList.module.css';

type T = Translator<PlanTypesKey>;

function RatesCell({ type, t, f }: { type: PlanType; t: T; f: Formatter }) {
  const hasBonus = type.bonus_months > 0;
  return (
    <>
      <div>
        {hasBonus
          ? t('rates_bonus', {
              rate: f.percent(type.bonus_rate_bp),
              base: f.percent(type.base_rate_bp),
              count: type.bonus_months,
            })
          : t('rates_flat', { rate: f.percent(type.base_rate_bp) })}
      </div>
      <div className={styles.secondary}>{f.months(type.term_months)}</div>
    </>
  );
}

function CapLine({
  label,
  noCap,
  agorot,
  f,
}: {
  label: string;
  noCap: string;
  agorot: number | null;
  f: Formatter;
}) {
  if (agorot === null) return <div>{noCap}</div>;
  return (
    <div>
      {label} <Money agorot={agorot} format={f.money} tone="plain" />
    </div>
  );
}

function WithdrawalCell({ type, t, f }: { type: PlanType; t: T; f: Formatter }) {
  const tTerms = useT(termsCatalog);
  return (
    <>
      <div>
        {type.withdrawal_rule === 'penalty'
          ? t('penalty_short', { count: type.penalty_months })
          : tTerms(type.withdrawal_rule === 'locked' ? 'rule_locked' : 'rule_free')}
      </div>
      <div className={styles.secondary}>
        {type.tax_rate_bp > 0
          ? tTerms('sentence_tax', { rate: f.percent(type.tax_rate_bp) })
          : tTerms('sentence_no_tax')}
      </div>
    </>
  );
}

export function PlanTypesList() {
  const t = useT(planTypesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const f = useFormat();
  const state = useLoad((signal) => listPlanTypes(signal), []);
  const [confirming, setConfirming] = useState<PlanType | null>(null);

  const change = useAction(async (type: PlanType) => {
    await updatePlanType(type.id, { offered: !type.offered });
    setConfirming(null);
    state.reload();
  });

  const closeDialog = () => {
    setConfirming(null);
    change.reset();
  };

  const newButton = <LinkButton to={paths.parentPlanTypeNew()}>{t('new_button')}</LinkButton>;

  if (state.status === 'error' && state.error) {
    return (
      <Page title={t('title_list')} actions={newButton}>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, state.error)}
          onRetry={state.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (!state.data) {
    return (
      <Page title={t('title_list')} actions={newButton}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }

  const columns: Column<PlanType>[] = [
    {
      key: 'name',
      header: t('col_name'),
      primary: true,
      cell: (type) => (
        <UserText as="strong" className={styles.name}>
          {type.name}
        </UserText>
      ),
    },
    { key: 'rates', header: t('col_rates'), cell: (type) => <RatesCell type={type} t={t} f={f} /> },
    {
      key: 'caps',
      header: t('col_limits'),
      cell: (type) => (
        <>
          <CapLine
            label={t('limit_monthly')}
            noCap={t('no_monthly_cap_line')}
            agorot={type.monthly_cap_agorot}
            f={f}
          />
          <CapLine
            label={t('limit_total')}
            noCap={t('no_total_cap_line')}
            agorot={type.total_cap_agorot}
            f={f}
          />
        </>
      ),
    },
    {
      key: 'withdrawal',
      header: t('col_withdrawal'),
      cell: (type) => <WithdrawalCell type={type} t={t} f={f} />,
    },
    {
      key: 'status',
      header: t('col_status'),
      cell: (type) => (
        <div className={styles.tags}>
          <Tag tone="accent">{type.is_goal ? t('kind_goal') : t('kind_long_term')}</Tag>
          <Tag tone={type.offered ? 'positive' : 'neutral'}>
            {type.offered ? t('offered') : t('not_offered')}
          </Tag>
        </div>
      ),
    },
  ];

  return (
    <Page title={t('title_list')} actions={newButton}>
      <p className={styles.hint}>{t('list_hint')}</p>
      <div className={styles.list}>
        <DataList
          caption={t('list_caption')}
          columns={columns}
          rows={state.data}
          rowKey={(type) => type.id}
          headingLevel={2}
          actionsHeader={t('actions_header')}
          rowAction={(type) => (
            <>
              <LinkButton
                variant="secondary"
                to={paths.parentPlanType(type.id)}
                aria-label={t('edit_named', { name: isolate(type.name) })}
              >
                {t('edit')}
              </LinkButton>
              <Button
                variant="secondary"
                aria-label={t(type.offered ? 'stop_offering_named' : 'offer_again_named', {
                  name: isolate(type.name),
                })}
                onClick={() => setConfirming(type)}
              >
                {t(type.offered ? 'stop_offering' : 'offer_again')}
              </Button>
            </>
          )}
          empty={<EmptyState title={t('empty_title')}>{t('empty_hint')}</EmptyState>}
        />
      </div>
      <Dialog
        open={confirming !== null}
        onClose={closeDialog}
        title={
          confirming
            ? t(confirming.offered ? 'stop_title' : 'offer_title', { name: isolate(confirming.name) })
            : ''
        }
        closeLabel={t('close')}
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog}>
              {tCommon('cancel')}
            </Button>
            <Button
              variant={confirming?.offered ? 'danger' : 'primary'}
              pending={change.pending}
              onClick={() => confirming && void change.run(confirming)}
            >
              {confirming ? t(confirming.offered ? 'stop_offering' : 'offer_again') : ''}
            </Button>
          </>
        }
      >
        {confirming ? <p>{t(confirming.offered ? 'stop_body' : 'offer_body')}</p> : null}
        {change.error ? <Notice tone="error">{errorMessage(tErrors, change.error)}</Notice> : null}
      </Dialog>
    </Page>
  );
}
