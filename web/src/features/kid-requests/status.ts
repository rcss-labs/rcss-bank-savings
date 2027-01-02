import type { DepositRequest, RequestSource } from '@/lib/api';
import type { KidRequestsKey } from './messages';

/** How a request's state is said to the kid: a reversed deposit stays "deposited" on the server. */
export function statusKey(request: Pick<DepositRequest, 'status' | 'deposit_reversed'>): KidRequestsKey {
  if (request.status === 'deposited' && request.deposit_reversed) return 'status_reversed';
  return `status_${request.status}`;
}

/** The kid-facing name of a source: the request form says "Gift money" where the ledger says "Other". */
export const sourceMessageKey = (source: RequestSource): KidRequestsKey => `source_${source}`;
