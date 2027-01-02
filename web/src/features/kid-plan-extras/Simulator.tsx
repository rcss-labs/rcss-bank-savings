import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Emblem } from '@/art';
import { GrowthChart } from '@/charts';
import { ApiError, getSimulation, type Plan, type PlanSummary, type Simulation } from '@/lib/api';
import { unexpected } from '@/lib/async/unexpected';
import { amountText, formatPercentBP, parseMoney, useFormat } from '@/lib/format';
import { errorMessage, errors, useLanguage, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { LoadingState, MoneyInput, Notice } from '@/ui';
import { planExtrasMessages } from './messages';
import { addMonthsClamped, wholeMonthsLeft } from './monthsLeft';
import styles from './PlanExtras.module.css';

const DEBOUNCE_MS = 250;
const DEPOSIT_STEP_SHEKELS = 5;
const DEPOSIT_STEP_AGOROT = DEPOSIT_STEP_SHEKELS * 100;
const FALLBACK_DEPOSIT_MAX_AGOROT = 50_000; // 500 shekels when the plan has no monthly cap
const AVERAGE_MULTIPLE = 10;

/** The most the deposit slider offers: the monthly cap, else ten times the average (at least 500 shekels). */
function depositMaxAgorot(plan: Plan, averageAgorot: number): number {
  if (plan.monthly_cap_agorot !== null) return plan.monthly_cap_agorot;
  const wanted = Math.max(FALLBACK_DEPOSIT_MAX_AGOROT, averageAgorot * AVERAGE_MULTIPLE);
  return Math.ceil(wanted / DEPOSIT_STEP_AGOROT) * DEPOSIT_STEP_AGOROT;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

type Props = {
  plan: Plan;
  summary: PlanSummary;
  emblem: Emblem;
  /** The forecast's average monthly deposit in agorot, or 0 when there is none. */
  averageAgorot: number;
};

/** The what-if: nothing is saved; every request is a GET. */
export function Simulator({ plan, summary, emblem, averageAgorot }: Props) {
  const t = useT(planExtrasMessages);
  const tErrors = useT(errors);
  const f = useFormat();
  const { lang } = useLanguage();
  const ids = { deposit: useId(), months: useId() };

  const depositMax = depositMaxAgorot(plan, averageAgorot);
  // What the field holds may exceed the most; the request and the slider use the clamped value.
  const [depositTyped, setDepositTyped] = useState(() => clamp(averageAgorot, 0, depositMax));
  const deposit = clamp(depositTyped, 0, depositMax);
  const depositSliderMax = Math.floor(depositMax / DEPOSIT_STEP_AGOROT) * DEPOSIT_STEP_AGOROT;
  const [months, setMonths] = useState(() => wholeMonthsLeft(summary.today, plan.matures_on));
  const [monthsDraft, setMonthsDraft] = useState<string | null>(null);
  const [result, setResult] = useState<Simulation | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const attempted = useRef(false);

  const monthsMax = result?.max_months ?? wholeMonthsLeft(summary.today, plan.matures_on);
  const monthsUsed = Math.min(months, monthsMax);

  // The request waits for the sliders to rest; an answer for an older position is never shown.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(
      () => {
        attempted.current = true;
        getSimulation(plan.id, deposit, monthsUsed, controller.signal).then(
          (answer) => {
            if (controller.signal.aborted) return;
            setResult(answer);
            setError(null);
            setLoading(false);
          },
          (caught: unknown) => {
            if (controller.signal.aborted) return;
            setError(caught instanceof ApiError ? caught : unexpected(caught));
            setLoading(false);
          },
        );
      },
      attempted.current ? DEBOUNCE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [plan.id, deposit, monthsUsed]);

  const parseDeposit = useCallback((raw: string) => parseMoney(raw), []);

  if (error?.code === 'feature_disabled') return null;

  const depositOver = depositTyped > depositMax;
  const monthsOver = months > monthsMax;
  const depositText = t('sim_deposit_value', { amount: isolate(f.money(deposit)) });
  const monthsText = t('sim_months_value', {
    months: f.months(monthsUsed),
    date: isolate(f.date(addMonthsClamped(summary.today, monthsUsed), 'month')),
  });

  return (
    <section className={styles.whatIf} aria-labelledby={`${ids.deposit}-heading`}>
      <h2 id={`${ids.deposit}-heading`} className={styles.heading}>
        {t('sim_title')}
      </h2>
      <p className={styles.sub}>{t('sim_intro')}</p>

      {result ? (
        <p className={`${styles.resultMain} ${loading ? styles.stale : ''}`} aria-busy={loading}>
          {t('sim_result_final', { amount: isolate(f.money(result.final_balance)) })}
        </p>
      ) : error ? null : (
        <LoadingState label={t('loading')} />
      )}

      <div className={styles.controls}>
        <div className={styles.control}>
          <div className={styles.controlHead}>
            <label htmlFor={ids.deposit} className={styles.controlLabel}>
              {t('sim_deposit_label')}
            </label>
            <output htmlFor={ids.deposit} className={styles.controlValue}>
              {depositText}
            </output>
          </div>
          <div className={styles.controlRow}>
            <input
              id={ids.deposit}
              type="range"
              className={styles.slider}
              min={0}
              max={depositSliderMax / 100}
              step={DEPOSIT_STEP_SHEKELS}
              value={deposit / 100}
              aria-valuetext={depositText}
              onChange={(event) => setDepositTyped(Math.round(Number(event.target.value) * 100))}
            />
            <MoneyInput
              aria-label={t('sim_deposit_exact')}
              value={depositTyped}
              parse={parseDeposit}
              toText={amountText}
              aria-describedby={depositOver ? `${ids.deposit}-most` : undefined}
              onChange={(value) => {
                if (value !== null) setDepositTyped(value);
              }}
              onBlur={() => setDepositTyped(deposit)}
            />
          </div>
          {depositOver ? (
            <p id={`${ids.deposit}-most`} className={styles.most}>
              {t('sim_deposit_most', { max: isolate(f.money(depositMax)) })}
            </p>
          ) : null}
          <div className={styles.ends}>
            <span>{f.money(0)}</span>
            <span>{f.money(depositSliderMax)}</span>
          </div>
        </div>

        <div className={styles.control}>
          <div className={styles.controlHead}>
            <label htmlFor={ids.months} className={styles.controlLabel}>
              {t('sim_months_label')}
            </label>
            <output htmlFor={ids.months} className={styles.controlValue}>
              {monthsText}
            </output>
          </div>
          <div className={styles.controlRow}>
            <input
              id={ids.months}
              type="range"
              className={styles.slider}
              min={1}
              max={monthsMax}
              step={1}
              value={monthsUsed}
              aria-valuetext={monthsText}
              onChange={(event) => {
                setMonthsDraft(null);
                setMonths(Number(event.target.value));
              }}
            />
            <input
              type="number"
              inputMode="numeric"
              className={styles.number}
              aria-label={t('sim_months_exact')}
              min={1}
              max={monthsMax}
              step={1}
              value={monthsDraft ?? String(monthsUsed)}
              onChange={(event) => {
                setMonthsDraft(event.target.value);
                const typed = Number(event.target.value);
                if (event.target.value !== '' && Number.isInteger(typed) && typed >= 1) setMonths(typed);
              }}
              onBlur={() => {
                setMonthsDraft(null);
                setMonths(monthsUsed);
              }}
              aria-describedby={monthsOver ? `${ids.months}-most` : undefined}
            />
          </div>
          {monthsOver ? (
            <p id={`${ids.months}-most`} className={styles.most}>
              {t('sim_months_most', { max: f.months(monthsMax) })}
            </p>
          ) : null}
          <div className={styles.ends}>
            <span>{f.months(1)}</span>
            <span>{f.months(monthsMax)}</span>
          </div>
        </div>
      </div>

      {error ? (
        <Notice tone="error" title={t('sim_failed')}>
          {errorMessage(tErrors, error)}
        </Notice>
      ) : null}

      {result ? (
        <>
          <GrowthChart
            tone="sheet"
            emblem={emblem}
            history={[]}
            projection={result.points}
            goal={plan.goal_amount_agorot ?? undefined}
            maturesOn={plan.matures_on}
            legend={{ projection: t('sim_legend') }}
            description={t('sim_chart_description')}
          />
          <div className={`${styles.result} ${loading ? styles.stale : ''}`} aria-busy={loading}>
            <p className={styles.text}>
              {t('sim_result_parts', {
                deposits: isolate(f.money(result.deposits_added)),
                interest: isolate(f.money(result.interest_earned)),
              })}
            </p>
            {result.tax_rate_bp > 0 ? (
              <p className={styles.sub}>
                {t('sim_result_tax', {
                  rate: isolate(formatPercentBP(result.tax_rate_bp, lang)),
                  amount: isolate(f.money(result.final_after_tax)),
                })}
              </p>
            ) : null}
          </div>
          {result.limited_by_cap ? <Notice tone="info">{t('sim_capped')}</Notice> : null}
        </>
      ) : null}
    </section>
  );
}
