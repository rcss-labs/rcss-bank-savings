import { type FormEvent, useRef, useState } from 'react';
import { useFlash } from '@/app/flash';
import { paths } from '@/app/paths';
import { type Emblem, emblemFor, Stamp } from '@/art';
import {
  listPlanTypes,
  listUsers,
  newIdempotencyKey,
  openPlan,
  type PlanInput,
  type PlanType,
  type Terms,
  type User,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { amountText, type Formatter, parseMoney, useFormat } from '@/lib/format';
import { common, errorMessage, errors, type Translator, terms as termsCatalog, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { useNavigate, useSearchParam } from '@/lib/router';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  LoadingState,
  MoneyInput,
  Notice,
  Page,
  RadioGroup,
  Select,
  TextInput,
  UserText,
} from '@/ui';
import { draftToTerms, type TermsDraft, TermsFields, termsToDraft } from '../parent-plan-types';
import { ChangeStamp } from '../plan-stamp';

import { type OpenPlanKey, openPlanMessages } from './messages';
import styles from './OpenPlan.module.css';
import { termOverrides } from './overrides';

const MAX_NAME = 100;
// Far above the limit so typing is never cut off silently; the length check reports the problem.
const TYPING_CEILING = 5000;

const characterCount = (text: string) => [...text].length;

type TermsT = Translator<keyof typeof termsCatalog.en>;

/** "79.59% a year for the first 12 months, then 4% a year", or the flat rate when there is no bonus. */
function rateSentence(tTerms: TermsT, f: Formatter, terms: Terms): string {
  if (terms.bonus_months > 0) {
    return tTerms('sentence_bonus', {
      rate: f.percent(terms.bonus_rate_bp),
      base: f.percent(terms.base_rate_bp),
      count: terms.bonus_months,
    });
  }
  return tTerms('sentence_flat_rate', { rate: f.percent(terms.base_rate_bp) });
}

export function OpenPlan() {
  const t = useT(openPlanMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const back = { to: paths.parentOverview(), label: t('back_to_overview') };
  const state = useLoad(async (signal) => {
    const [people, planTypes] = await Promise.all([listUsers(signal), listPlanTypes(signal)]);
    return {
      kids: people.filter((person) => person.role === 'kid' && person.active),
      planTypes: planTypes.filter((planType) => planType.offered),
    };
  }, []);

  if (state.status === 'error' && state.error) {
    return (
      <Page title={t('title')} back={back}>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, state.error)}
          onRetry={state.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (!state.data) {
    return (
      <Page title={t('title')} back={back}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  const { kids, planTypes } = state.data;
  if (kids.length === 0) {
    return (
      <Page title={t('title')} back={back}>
        <EmptyState
          title={t('no_kids_title')}
          action={<LinkButton to={paths.parentPeople()}>{t('go_people')}</LinkButton>}
        >
          {t('no_kids_hint')}
        </EmptyState>
      </Page>
    );
  }
  if (planTypes.length === 0) {
    return (
      <Page title={t('title')} back={back}>
        <EmptyState
          title={t('no_types_title')}
          action={<LinkButton to={paths.parentPlanTypes()}>{t('go_plan_types')}</LinkButton>}
        >
          {t('no_types_hint')}
        </EmptyState>
      </Page>
    );
  }
  return <OpenPlanForm kids={kids} planTypes={planTypes} />;
}

function OpenPlanForm({ kids, planTypes }: { kids: User[]; planTypes: PlanType[] }) {
  const t = useT(openPlanMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const tTerms = useT(termsCatalog);
  const f = useFormat();
  const { show } = useFlash();
  const navigate = useNavigate();
  const kidFromQuery = useSearchParam('kid');

  const firstType = planTypes[0] as PlanType;
  const [kidId, setKidId] = useState(() => {
    const requested = kids.find((kid) => String(kid.id) === kidFromQuery);
    return requested ? String(requested.id) : '';
  });
  const [typeId, setTypeId] = useState(String(firstType.id));
  const [draft, setDraft] = useState<TermsDraft>(() => termsToDraft(firstType));
  const [pendingTypeId, setPendingTypeId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [goalName, setGoalName] = useState('');
  const [goalAmount, setGoalAmount] = useState('');
  // Null means Automatic: the server and the picture both pick from the name and goal.
  const [emblem, setEmblem] = useState<Emblem | null>(null);
  const [submitted, setSubmitted] = useState(false);
  // One key per distinct form content: a retry of the same input must reuse the key, an edit gets a new one.
  const keyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const chosenType = planTypes.find((planType) => String(planType.id) === typeId) as PlanType;
  const parsed = draftToTerms(draft);
  const termErrors = submitted && 'errors' in parsed ? parsed.errors : {};
  const trimmedName = name.trim();
  const nameLength = characterCount(trimmedName);
  const nameError: OpenPlanKey | null =
    nameLength === 0 ? 'name_required' : nameLength > MAX_NAME ? 'name_too_long' : null;
  const goalAmountAgorot = parseMoney(goalAmount);
  const goalAmountValid = goalAmountAgorot !== null && goalAmountAgorot > 0;
  const kidError = kidId === '';
  const showGoal = draft.is_goal;
  const stampPlan = {
    name: trimmedName,
    goal_name: showGoal ? goalName.trim() : null,
    is_goal: showGoal,
    emblem,
  };

  const open = useAction(async (input: PlanInput, fingerprint: string) => {
    const previous = keyRef.current;
    const key = previous?.fingerprint === fingerprint ? previous.key : newIdempotencyKey();
    keyRef.current = { fingerprint, key };
    const plan = await openPlan(input, key);
    show(t('opened'));
    navigate(paths.parentPlan(plan.id));
  });

  const applyType = (planType: PlanType) => {
    setTypeId(String(planType.id));
    setDraft(termsToDraft(planType));
  };

  const chooseType = (value: string) => {
    if (value === typeId) return;
    const target = planTypes.find((planType) => String(planType.id) === value);
    if (!target) return;
    const edited = JSON.stringify(draft) !== JSON.stringify(termsToDraft(chosenType));
    if (edited) setPendingTypeId(value);
    else applyType(target);
  };
  const pendingType = planTypes.find((planType) => String(planType.id) === pendingTypeId);
  const closeDialog = () => setPendingTypeId(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (kidError || nameError || 'errors' in parsed) return;
    if (parsed.terms.is_goal && !goalAmountValid) return;

    const input: PlanInput = { kid_id: Number(kidId), plan_type_id: chosenType.id, name: trimmedName };
    if (emblem !== null) input.emblem = emblem;
    if (parsed.terms.is_goal) {
      if (goalName.trim() !== '') input.goal_name = goalName.trim();
      input.goal_amount_agorot = goalAmountAgorot as number;
    }
    const overrides = termOverrides(chosenType, parsed.terms);
    if (Object.keys(overrides).length > 0) input.term_overrides = overrides;
    await open.run(input, JSON.stringify(input));
  };

  const typeLine = (planType: PlanType) =>
    t('type_line', {
      rates: rateSentence(tTerms, f, planType),
      rule: tTerms(`rule_${planType.withdrawal_rule}`),
    });

  const summary = 'terms' in parsed ? summaryLines(parsed.terms) : null;
  function summaryLines(terms: Terms): string[] {
    const lines = [rateSentence(tTerms, f, terms), tTerms(`sentence_rule_${terms.withdrawal_rule}`)];
    if (terms.withdrawal_rule === 'penalty') {
      lines.push(tTerms('sentence_penalty', { count: terms.penalty_months }));
    }
    lines.push(
      terms.tax_rate_bp > 0
        ? tTerms('sentence_tax', { rate: f.percent(terms.tax_rate_bp) })
        : tTerms('sentence_no_tax'),
    );
    lines.push(
      terms.monthly_cap_agorot === null
        ? t('summary_no_monthly_cap')
        : t('summary_monthly_cap', { amount: f.money(terms.monthly_cap_agorot) }),
    );
    lines.push(
      terms.total_cap_agorot === null
        ? t('summary_no_total_cap')
        : t('summary_total_cap', { amount: f.money(terms.total_cap_agorot) }),
    );
    if (terms.is_goal && goalAmountValid) {
      lines.push(t('summary_goal', { amount: f.money(goalAmountAgorot as number) }));
    }
    lines.push(
      terms.bonus_months > 0
        ? t('summary_dates', { bonus: f.months(terms.bonus_months), term: f.months(terms.term_months) })
        : t('summary_dates_no_bonus', { term: f.months(terms.term_months) }),
    );
    return lines;
  }

  return (
    <Page title={t('title')} back={{ to: paths.parentOverview(), label: t('back_to_overview') }}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.fields}>
          {open.error ? <Notice tone="error">{errorMessage(tErrors, open.error)}</Notice> : null}

          <section className={styles.section} aria-labelledby="open-plan-who">
            <h2 id="open-plan-who">{t('section_who')}</h2>
            <Field label={t('kid_label')} {...(submitted && kidError ? { error: t('kid_required') } : {})}>
              <Select
                value={kidId}
                onChange={(event) => setKidId(event.target.value)}
                options={[
                  { value: '', label: t('kid_placeholder') },
                  ...kids.map((kid) => ({ value: String(kid.id), label: kid.display_name })),
                ]}
              />
            </Field>
            <RadioGroup
              legend={t('type_legend')}
              value={typeId}
              onChange={chooseType}
              options={planTypes.map((planType) => ({
                value: String(planType.id),
                label: planType.name,
                description: typeLine(planType),
              }))}
            />
          </section>

          <section className={styles.section} aria-labelledby="open-plan-terms">
            <h2 id="open-plan-terms">{t('section_terms')}</h2>
            <p className={styles.intro}>{t('terms_intro')}</p>
            <Notice tone="info">{t('terms_locked_notice')}</Notice>
            <TermsFields draft={draft} onChange={setDraft} errors={termErrors} />
          </section>

          <section className={styles.section} aria-labelledby="open-plan-details">
            <h2 id="open-plan-details">{t('section_details')}</h2>
            <Field label={t('name_label')} {...(submitted && nameError ? { error: t(nameError) } : {})}>
              <TextInput
                value={name}
                maxLength={TYPING_CEILING}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {showGoal ? (
              <>
                <Field label={t('goal_name_label')} hint={t('goal_name_hint')}>
                  <TextInput
                    value={goalName}
                    maxLength={TYPING_CEILING}
                    autoComplete="off"
                    onChange={(event) => setGoalName(event.target.value)}
                  />
                </Field>
                <Field
                  label={t('goal_amount_label')}
                  hint={t('goal_amount_hint')}
                  {...(submitted && !goalAmountValid ? { error: t('goal_amount_required') } : {})}
                >
                  <MoneyInput
                    value={goalAmountAgorot}
                    parse={parseMoney}
                    toText={amountText}
                    onChange={(_, raw) => setGoalAmount(raw)}
                  />
                </Field>
              </>
            ) : null}
            <div className={styles.plan}>
              <Stamp emblem={emblemFor(stampPlan)} />
              <ChangeStamp
                plan={stampPlan}
                onSave={async (chosen) => {
                  setEmblem(chosen);
                }}
              />
            </div>
          </section>
        </div>

        {/* After the fields and before the buttons, so the reading order is the same at every width. */}
        <section className={styles.sheet} aria-labelledby="open-plan-summary">
          {trimmedName !== '' ? (
            <div className={styles.plan}>
              <Stamp emblem={emblemFor(stampPlan)} />
              <UserText as="strong">{trimmedName}</UserText>
            </div>
          ) : null}
          <h2 id="open-plan-summary">{t('section_summary')}</h2>
          {summary ? (
            <>
              <ul className={styles.summary}>
                {summary.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className={styles.note}>{t('summary_dates_note')}</p>
            </>
          ) : (
            <p className={styles.note}>{t('summary_incomplete')}</p>
          )}
        </section>

        <div className={styles.actions}>
          <Button type="submit" pending={open.pending}>
            {open.pending ? t('submitting') : t('submit')}
          </Button>
          <LinkButton to={paths.parentOverview()} variant="secondary">
            {tCommon('cancel')}
          </LinkButton>
        </div>
      </form>

      <Dialog
        open={pendingType !== undefined}
        onClose={closeDialog}
        title={t('discard_title')}
        closeLabel={t('close')}
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog}>
              {t('discard_keep')}
            </Button>
            <Button
              onClick={() => {
                if (pendingType) applyType(pendingType);
                closeDialog();
              }}
            >
              {t('discard_confirm')}
            </Button>
          </>
        }
      >
        <p>{pendingType ? t('discard_body', { name: isolate(pendingType.name) }) : ''}</p>
      </Dialog>
    </Page>
  );
}
