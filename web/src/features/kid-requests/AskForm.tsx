import { useState } from 'react';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { emblemFor, Stamp } from '@/art';
import {
  AmountField,
  type AmountState,
  ChoiceError,
  listProblems,
  moneyFormMessages,
  StepFlow,
  useAmountError,
  useMoneyForm,
} from '@/features/money-forms';
import {
  type ApiError,
  type CreateDepositRequestInput,
  createDepositRequest,
  getPlan,
  getRequestOptions,
  type Plan,
  type RequestOptions,
  type RequestSource,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { amountText, MAX_AGOROT, useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { useSearchParam } from '@/lib/router';
import { ErrorState, Field, LoadingState, Money, Notice, Page, RadioGroup, TextArea, UserText } from '@/ui';
import NotFound from '../not-found';
import styles from './kid-requests.module.css';
import { kidRequestsMessages } from './messages';
import { sourceMessageKey } from './status';

const NOTE_MAX = 200;
/** Codes after which what the form was built from (the room, the sources, the switch) may have changed. */
const RELOAD_CODES = new Set([
  'request_exceeds_cap',
  'plan_not_active',
  'feature_disabled',
  'source_not_accepted',
]);

/** The route /plans/:planId/ask. */
export function AskForm() {
  const planId = Number(useParams().planId);
  const t = useT(kidRequestsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const loaded = useLoad(
    async (signal) => {
      const [plan, options] = await Promise.all([getPlan(planId, signal), getRequestOptions(planId, signal)]);
      return { plan, options };
    },
    [planId],
  );

  if (loaded.data) {
    return (
      <AskFormBody plan={loaded.data.plan} options={loaded.data.options} reloadOptions={loaded.reload} />
    );
  }
  if (loaded.status === 'error' && loaded.error) {
    if (loaded.error.code === 'not_found') return <NotFound />;
    return (
      <Page title={t('ask_title')} back={{ to: paths.kidPlan(planId), label: t('back_to_plan') }}>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, loaded.error)}
          onRetry={loaded.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  return (
    <Page title={t('ask_title')}>
      <LoadingState label={t('loading')} />
    </Page>
  );
}

type BodyProps = { plan: Plan; options: RequestOptions; reloadOptions(): void };

/** The amount in the address is in agorot; anything else is ignored. */
function prefilledAmount(raw: string | null): AmountState {
  const agorot = raw !== null && /^\d+$/.test(raw) ? Number(raw) : 0;
  if (!Number.isSafeInteger(agorot) || agorot > MAX_AGOROT) return { value: null, raw: '' };
  return agorot > 0 ? { value: agorot, raw: amountText(agorot) } : { value: null, raw: '' };
}

function AskFormBody({ plan, options, reloadOptions }: BodyProps) {
  const t = useT(kidRequestsMessages);
  const tErrors = useT(errors);
  const tMoney = useT(moneyFormMessages);
  const format = useFormat();
  const amountParam = useSearchParam('amount');
  const sourceParam = useSearchParam('source');

  const { sources } = options;
  const [amount, setAmount] = useState<AmountState>(() => prefilledAmount(amountParam));
  const [source, setSource] = useState<string>(() =>
    sources.length === 1
      ? (sources[0] ?? '')
      : sources.includes(sourceParam as RequestSource)
        ? (sourceParam ?? '')
        : '',
  );
  const [note, setNote] = useState('');
  /** Continue was pressed: empty required fields now say so. */
  const [tried, setTried] = useState(false);
  /** A refusal that reloaded the options, with the fields it refused. */
  const [refused, setRefused] = useState<{ fields: string; error: ApiError } | null>(null);
  const fields = JSON.stringify([amount.value, source, note]);

  const room = options.max_agorot;
  const amountError = useAmountError(
    amount,
    room === null ? undefined : { agorot: room, message: t('amount_over', { max: format.money(room) }) },
  );
  const amountProblem = amountError ?? (amount.raw.trim() === '' ? t('problem_amount') : undefined);
  const sourceChosen = sources.includes(source as RequestSource);
  const sourceProblem = sourceChosen ? undefined : t('problem_source');
  const noteError = note.length > NOTE_MAX ? t('note_too_long', { max: NOTE_MAX }) : undefined;
  const problems = listProblems({
    'ask-amount': amountProblem,
    'ask-source': sourceProblem,
    'ask-note': noteError,
  });
  // What the fields say, even when it can no longer be sent: the review slip must not empty itself.
  const draft: CreateDepositRequestInput | null =
    amount.value !== null && source !== ''
      ? { plan_id: plan.id, amount_agorot: amount.value, source: source as RequestSource, note }
      : null;
  const input = problems.length === 0 ? draft : null;

  // There is no dry run for a request; the hook still gives one key per distinct input and one send at a time.
  const form = useMoneyForm<CreateDepositRequestInput, CreateDepositRequestInput>({
    input,
    preview: async (body) => body,
    debounceMs: 0,
    commit: async (body, idempotencyKey) => {
      setRefused(null);
      try {
        return await createDepositRequest(body, idempotencyKey);
      } catch (caught) {
        const error = caught as ApiError;
        if (RELOAD_CODES.has(error.code)) {
          setRefused({ fields, error });
          reloadOptions();
        }
        throw error;
      }
    },
  });

  const backTo = paths.kidPlan(plan.id);
  const back = { to: backTo, label: t('back_to_plan') };
  const title = t('ask_title');

  if (!options.can_ask) {
    return (
      <Page title={title} back={back}>
        <Notice tone="info">
          {options.reason === 'feature_disabled'
            ? t('reason_feature_disabled')
            : options.reason === 'plan_not_active'
              ? t('reason_plan_not_active')
              : options.reason === 'no_source'
                ? t('reason_no_source')
                : t('reason_other')}
        </Notice>
      </Page>
    );
  }

  const errorTexts = { request_exceeds_cap: t('err_cap'), plan_not_active: t('err_plan_ended') };
  const stamp = (
    <Stamp
      emblem={emblemFor({ name: plan.name, goal_name: plan.goal_name, is_goal: plan.is_goal })}
      size={56}
    />
  );
  const money = (agorot: number) => <Money agorot={agorot} format={format.money} tone="plain" />;
  const rows = (body: CreateDepositRequestInput) => [
    { label: t('col_plan'), value: <UserText>{plan.name}</UserText> },
    { label: t('col_source'), value: t(sourceMessageKey(body.source)) },
    { label: t('col_note'), value: body.note ? <UserText>{body.note}</UserText> : t('no_note') },
    // Last, so that the slip's double rule stands above it.
    { label: t('col_amount'), value: money(body.amount_agorot), emphasis: true },
  ];

  return (
    <StepFlow<CreateDepositRequestInput>
      title={title}
      back={back}
      stamp={stamp}
      subtitle={tMoney('about_into', { plan: isolate(plan.name) })}
      form={form}
      problems={problems}
      onProblems={() => setTried(true)}
      // The hook forgets its error once the reloaded room makes the input invalid; say it until a field changes.
      errorActions={
        refused && !form.confirmError && refused.fields === fields ? (
          <Notice tone="error">
            {errorTexts[refused.error.code as keyof typeof errorTexts] ??
              errorMessage(tErrors, refused.error)}
          </Notice>
        ) : null
      }
      errorTexts={errorTexts}
      uncertainText={t('uncertain')}
      review={{
        title: t('review_title'),
        rows: draft ? rows(draft) : [],
        // On review a reload can leave the input invalid: say why Send is off.
        note: input ? t('approval_line') : (problems[0]?.message ?? t('approval_line')),
        confirmLabel: t('send'),
      }}
      receipt={(sent) => ({
        title: t('sent_title'),
        // The receipt's total below is the amount.
        rows: rows(sent).slice(0, -1),
        totalLabel: t('col_amount'),
        total: money(sent.amount_agorot),
        foot: t('approval_line'),
        stamp,
      })}
      cancelTo={backTo}
      done={back}
      details={
        <>
          <AmountField
            id="ask-amount"
            label={t('amount_label')}
            {...(room !== null ? { hint: t('max_hint', { max: format.money(room) }) } : {})}
            amount={amount}
            onChange={setAmount}
            error={tried ? amountProblem : amountError}
          />
          {/* One source needs no choice, unless the chosen one has just stopped being accepted. */}
          {sources.length > 1 || !sourceChosen ? (
            <>
              <RadioGroup
                id="ask-source"
                legend={t('source_legend')}
                value={source}
                onChange={setSource}
                options={sources.map((option) => ({ value: option, label: t(sourceMessageKey(option)) }))}
                {...(tried && sourceProblem ? { 'aria-describedby': 'ask-source-error' } : {})}
              />
              {tried && sourceProblem ? (
                <ChoiceError id="ask-source-error">{sourceProblem}</ChoiceError>
              ) : null}
            </>
          ) : null}
          <Field label={t('note_label')} {...(noteError ? { error: noteError } : {})}>
            <TextArea
              id="ask-note"
              value={note}
              maxLength={NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <p className={styles.approval}>{t('approval_line')}</p>
        </>
      }
    />
  );
}
