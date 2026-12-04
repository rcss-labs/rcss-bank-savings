import { type FormEvent, useState } from 'react';
import { useFlash } from '@/app/flash';
import { useParams } from '@/app/params';
import { paths } from '@/app/paths';
import { createPlanType, getPlanType, type PlanType, type PlanTypeInput, updatePlanType } from '@/lib/api';
import { useAction, useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { useNavigate } from '@/lib/router';
import { Button, Checkbox, ErrorState, Field, LoadingState, Notice, Page, TextArea, TextInput } from '@/ui';
import NotFound from '../not-found';
import { planTypesMessages } from './messages';
import styles from './PlanTypeEdit.module.css';
import { TermsFields } from './TermsFields';
import {
  draftToTerms,
  EMPTY_TERMS_DRAFT,
  type TermsDraft,
  type TermsErrors,
  termsToDraft,
} from './termsForm';

const MAX_NAME = 100;
const MAX_DESCRIPTION = 1000;

/** `/parent/plan-types/new` has no `planTypeId`; the edit route does. */
export function PlanTypeEdit() {
  const rawId = useParams().planTypeId;
  if (rawId === undefined) return <PlanTypeForm planTypeId={null} existing={null} />;
  return <ExistingPlanType planTypeId={Number(rawId)} />;
}

function ExistingPlanType({ planTypeId }: { planTypeId: number }) {
  const t = useT(planTypesMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const back = { to: paths.parentPlanTypes(), label: t('back_to_list') };
  const state = useLoad((signal) => getPlanType(planTypeId, signal), [planTypeId]);

  if (state.status === 'error' && state.error) {
    if (state.error.code === 'not_found') return <NotFound />;
    return (
      <Page title={t('title_edit')} back={back}>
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
      <Page title={t('title_edit')} back={back}>
        <LoadingState label={tCommon('loading')} />
      </Page>
    );
  }
  return <PlanTypeForm planTypeId={planTypeId} existing={state.data} />;
}

function PlanTypeForm({ planTypeId, existing }: { planTypeId: number | null; existing: PlanType | null }) {
  const t = useT(planTypesMessages);
  const tErrors = useT(errors);
  const { show } = useFlash();
  const navigate = useNavigate();

  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [offered, setOffered] = useState(existing?.offered ?? true);
  const [draft, setDraft] = useState<TermsDraft>(existing ? termsToDraft(existing) : EMPTY_TERMS_DRAFT);
  const [nameMissing, setNameMissing] = useState(false);
  const [termsErrors, setTermsErrors] = useState<TermsErrors>({});

  const save = useAction(async (input: PlanTypeInput) => {
    if (planTypeId === null) await createPlanType(input);
    else await updatePlanType(planTypeId, input);
    show(t(planTypeId === null ? 'created' : 'saved'));
    navigate(paths.parentPlanTypes());
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const parsed = draftToTerms(draft);
    setNameMissing(trimmedName === '');
    setTermsErrors('errors' in parsed ? parsed.errors : {});
    if (trimmedName === '' || 'errors' in parsed) return;
    await save.run({ name: trimmedName, description, offered, ...parsed.terms });
  };

  return (
    <Page
      title={t(planTypeId === null ? 'title_new' : 'title_edit')}
      back={{ to: paths.parentPlanTypes(), label: t('back_to_list') }}
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        <Notice tone="info">{t('edit_notice')}</Notice>
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        <Field label={t('name_label')} {...(nameMissing ? { error: t('name_required') } : {})}>
          <TextInput value={name} maxLength={MAX_NAME} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={t('description_label')}>
          <TextArea
            value={description}
            maxLength={MAX_DESCRIPTION}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <TermsFields draft={draft} onChange={setDraft} errors={termsErrors} />
        <Checkbox
          label={t('offered_label')}
          checked={offered}
          onChange={(event) => setOffered(event.target.checked)}
        />
        <div>
          <Button type="submit" pending={save.pending}>
            {save.pending ? t('saving') : t('save')}
          </Button>
        </div>
      </form>
    </Page>
  );
}
