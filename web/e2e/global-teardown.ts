// The stack and its in-memory database are removed by `make e2e` (docker compose down --volumes), and
// nothing else is left on disk, so there is nothing to clean up here.
export default async function globalTeardown(): Promise<void> {}
