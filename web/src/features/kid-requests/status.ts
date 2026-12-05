import type { DepositRequest, RequestSource } from '@/lib/api';
import type { TagTone } from '@/ui';
import type { KidRequestsKey } from './messages';

export type StatusView = { key: KidRequestsKey; tone: TagTone };

/** How a request's state is said to the kid: a reversed deposit stays "deposited" on the server. */
export function statusView(request: Pick<DepositRequest, 'status' | 'deposit_reversed'>): StatusView {
  switch (request.status) {
    case 'pending':
      return { key: 'status_pending', tone: 'accent' };
    case 'deposited':
      return request.deposit_reversed
        ? { key: 'status_reversed', tone: 'warning' }
        : { key: 'status_deposited', tone: 'positive' };
    case 'declined':
      return { key: 'status_declined', tone: 'negative' };
    case 'cancelled':
      return { key: 'status_cancelled', tone: 'neutral' };
    case 'expired':
      return { key: 'status_expired', tone: 'neutral' };
  }
}

/** The kid-facing name of a source: the request form says "Gift money" where the ledger says "Other". */
export const sourceMessageKey = (source: RequestSource): KidRequestsKey => `source_${source}`;
