import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { kidRequestsMessages } from '@/features/kid-requests/messages';
import type { Lang } from '../seed/seed';
import { continueToReview, leaveReceipt, translator } from './parent';
import { press } from './rewards';

/** The request fields the specs read from the API; everything shown is compared with these, never typed in. */
export type ApiRequest = {
  id: number;
  kid_id: number;
  kid_name: string;
  plan_id: number;
  plan_name: string;
  amount_agorot: number;
  source: 'pocket_money' | 'external';
  note: string;
  status: 'pending' | 'deposited' | 'declined' | 'cancelled' | 'expired';
  decline_reason: string;
  ledger_entry_id: number | null;
  approve_by: string | null;
};
export type ApiReminder = {
  show: boolean;
  state: 'ask' | 'waiting' | 'plain' | '';
  amount_agorot: number;
  urgency: string;
  days_left: number;
  plan_id: number | null;
  source: string;
};
export type ApiRequestOptions = {
  can_ask: boolean;
  reason: string;
  sources: string[];
  max_agorot: number | null;
  pending_agorot: number;
};

async function getJson<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  expect(response.ok(), `GET ${url} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

let counter = 0;
const key = () => `e2e-requests-${process.pid}-${Date.now()}-${counter++}`;

/** Every request of one kid, newest first, as the kid's own list gives them. */
export const requestsOf = (api: APIRequestContext, kidId: number) =>
  getJson<ApiRequest[]>(api, `/api/v1/kids/${kidId}/deposit-requests`);

/** The requests waiting for a parent, all kids, as the parent's list gives them. */
export const pendingRequests = (parentApi: APIRequestContext) =>
  getJson<ApiRequest[]>(parentApi, '/api/v1/deposit-requests?status=pending');

export const reminderOf = (api: APIRequestContext, kidId: number) =>
  getJson<ApiReminder>(api, `/api/v1/kids/${kidId}/reminder`);

export const requestOptionsOf = (api: APIRequestContext, planId: number) =>
  getJson<ApiRequestOptions>(api, `/api/v1/plans/${planId}/deposit-request-options`);

/** A request made by the kid through the API, the way the form does it. */
export async function askVia(
  kidApi: APIRequestContext,
  planId: number,
  amountAgorot: number,
  source: 'pocket_money' | 'external' = 'pocket_money',
  note = '',
): Promise<ApiRequest> {
  const response = await kidApi.post('/api/v1/deposit-requests', {
    data: { plan_id: planId, amount_agorot: amountAgorot, source, note },
    headers: { 'Idempotency-Key': key() },
  });
  expect(response.ok(), `POST /deposit-requests answered ${response.status()}`).toBe(true);
  return (await response.json()) as ApiRequest;
}

/** The dry-run of an approval: what the balance would be, read the way the approve screen reads it. */
export async function approvalPreview(
  parentApi: APIRequestContext,
  requestId: number,
): Promise<{ balance_after_agorot: number; monthly_cap_remaining_agorot: number | null }> {
  const response = await parentApi.post(`/api/v1/deposit-requests/${requestId}/approve?dry_run=true`, {
    headers: { 'Content-Type': 'application/json' },
  });
  expect(response.ok(), `dry-run approve answered ${response.status()}`).toBe(true);
  return (await response.json()) as {
    balance_after_agorot: number;
    monthly_cap_remaining_agorot: number | null;
  };
}

/**
 * A whole-text pattern for a sentence as the page shows it: direction marks may sit anywhere in it and a space
 * may be a no-break space (what the money format puts before or after the sign).
 */
export function wholeText(text: string): RegExp {
  const marks = '[\\u2066-\\u2069\\u200e\\u200f]*';
  const pieces = text
    .split(/\s+/)
    .map((word) => [...word].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(marks));
  return new RegExp(`^${marks}${pieces.join(`${marks}[\\s\\u00a0\\u202f]+${marks}`)}${marks}$`);
}

/** From the ask form's fields: Continue, Send on Review, then the receipt and its way back to the plan. */
export async function sendRequest(page: Page, lang: Lang, phone: boolean): Promise<void> {
  const t = translator(kidRequestsMessages, lang);
  await continueToReview(page, lang);
  await press(page.getByRole('button', { name: t('send'), exact: true }), phone, page);
  await leaveReceipt(page, t('sent_title'), t('back_to_plan'));
}
