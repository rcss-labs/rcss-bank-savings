/** The date `months` calendar months after `iso` (YYYY-MM-DD), clamped to the end of a shorter month. */
export function addMonthsClamped(iso: string, months: number): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`;
}

// Mirrors simulationMonthsLeft in api/internal/service/insights.go; keep the two in step.
export const MAX_SIMULATION_MONTHS = 600;

/** Whole months from `today` to `maturesOn`, at least 1: the longest run the simulator will use (as the server counts it). */
export function wholeMonthsLeft(today: string, maturesOn: string): number {
  let months = 0;
  while (months < MAX_SIMULATION_MONTHS && addMonthsClamped(today, months + 1) <= maturesOn) months += 1;
  return Math.max(months, 1);
}
