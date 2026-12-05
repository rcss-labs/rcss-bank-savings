import type { DepositRequest } from '@/lib/api';

export const pendingRequest: DepositRequest = {
  id: 11,
  kid_id: 2,
  kid_name: 'Noa',
  plan_id: 7,
  plan_name: 'Bike',
  amount_agorot: 4000,
  source: 'pocket_money',
  note: 'Saturday money',
  status: 'pending',
  created_at: '2026-12-03T08:00:00Z',
  created_on: '2026-12-03',
  age_days: 2,
  decided_at: null,
  decided_by: null,
  decline_reason: '',
  ledger_entry_id: null,
  deposit_reversed: false,
  approve_by: '2026-12-31',
};

export const olderRequest: DepositRequest = {
  ...pendingRequest,
  id: 10,
  kid_id: 3,
  kid_name: 'Amit',
  plan_id: 8,
  plan_name: 'Trip',
  amount_agorot: 25000,
  source: 'external',
  note: '',
  created_at: '2026-12-01T08:00:00Z',
  created_on: '2026-12-01',
  age_days: 4,
};

export const todayRequest: DepositRequest = {
  ...pendingRequest,
  id: 12,
  amount_agorot: 1000,
  note: 'Extra',
  created_at: '2026-12-05T08:00:00Z',
  created_on: '2026-12-05',
  age_days: 0,
};
