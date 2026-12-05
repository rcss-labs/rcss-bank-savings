import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import type { SlotProps } from '@/app/slots';
import type { AwardWaiting, Liability, OverviewKid } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Button, Card, type Column, DataList, LinkButton, Money, UserText } from '@/ui';
import { slotMessages } from './messages';
import styles from './parent-reward-slots.module.css';

/** Line-drawn star on the 24 px grid, like the navigation icons. */
function StarIcon() {
  return (
    <svg className={styles.starIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </svg>
  );
}

/** Parent Plan: a link to the bonus form, always shown; unavailable with its reason off an active plan. */
export function RecordBonusAction({ plan, summary }: SlotProps['parent-plan-actions']) {
  const t = useT(slotMessages);
  const reasonId = `bonus-reason-${plan.id}`;
  if (summary.status === 'active') {
    return (
      <div className={styles.action}>
        <LinkButton to={paths.parentPlanBonus(plan.id)} variant="secondary">
          <StarIcon />
          {t('action_bonus')}
        </LinkButton>
      </div>
    );
  }
  return (
    <div className={styles.action}>
      <Button
        variant="secondary"
        aria-disabled="true"
        aria-describedby={reasonId}
        onClick={(event) => event.preventDefault()}
      >
        <StarIcon />
        {t('action_bonus')}
      </Button>
      <span id={reasonId} className={styles.reason}>
        {t('action_bonus_reason')}
      </span>
    </div>
  );
}

type WaitingRow = AwardWaiting & { kid_id: number; kid_name: string };

const waitingRows = (kids: OverviewKid[]): WaitingRow[] =>
  kids.flatMap((kid) =>
    kid.awards_waiting.map((award) => ({ ...award, kid_id: kid.kid_id, kid_name: kid.display_name })),
  );

/** Parent Overview: a heading and a list of the bonuses that wait for a decision; nothing when none does. */
export function OverviewAwards({ overview }: SlotProps['parent-overview-extras']) {
  const t = useT(slotMessages);
  const format = useFormat();
  const rows = waitingRows(overview.kids);
  if (rows.length === 0) return null;

  const reasonText = (reason: AwardWaiting['reason']) =>
    reason === 'monthly_limit'
      ? t('reason_monthly_limit')
      : reason === 'no_plan'
        ? t('reason_no_plan')
        : t('reason_other');

  const columns: Column<WaitingRow>[] = [
    {
      key: 'kid',
      header: t('col_kid'),
      primary: true,
      cell: (row) => (
        <span className={styles.nameCell}>
          <UserText>{row.kid_name}</UserText>
        </span>
      ),
    },
    { key: 'what_for', header: t('col_what_for'), cell: (row) => <UserText>{row.title}</UserText> },
    {
      key: 'bonus',
      header: t('col_bonus'),
      align: 'end',
      cell: (row) => <Money agorot={row.bonus_agorot} format={format.money} />,
    },
    { key: 'why', header: t('col_why'), cell: (row) => reasonText(row.reason) },
  ];

  return (
    <section className={styles.section} aria-labelledby="overview-awards-heading">
      <div className={styles.headingRow}>
        <h2 id="overview-awards-heading">{t('overview_heading')}</h2>
        <AppLink to={paths.parentRewards('awards')} className={styles.link}>
          {t('overview_link')}
        </AppLink>
      </div>
      <DataList
        caption={t('overview_caption')}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.award_id}
        headingLevel={3}
      />
    </section>
  );
}

type KidBonusRow = Liability['bonuses']['kids'][number];

/** Parent Liability: the five bonus figures, the sentence about monthly limits, and the same per kid. */
export function LiabilityBonuses({ liability }: SlotProps['parent-liability-extras']) {
  const t = useT(slotMessages);
  const format = useFormat();
  const { bonuses } = liability;
  if (bonuses.kids.length === 0) return null;
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} />;

  const stats: { key: string; label: string; value: number }[] = [
    { key: 'paid_total', label: t('paid_total'), value: bonuses.paid_total },
    { key: 'paid_this_month', label: t('paid_this_month'), value: bonuses.paid_this_month },
    { key: 'waiting', label: t('waiting'), value: bonuses.waiting },
    { key: 'next_month_possible', label: t('next_month_possible'), value: bonuses.next_month_possible },
    {
      key: 'next_month_automatic_max',
      label: t('next_month_automatic_max'),
      value: bonuses.next_month_automatic_max,
    },
  ];

  // Two related figures share a cell, each labelled inside it, so the table stays at five columns.
  const pair = (label: string, agorot: number) => (
    <span className={styles.pair}>
      <span className={styles.pairLabel}>{label}</span>
      {money(agorot)}
    </span>
  );

  const columns: Column<KidBonusRow>[] = [
    {
      key: 'kid',
      header: t('col_kid'),
      primary: true,
      cell: (kid) => (
        <span className={styles.nameCell}>
          <UserText>{kid.kid_name}</UserText>
        </span>
      ),
    },
    { key: 'limit', header: t('col_limit'), align: 'end', cell: (kid) => money(kid.monthly_limit) },
    {
      key: 'paid',
      header: t('col_paid'),
      align: 'end',
      cell: (kid) => (
        <>
          {pair(t('paid_so_far_short'), kid.paid_total)}
          {pair(t('this_month_short'), kid.paid_this_month)}
        </>
      ),
    },
    { key: 'waiting', header: t('col_waiting'), align: 'end', cell: (kid) => money(kid.waiting) },
    {
      key: 'next',
      header: t('col_next'),
      align: 'end',
      cell: (kid) => (
        <>
          {pair(t('at_most_short'), kid.next_month_possible)}
          {pair(t('without_approval_short'), kid.next_month_automatic_max)}
        </>
      ),
    },
  ];

  return (
    <section className={styles.section} aria-labelledby="liability-bonuses-heading">
      <h2 id="liability-bonuses-heading">{t('liability_heading')}</h2>
      <Card>
        <dl className={styles.figures}>
          {stats.map((stat) => (
            <div key={stat.key} className={styles.stat}>
              <dt className={styles.statLabel}>{stat.label}</dt>
              <dd className={styles.statValue}>{money(stat.value)}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.muted}>{t('limits_sentence')}</p>
      </Card>
      <DataList
        caption={t('kids_caption')}
        columns={columns}
        rows={bonuses.kids}
        rowKey={(kid) => kid.kid_id}
        headingLevel={3}
      />
    </section>
  );
}
