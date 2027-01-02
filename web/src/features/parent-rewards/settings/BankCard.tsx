import { type FormEvent, useState } from 'react';
import { type BankRewardSettings, saveBankRewardSettings } from '@/lib/api';
import { useAction } from '@/lib/async';
import { amountText, parseMoney } from '@/lib/format';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { Button, Field, MoneyInput, Notice, TextInput } from '@/ui';
import { FeatureSwitches } from './FeatureSwitches';
import { settingsMessages } from './messages';
import styles from './Settings.module.css';
import {
  type BankValues,
  bankRequest,
  bankValues,
  forecastWindow,
  isExtra,
  isLimit,
  reminderStartDay,
} from './values';

type BankCardProps = {
  bank: BankRewardSettings;
  onSaved(saved: BankRewardSettings): void;
};

/** The whole bank's switches, the default limit and the forecast settings; saved as one card. */
export function BankCard({ bank, onSaved }: BankCardProps) {
  const t = useT(settingsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const baseline = bankValues(bank);
  const [draft, setDraft] = useState<BankValues>(baseline);
  // Field problems show only after a submit; before that the fields show their hints.
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = useAction((input: BankRewardSettings) => saveBankRewardSettings(input));

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const limitError = submitted && !isLimit(draft.limit) ? t('amount_error') : '';
  const windowError = submitted && forecastWindow(draft.window) === null ? t('window_error') : '';
  const extraError = submitted && !isExtra(draft.extra) ? t('extra_error') : '';
  const startDayError = submitted && reminderStartDay(draft.startDay) === null ? t('start_day_error') : '';

  const change = (next: Partial<BankValues>) => {
    setDraft((current) => ({ ...current, ...next }));
    setSaved(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const request = bankRequest(draft);
    if (!request) return;
    const result = await save.run(request);
    if (result) {
      setSaved(true);
      setSubmitted(false);
      onSaved(result);
    }
  };

  return (
    <section className={styles.section} aria-labelledby="settings-bank-heading">
      <form className={styles.form} onSubmit={submit} noValidate>
        <h2 id="settings-bank-heading" className={styles.heading}>
          {t('bank_heading')}
        </h2>
        <p className={styles.note}>{t('bank_note')}</p>
        <div className={styles.bankColumns}>
          <FeatureSwitches
            idPrefix="bank"
            features={draft.features}
            onChange={(feature, value) => change({ features: { ...draft.features, [feature]: value } })}
          />
          <div className={styles.fields}>
            <Field
              label={t('default_limit_label')}
              hint={draft.limit === 0 ? t('zero_limit') : t('default_limit_hint')}
              error={limitError}
            >
              <MoneyInput
                value={draft.limit}
                parse={parseMoney}
                toText={amountText}
                onChange={(value) => change({ limit: value })}
              />
            </Field>
            <Field label={t('window_label')} hint={t('window_hint')} error={windowError}>
              <TextInput
                inputMode="numeric"
                value={draft.window}
                onChange={(event) => change({ window: event.target.value })}
              />
            </Field>
            <Field label={t('extra_label')} hint={t('extra_hint')} error={extraError}>
              <MoneyInput
                value={draft.extra}
                parse={parseMoney}
                toText={amountText}
                onChange={(value) => change({ extra: value })}
              />
            </Field>
            <Field label={t('start_day_label')} hint={t('start_day_hint')} error={startDayError}>
              <TextInput
                inputMode="numeric"
                value={draft.startDay}
                onChange={(event) => change({ startDay: event.target.value })}
              />
            </Field>
          </div>
        </div>
        <div className={styles.footer}>
          <p className={styles.status}>{dirty ? t('unsaved_change') : t('nothing_to_save')}</p>
          <Button type="submit" pending={save.pending} disabled={!dirty}>
            {tCommon('save')}
          </Button>
        </div>
        {save.error ? <Notice tone="error">{errorMessage(tErrors, save.error)}</Notice> : null}
        {saved ? <Notice tone="success">{t('bank_saved')}</Notice> : null}
      </form>
    </section>
  );
}
