import { useMemo, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { emblemFor, Stamp } from '@/art';
import {
  moneyFormMessages,
  PlanFacts,
  PlanLoader,
  type PreviewRow,
  StepFlow,
  useMoneyForm,
} from '@/features/money-forms';
import {
  approveDepositRequest,
  type DepositRequest,
  type DepositResult,
  listDepositRequests,
  type Plan,
  type PlanSummary,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { common, entries, errorMessage, errors, sourceKey, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { useNavigate, useSearchParam } from '@/lib/router';
import { Button, ErrorState, LinkButton, LoadingState, Money, Notice, Page, UserText } from '@/ui';
import NotFound from '../not-found';
import { DeclineDialog } from './DeclineDialog';
import { parentRequestsMessages } from './messages';

/** Only a path inside the parent area is a safe place to return to. */
function safeBack(raw: string | null): string {
  return raw === '/parent' || raw?.startsWith('/parent/') ? raw : paths.parentOverview();
}

/** The route /parent/requests/:requestId/approve. */
export function ApproveRequest() {
  const requestId = Number(useParams().requestId);
  const t = useT(parentRequestsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const back = safeBack(useSearchParam('back'));
  // There is no endpoint for one request; the list holds all of them, whatever their status.
  const loaded = useLoad(
    async (signal) => (await listDepositRequests({}, signal)).find((request) => request.id === requestId),
    [requestId],
  );

  if (loaded.status === 'error' && loaded.error) {
    return (
      <Page title={t('approve_title')}>
        <ErrorState
          title={errorMessage(tErrors, loaded.error)}
          onRetry={loaded.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (loaded.status !== 'ready') {
    return (
      <Page title={t('approve_title')}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  if (!loaded.data) return <NotFound />;
  const request = loaded.data;
  if (request.status !== 'pending') {
    return (
      <Page title={t('approve_title')}>
        <Notice tone="info">{t('approve_already_handled')}</Notice>
        <BackLink back={back} />
      </Page>
    );
  }
  return (
    <PlanLoader planId={request.plan_id} title={t('approve_title')}>
      {(plan, summary, kidName) => (
        <ApproveBody request={request} plan={plan} summary={summary} kidName={kidName} back={back} />
      )}
    </PlanLoader>
  );
}

const backLabelOf = (t: (key: 'approve_back_overview' | 'approve_back_plan') => string, back: string) =>
  back === paths.parentOverview() ? t('approve_back_overview') : t('approve_back_plan');

function BackLink({ back }: { back: string }) {
  const t = useT(parentRequestsMessages);
  return (
    <LinkButton to={back} variant="secondary">
      {backLabelOf(t, back)}
    </LinkButton>
  );
}

function ApproveBody({
  request,
  plan,
  summary,
  kidName,
  back,
}: {
  request: DepositRequest;
  plan: Plan;
  summary: PlanSummary;
  kidName: string | undefined;
  back: string;
}) {
  const t = useT(parentRequestsMessages);
  const tEntries = useT(entries);
  const tMoney = useT(moneyFormMessages);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();
  const [declining, setDeclining] = useState<DepositRequest | null>(null);

  // The approval is exactly as asked: there is nothing to type, so the dry run starts at once.
  const input = useMemo(() => ({}), []);
  const form = useMoneyForm<object, DepositResult>({
    input,
    debounceMs: 0,
    preview: () => approveDepositRequest(request.id, { dryRun: true }),
    commit: (_input, idempotencyKey) => approveDepositRequest(request.id, { idempotencyKey }),
  });

  const result = form.preview.result;
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const facts: PreviewRow[] = [
    { label: t('request_kid'), value: <UserText>{request.kid_name}</UserText> },
    { label: t('request_plan'), value: <UserText>{request.plan_name}</UserText> },
    { label: t('request_amount'), value: money(request.amount_agorot) },
    { label: t('request_source'), value: tEntries(sourceKey(request.source)) },
    {
      label: t('request_note'),
      value: request.note ? <UserText>{request.note}</UserText> : t('request_none'),
    },
    { label: t('request_date'), value: format.date(request.created_on) },
  ];
  const outcome: PreviewRow[] = [];
  if (result) {
    if (plan.monthly_cap_agorot !== null && result.monthly_cap_remaining_agorot !== null) {
      outcome.push({
        label: t('approve_monthly_cap_left'),
        value: money(result.monthly_cap_remaining_agorot),
      });
    }
    if (plan.total_cap_agorot !== null && result.total_cap_remaining_agorot !== null) {
      outcome.push({ label: t('approve_total_cap_left'), value: money(result.total_cap_remaining_agorot) });
    }
    outcome.push({
      label: t('approve_new_balance'),
      value: money(result.balance_after_agorot),
      emphasis: true,
    });
  }

  const failure = form.confirmError?.code ?? form.preview.error?.code;
  const keepsRequest = failure === 'cap_exceeded' || failure === 'source_not_accepted';
  const backLabel = backLabelOf(t, back);
  const stamp = (
    <Stamp
      emblem={emblemFor({ name: plan.name, goal_name: plan.goal_name, is_goal: plan.is_goal })}
      size={56}
    />
  );

  return (
    <>
      <StepFlow<DepositResult>
        title={t('approve_title')}
        back={{ to: back, label: backLabel }}
        stamp={stamp}
        subtitle={`${tMoney('about_into', { plan: isolate(plan.name) })}, ${isolate(request.kid_name)}`}
        cancelTo={back}
        done={{ to: back, label: backLabel }}
        form={form}
        review={{
          title: t('request_heading'),
          rows: [...facts, ...outcome],
          note: t('approve_fixed'),
          confirmLabel: t('approve_confirm'),
        }}
        receipt={(recorded) => ({
          title: t('approved_title'),
          rows: facts,
          totalLabel: t('approve_new_balance'),
          total: money(recorded.balance_after_agorot),
          foot: t('approved_foot'),
          stamp,
        })}
        aside={(_step, recorded) => (
          <PlanFacts
            plan={plan}
            summary={summary}
            kidName={kidName}
            after={(recorded ?? result)?.balance_after_agorot}
          />
        )}
        errorTexts={{
          request_not_pending: t('approve_already_handled'),
          cap_exceeded: t('approve_cap_exceeded'),
          source_not_accepted: t('approve_source_not_accepted'),
          plan_not_active: t('approve_plan_not_active'),
        }}
        errorActions={
          failure === 'request_not_pending' ? (
            <BackLink back={back} />
          ) : keepsRequest ? (
            <div>
              <Button variant="secondary" onClick={() => setDeclining(request)}>
                {t('decline')}
              </Button>
            </div>
          ) : null
        }
      />
      <DeclineDialog
        request={declining}
        onClose={() => setDeclining(null)}
        onChanged={(declined) => {
          show(t(declined === 'declined' ? 'declined_done' : 'approve_already_handled'));
          navigate(back);
        }}
      />
    </>
  );
}
