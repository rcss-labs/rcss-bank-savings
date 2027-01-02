import { type FormEvent, useState } from 'react';
import { Monogram } from '@/art';
import {
  type BankRewardSettings,
  type KidRewardSettings,
  type KidRewardSettingsInput,
  saveKidRewardSettings,
  type User,
} from '@/lib/api';
import { useAction } from '@/lib/async';
import { amountText, parseMoney } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { isolate } from '@/lib/i18n/isolate';
import { Button, Field, MoneyInput, Notice, Tag, UserText } from '@/ui';
import { FeatureSwitches } from './FeatureSwitches';
import { settingsMessages } from './messages';
import styles from './Settings.module.css';
import { isLimit, type KidValues, kidRequest, kidValues } from './values';

type KidCardProps = {
  kid: User;
  settings: KidRewardSettings;
  bank: BankRewardSettings;
  onSaved(saved: KidRewardSettings): void;
};

/** One kid's card: the seven switches (bank-off ones shown off) and the monthly bonus limit. */
export function KidCard(props: KidCardProps) {
  if (!props.kid.active) return <InactiveKidCard kid={props.kid} />;
  return <ActiveKidCard {...props} />;
}

function InactiveKidCard({ kid }: { kid: User }) {
  const t = useT(settingsMessages);
  return (
    <section className={styles.section} aria-labelledby={`settings-kid-${kid.id}-heading`}>
      <div className={styles.headingRow}>
        <Monogram name={kid.display_name} size={36} />
        <h3 id={`settings-kid-${kid.id}-heading`} className={styles.heading}>
          <UserText>{kid.display_name}</UserText>
        </h3>
        <Tag>{t('inactive')}</Tag>
      </div>
      <p className={styles.note}>{t('inactive_kid')}</p>
      <p className={styles.note}>{t('inactive_switches')}</p>
    </section>
  );
}

function ActiveKidCard({ kid, settings, bank, onSaved }: KidCardProps) {
  const t = useT(settingsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const baseline = kidValues(settings);
  const [draft, setDraft] = useState<KidValues>(baseline);
  const [shownBaseline, setShownBaseline] = useState<KidValues>(baseline);
  // A baseline that changed from outside (the bank default was saved) replaces the draft only when nothing was edited.
  if (JSON.stringify(shownBaseline) !== JSON.stringify(baseline)) {
    setShownBaseline(baseline);
    if (JSON.stringify(draft) === JSON.stringify(shownBaseline)) setDraft(baseline);
  }
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = useAction((request: KidRewardSettingsInput) => saveKidRewardSettings(kid.id, request));

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const limitError = submitted && !isLimit(draft.limit) ? t('amount_error') : '';

  const change = (next: Partial<KidValues>) => {
    setDraft((current) => ({ ...current, ...next }));
    setSaved(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const request = kidRequest(draft);
    if (!request) return;
    const result = await save.run(request);
    if (result) {
      setSaved(true);
      setSubmitted(false);
      onSaved(result);
    }
  };

  const headingId = `settings-kid-${kid.id}-heading`;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.headingRow}>
          <Monogram name={kid.display_name} size={36} />
          <h3 id={headingId} className={styles.heading}>
            <UserText>{kid.display_name}</UserText>
          </h3>
        </div>
        <FeatureSwitches
          idPrefix={`kid-${kid.id}`}
          features={draft.features}
          bank={bank}
          onChange={(feature, value) => change({ features: { ...draft.features, [feature]: value } })}
        />
        <Field label={t('limit_label')} hint={draft.limit === 0 ? t('zero_limit') : ''} error={limitError}>
          <MoneyInput
            value={draft.limit}
            parse={parseMoney}
            toText={amountText}
            onChange={(value) => change({ limit: value })}
          />
        </Field>
        <div className={styles.footer}>
          <p className={styles.status}>{dirty ? t('unsaved_change') : t('nothing_to_save')}</p>
          <Button type="submit" pending={save.pending} disabled={!dirty}>
            {tCommon('save')}
          </Button>
        </div>
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        {saved ? <Notice tone="success">{t('kid_saved', { name: isolate(kid.display_name) })}</Notice> : null}
      </form>
    </section>
  );
}
