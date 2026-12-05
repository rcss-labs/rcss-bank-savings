import { accountsFor, apiAs, seed } from './seed/seed';

/**
 * The reminder card starts on the bank's reminder start day (15 by default), so a run would see the card or not
 * depending on the date. The specs need it on every day, so the start day is set to 1 through the API.
 */
async function startRemindersOnTheFirst(): Promise<void> {
  const { parent: account } = accountsFor('phone-en');
  const parent = await apiAs(account.username, account.password);
  try {
    const read = await parent.get('/api/v1/rewards/settings');
    const { bank } = (await read.json()) as { bank: Record<string, unknown> };
    const saved = await parent.put('/api/v1/rewards/settings', { data: { ...bank, reminder_start_day: 1 } });
    if (!saved.ok()) throw new Error(`setting reminder_start_day answered ${saved.status()}`);
  } finally {
    await parent.dispose();
  }
}

export default async function globalSetup(): Promise<void> {
  // E2E_REUSE_SEED=1 re-runs specs against a stack that is already seeded (for working on a spec); never in `make e2e`.
  if (process.env.E2E_REUSE_SEED !== '1') await seed();
  await startRemindersOnTheFirst();
}
