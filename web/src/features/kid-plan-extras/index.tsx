import type { SlotProps } from '@/app/slots';
import { emblemFor, emblemVars } from '@/art';
import { getEarnings, getForecast } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { EarningsCard } from './EarningsCard';
import { ForecastCard } from './ForecastCard';
import styles from './PlanExtras.module.css';
import { Simulator } from './Simulator';

/**
 * The kid's plan extras: what the plan earned by itself, the goal forecast and the what-if simulator.
 * Each part loads on its own and a switched-off feature hides only its own part.
 */
export default function KidPlanExtras({ plan, summary }: SlotProps['kid-plan-extras']) {
  const active = plan.status === 'active';
  const forecastApplies = active && plan.is_goal && plan.goal_amount_agorot !== null;

  const earnings = useLoad((signal) => getEarnings(plan.kid_id, signal), [plan.kid_id]);
  const forecast = useLoad(
    async (signal) => (forecastApplies ? getForecast(plan.id, signal) : null),
    [plan.id, forecastApplies],
  );

  // The simulator starts from the forecast's average, so it waits for the forecast to settle.
  const simulatorReady = active && forecast.status !== 'loading';
  const emblem = emblemFor({ name: plan.name, goal_name: plan.goal_name, is_goal: plan.is_goal });

  return (
    <div className={styles.extras} style={emblemVars(emblem)}>
      <div className={styles.pair}>
        <ForecastCard plan={plan} state={forecast} />
        <EarningsCard plan={plan} summary={summary} state={earnings} />
      </div>
      {simulatorReady ? (
        <Simulator
          plan={plan}
          summary={summary}
          emblem={emblem}
          averageAgorot={forecast.data?.average_monthly_deposit ?? 0}
        />
      ) : null}
    </div>
  );
}
