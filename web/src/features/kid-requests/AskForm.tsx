import { type FormEvent, useRef, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { AmountField, type AmountState, useAmountError } from '@/features/money-forms';
import {
  type ApiError,
  createDepositRequest,
  getPlan,
  getRequestOptions,
  newIdempotencyKey,
  type Plan,
  type RequestOptions,
  type RequestSource,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { amountText, MAX_AGOROT, useFormat } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { useNavigate, useSearchParam } from '@/lib/router';
import {
  Button,
  ConfirmBar,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  Notice,
  Page,
  RadioGroup,
  TextArea,
  UserText,
} from '@/ui';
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
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const format = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();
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
  const attempt = useRef<{ inputKey: string; key: string } | null>(null);

  const room = options.max_agorot;
  const amountError = useAmountError(
    amount,
    room === null ? undefined : { agorot: room, message: t('amount_over', { max: format.money(room) }) },
  );
  const noteError = note.length > NOTE_MAX ? t('note_too_long', { max: NOTE_MAX }) : undefined;
  const sourceChosen = sources.includes(source as RequestSource);
  const valid = amount.value !== null && amount.value > 0 && !amountError && sourceChosen && !noteError;

  const send = useAction(async () => {
    if (amount.value === null || !sourceChosen) return;
    const body = { plan_id: plan.id, amount_agorot: amount.value, source: source as RequestSource, note };
    // One key per distinct input: pressing send again after a lost answer must not ask twice.
    const inputKey = JSON.stringify(body);
    if (attempt.current?.inputKey !== inputKey) attempt.current = { inputKey, key: newIdempotencyKey() };
    try {
      await createDepositRequest(body, attempt.current.key);
    } catch (caught) {
      const code = (caught as ApiError).code;
      if (code === 'idempotency_key_reused') attempt.current = null;
      if (RELOAD_CODES.has(code)) reloadOptions();
      throw caught;
    }
    show(t('sent'));
    navigate(paths.kidPlan(plan.id));
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) void send.run();
  };

  const backTo = paths.kidPlan(plan.id);
  const title = t('ask_title');

  if (!options.can_ask) {
    return (
      <Page title={title} back={{ to: backTo, label: t('back_to_plan') }}>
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

  const errorText = send.error
    ? send.error.code === 'request_exceeds_cap'
      ? t('err_cap')
      : send.error.code === 'plan_not_active'
        ? t('err_plan_ended')
        : errorMessage(tErrors, send.error)
    : undefined;

  return (
    <Page title={title} back={{ to: backTo, label: t('back_to_plan') }}>
      <p className={styles.context}>
        <UserText>{plan.name}</UserText>
      </p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <fieldset className={styles.fields} disabled={send.pending}>
          <AmountField
            label={t('amount_label')}
            {...(room !== null ? { hint: t('max_hint', { max: format.money(room) }) } : {})}
            amount={amount}
            onChange={setAmount}
            error={amountError}
          />
          {sources.length > 1 ? (
            <RadioGroup
              legend={t('source_legend')}
              value={source}
              onChange={setSource}
              options={sources.map((option) => ({ value: option, label: t(sourceMessageKey(option)) }))}
            />
          ) : null}
          <Field label={t('note_label')} {...(noteError ? { error: noteError } : {})}>
            <TextArea value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
          </Field>
        </fieldset>
        <p className={styles.approval}>{t('approval_line')}</p>
        {errorText ? <Notice tone="error">{errorText}</Notice> : null}
        <ConfirmBar>
          <LinkButton to={backTo} variant="secondary">
            {tCommon('cancel')}
          </LinkButton>
          <Button type="submit" disabled={!valid} pending={send.pending}>
            {send.pending ? t('sending') : t('send')}
          </Button>
        </ConfirmBar>
      </form>
    </Page>
  );
}
