import { type FormEvent, use, useState } from 'react';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { emblemFor, Monogram, Stamp } from '@/art';
import { GoalTrack } from '@/charts';
import { ResetPasswordDialog, StatusDialog } from '@/features/parent-people/dialogs';
import {
  getKidHome,
  type Home,
  type HomePlan,
  listPlans,
  listPolicies,
  listUsers,
  type Plan,
  type Policy,
  type User,
  updateUser,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { amountText, type Formatter, parseMoney, useFormat } from '@/lib/format';
import { common, errorMessage, errors, type Lang, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import {
  Button,
  type Column,
  DataList,
  ErrorState,
  Field,
  LinkButton,
  LinkContext,
  LoadingState,
  Money,
  MoneyInput,
  Notice,
  Page,
  Select,
  Tag,
  TextInput,
  UserText,
} from '@/ui';
import NotFound from '../not-found';
import { parentKidMessages } from './messages';
import styles from './ParentKid.module.css';

type Loaded = { kid: User; home: Home; closedPlans: Plan[]; kidPolicy: Policy };

export default function ParentKid() {
  const kidId = Number(useParams().kidId);
  const t = useT(parentKidMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);

  const state = useLoad(
    async (signal): Promise<Loaded | null> => {
      if (!(kidId > 0)) return null;
      const [users, home, plans, policies] = await Promise.all([
        listUsers(signal),
        getKidHome(kidId, signal),
        listPlans(kidId, signal),
        listPolicies(signal),
      ]);
      const kid = users.find((user) => user.id === kidId && user.role === 'kid');
      if (!kid) return null;
      const kidPolicy = policies.find((policy) => policy.role === 'kid');
      if (!kidPolicy) throw new Error('The kid password policy is missing');
      return { kid, home, closedPlans: plans.filter((plan) => plan.status === 'closed'), kidPolicy };
    },
    [kidId],
  );

  if (state.status === 'error' && state.error) {
    if (state.error.code === 'not_found') return <NotFound />;
    return (
      <Page title={t('title')} back={{ to: paths.parentOverview(), label: t('back') }}>
        <ErrorState
          title={t('load_failed')}
          detail={errorMessage(tErrors, state.error)}
          onRetry={state.reload}
          retryLabel={tCommon('retry')}
        />
      </Page>
    );
  }
  if (state.status === 'ready' && state.data === null) return <NotFound />;
  if (!state.data) {
    return (
      <Page title={t('title')} back={{ to: paths.parentOverview(), label: t('back') }}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  return <KidView {...state.data} />;
}

function KidView({ kid: loadedKid, home, closedPlans, kidPolicy }: Loaded) {
  const t = useT(parentKidMessages);
  const f = useFormat();
  // The saved account: it replaces the loaded one after each successful change.
  const [kid, setKid] = useState(loadedKid);
  const [resetDone, setResetDone] = useState(false);
  const [dialog, setDialog] = useState<'status' | 'reset' | null>(null);
  // Bumped on every opening: each opening mounts a fresh dialog, so a typed password does not come back.
  const [openings, setOpenings] = useState(0);

  const openDialog = (kind: 'status' | 'reset') => {
    setDialog(kind);
    setOpenings((count) => count + 1);
  };
  const close = () => setDialog(null);

  return (
    <Page
      tone="brand"
      title={kid.display_name}
      titleIsUserText
      back={{ to: paths.parentOverview(), label: t('back') }}
      actions={
        <LinkButton to={paths.parentOpenPlan(kid.id)}>
          {t('open_plan', { name: isolate(kid.display_name) })}
        </LinkButton>
      }
      band={
        <div className={styles.band}>
          {/* The monogram and the tag are light objects on the green band. */}
          <div className={styles.who}>
            <span data-surface="light">
              <Monogram name={kid.display_name} size={56} />
            </span>
            <span data-surface="light">
              <Tag tone={kid.active ? 'positive' : 'neutral'}>
                {kid.active ? t('status_active') : t('status_inactive')}
              </Tag>
            </span>
            <span className={styles.username}>
              {t('username')}: <bdi dir="ltr">{kid.username}</bdi>
            </span>
          </div>
          <div className={styles.figures}>
            <div className={styles.stat}>
              <span className={styles.label}>{t('total_saved')}</span>
              <Money
                figure
                className={styles.figure}
                agorot={home.total_saved}
                format={f.money}
                tone="plain"
              />
            </div>
            <div className={styles.stat}>
              <span className={styles.label}>{t('interest_earned')}</span>
              <Money
                className={styles.smallFigure}
                agorot={home.total_interest_earned}
                format={f.money}
                tone="plain"
              />
            </div>
            {home.total_bonuses_earned > 0 ? (
              <div className={styles.stat}>
                <span className={styles.label}>{t('bonuses_earned')}</span>
                <Money
                  className={styles.smallFigure}
                  agorot={home.total_bonuses_earned}
                  format={f.money}
                  tone="plain"
                />
              </div>
            ) : null}
          </div>
        </div>
      }
    >
      {resetDone ? (
        <Notice tone="success" className={styles.notice}>
          {t('reset_done', { name: isolate(kid.display_name) })}
        </Notice>
      ) : null}

      <section className={styles.section} aria-labelledby="kid-plans">
        <h2 id="kid-plans">{t('plans_title')}</h2>
        {home.plans.length === 0 ? (
          <p className={styles.muted}>{t('plans_empty')}</p>
        ) : (
          <ul className={styles.plans}>
            {home.plans.map((plan) => (
              <PlanRow key={plan.plan_id} plan={plan} f={f} />
            ))}
          </ul>
        )}
      </section>

      {closedPlans.length > 0 ? (
        <section className={styles.section} aria-labelledby="kid-closed">
          <h2 id="kid-closed">{t('closed_title')}</h2>
          <ClosedPlans plans={closedPlans} f={f} />
        </section>
      ) : null}

      <div className={styles.columns}>
        <SettingsForm kid={kid} onSaved={setKid} />
        <section className={styles.account} aria-labelledby="kid-account">
          <h2 id="kid-account">{t('account_title')}</h2>
          <Button variant="secondary" onClick={() => openDialog('status')}>
            {kid.active ? t('deactivate') : t('reactivate')}
          </Button>
          <h3>{t('password_title')}</h3>
          <p className={styles.muted}>{t('password_hint', { name: isolate(kid.display_name) })}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setResetDone(false);
              openDialog('reset');
            }}
          >
            {t('reset')}
          </Button>
        </section>
      </div>

      <StatusDialog
        key={`status-${openings}`}
        open={dialog === 'status'}
        user={kid}
        closeLabel={t('close')}
        onClose={close}
        onChanged={(saved) => {
          setKid(saved);
          close();
        }}
      />
      <ResetPasswordDialog
        key={`reset-${openings}`}
        open={dialog === 'reset'}
        user={kid}
        policy={kidPolicy}
        closeLabel={t('close')}
        onClose={close}
        onReset={() => {
          close();
          setResetDone(true);
        }}
      />
    </Page>
  );
}

function PlanRow({ plan, f }: { plan: HomePlan; f: Formatter }) {
  const t = useT(parentKidMessages);
  const Link = use(LinkContext);
  const goal = plan.goal_amount;
  const emblem = emblemFor({
    name: plan.name,
    goal_name: plan.goal_name,
    is_goal: goal !== undefined,
    emblem: plan.emblem,
  });
  return (
    <li>
      <Stamp emblem={emblem} size={44} />
      <div className={styles.planText}>
        <div className={styles.planHead}>
          <h3>
            <Link to={paths.parentPlan(plan.plan_id)} className={styles.planLink}>
              <UserText>{plan.name}</UserText>
            </Link>
          </h3>
          {goal !== undefined ? <Tag tone="accent">{t('plan_goal_tag')}</Tag> : null}
          {plan.status === 'matured' ? <Tag tone="warning">{t('plan_ready_tag')}</Tag> : null}
        </div>
        <p className={styles.muted}>
          {t('plan_rate_until', {
            rate: f.percent(plan.current_rate_bp),
            date: f.date(plan.matures_on, 'month'),
          })}
        </p>
        <p className={styles.muted}>{t('plan_net', { amount: f.money(plan.net_if_ended_today) })}</p>
      </div>
      <div className={styles.balance}>
        <Money agorot={plan.balance} format={f.money} tone="plain" />
        {goal !== undefined ? (
          <span className={styles.of}>{t('plan_goal_of', { goal: f.money(goal) })}</span>
        ) : null}
      </div>
      {goal !== undefined ? (
        <div className={styles.goal}>
          <GoalTrack balance={plan.balance} goal={goal} emblem={emblem} />
          {plan.goal_reached ? (
            <Tag tone="positive">{t('plan_goal_reached')}</Tag>
          ) : (
            <p className={styles.muted}>
              {t('plan_goal_left')}: <Money agorot={plan.goal_remaining ?? 0} format={f.money} tone="plain" />
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

function ClosedPlans({ plans, f }: { plans: Plan[]; f: Formatter }) {
  const t = useT(parentKidMessages);
  const columns: Column<Plan>[] = [
    {
      key: 'name',
      header: t('closed_name'),
      primary: true,
      cell: (plan) => (
        <span className={styles.closedName}>
          <UserText>{plan.name}</UserText>
        </span>
      ),
    },
    { key: 'matured', header: t('closed_matured'), cell: (plan) => f.date(plan.matures_on) },
  ];
  return (
    <DataList
      columns={columns}
      rows={plans}
      rowKey={(plan) => plan.id}
      caption={t('closed_caption')}
      headingLevel={3}
      className={styles.closedTable}
    />
  );
}

type SettingsValues = { name: string; language: Lang; pocket: number | null; minimum: number | null };

const toValues = (kid: User): SettingsValues => ({
  name: kid.display_name,
  language: kid.language,
  pocket: kid.pocket_money_agorot,
  minimum: kid.min_saving_agorot,
});

function SettingsForm({ kid, onSaved }: { kid: User; onSaved: (kid: User) => void }) {
  const t = useT(parentKidMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const [values, setValues] = useState(() => toValues(kid));
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);

  const trimmedName = values.name.trim();
  const nameLength = [...trimmedName].length;

  // Only what differs from the saved account is sent.
  const changes: Parameters<typeof updateUser>[1] = {};
  if (trimmedName !== kid.display_name) changes.display_name = trimmedName;
  if (values.language !== kid.language) changes.language = values.language;
  if (values.pocket !== null && values.pocket !== kid.pocket_money_agorot) {
    changes.pocket_money_agorot = values.pocket;
  }
  if (values.minimum !== null && values.minimum !== kid.min_saving_agorot) {
    changes.min_saving_agorot = values.minimum;
  }
  const unchanged = Object.keys(changes).length === 0 && values.pocket !== null && values.minimum !== null;

  const nameError = nameLength < 1 || nameLength > 100 ? t('error_name') : undefined;
  const pocketError = values.pocket === null ? t('error_amount') : undefined;
  const minimumError =
    values.minimum === null
      ? t('error_amount')
      : values.pocket !== null && values.minimum > values.pocket
        ? t('error_min_above_pocket')
        : undefined;
  const valid = !nameError && !pocketError && !minimumError;

  const save = useAction(async () => {
    const updated = await updateUser(kid.id, changes);
    onSaved(updated);
    setValues(toValues(updated));
    setSubmitted(false);
    setSaved(true);
  });

  const edit = (patch: Partial<SettingsValues>) => {
    setSaved(false);
    save.reset();
    setValues((current) => ({ ...current, ...patch }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!valid || unchanged) return;
    await save.run();
  };

  return (
    <section className={styles.settings} aria-labelledby="kid-settings">
      <h2 id="kid-settings">{t('settings_title')}</h2>
      <form className={styles.form} onSubmit={submit} noValidate>
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        {saved ? <Notice tone="success">{t('saved')}</Notice> : null}
        <Field label={t('field_name')} {...(submitted && nameError ? { error: nameError } : {})}>
          <TextInput
            value={values.name}
            autoComplete="off"
            onChange={(event) => edit({ name: event.target.value })}
          />
        </Field>
        <Field label={t('field_language')}>
          <Select
            value={values.language}
            options={[
              { value: 'he', label: tCommon('language_he') },
              { value: 'en', label: tCommon('language_en') },
            ]}
            onChange={(event) => edit({ language: event.target.value === 'he' ? 'he' : 'en' })}
          />
        </Field>
        <Field
          label={t('field_pocket_money')}
          hint={t('field_pocket_money_hint')}
          {...(submitted && pocketError ? { error: pocketError } : {})}
        >
          <MoneyInput
            value={values.pocket}
            parse={parseMoney}
            toText={amountText}
            onChange={(pocket) => edit({ pocket })}
          />
        </Field>
        <Field
          label={t('field_min_saving')}
          hint={t('field_min_saving_hint')}
          {...(submitted && minimumError ? { error: minimumError } : {})}
        >
          <MoneyInput
            value={values.minimum}
            parse={parseMoney}
            toText={amountText}
            onChange={(minimum) => edit({ minimum })}
          />
        </Field>
        <div>
          <Button type="submit" pending={save.pending} disabled={unchanged}>
            {t('save')}
          </Button>
        </div>
      </form>
    </section>
  );
}
