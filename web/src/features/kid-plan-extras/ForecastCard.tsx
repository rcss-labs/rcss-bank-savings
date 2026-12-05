import type { Forecast, Plan } from '@/lib/api';
import type { LoadState } from '@/lib/async/useLoad';
import { useFormat } from '@/lib/format';
import { translate, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Card, Tag } from '@/ui';
import { CardError } from './CardError';
import { planExtrasMessages } from './messages';
import styles from './PlanExtras.module.css';

const WEEK_FROM_DAYS = 14;
const DAYS_PER_WEEK = 7;

/** The goal forecast of an active goal plan; the caller loads it only for such a plan. */
export function ForecastCard({ plan, state }: { plan: Plan; state: LoadState<Forecast | null> }) {
  const t = useT(planExtrasMessages);
  const { lang } = useLanguage();
  const f = useFormat();
  if (state.status === 'error' && state.error) return <CardError error={state.error} />;
  const forecast = state.data;
  if (!forecast) return null;

  const amount = (agorot: number) => isolate(f.money(agorot));
  const sooner = (days: number) =>
    days >= WEEK_FROM_DAYS
      ? translate(planExtrasMessages, lang, 'sooner_weeks', { count: Math.round(days / DAYS_PER_WEEK) })
      : translate(planExtrasMessages, lang, 'sooner_days', { count: days });
  const headingId = `forecast-${plan.id}`;

  return (
    <Card className={styles.card} role="region" aria-labelledby={headingId}>
      <div className={styles.cardHead}>
        <h2 id={headingId} className={styles.heading}>
          {t('forecast_title')}
        </h2>
        {forecast.already_reached ? (
          <Tag tone="positive">{t('forecast_reached_tag')}</Tag>
        ) : (
          <Tag tone="neutral">{t('forecast_estimate')}</Tag>
        )}
      </div>
      {forecast.already_reached ? (
        <p className={styles.lead}>{t('forecast_reached')}</p>
      ) : forecast.reachable_before_end && forecast.reach_date ? (
        <>
          <p className={styles.lead}>
            {t('forecast_pace', {
              average: amount(forecast.average_monthly_deposit),
              goal: amount(forecast.goal_amount),
              date: isolate(f.date(forecast.reach_date)),
            })}
          </p>
          {forecast.days_sooner > 0 ? (
            <p className={styles.text}>
              {t('forecast_sooner', { extra: amount(forecast.extra), time: sooner(forecast.days_sooner) })}
            </p>
          ) : null}
          <p className={styles.sub}>
            {t('forecast_window', {
              count: forecast.window_months,
              date: isolate(f.date(forecast.matures_on)),
            })}
          </p>
        </>
      ) : forecast.monthly_needed !== null ? (
        <>
          <p className={styles.lead}>
            {t('forecast_unreachable', { date: isolate(f.date(forecast.matures_on)) })}
          </p>
          <p className={styles.text}>{t('forecast_needed', { needed: amount(forecast.monthly_needed) })}</p>
        </>
      ) : (
        <p className={styles.lead}>{t('forecast_capped')}</p>
      )}
    </Card>
  );
}
