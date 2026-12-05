import { seed } from './seed/seed';

export default async function globalSetup(): Promise<void> {
  // E2E_REUSE_SEED=1 re-runs specs against a stack that is already seeded (for working on a spec); never in `make e2e`.
  if (process.env.E2E_REUSE_SEED === '1') return;
  await seed();
}
