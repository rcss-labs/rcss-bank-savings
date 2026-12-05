import type { FeatureName, Features } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { FEATURE_NAMES, FEATURE_TEXT } from './features';
import { settingsMessages } from './messages';
import styles from './Settings.module.css';

type FeatureSwitchesProps = {
  /** Keeps the element ids of two cards apart on one page. */
  idPrefix: string;
  features: Features;
  /** On a kid's card: the bank's switches. A feature off here is shown off and cannot be turned on. */
  bank?: Features;
  onChange(feature: FeatureName, value: boolean): void;
};

export function FeatureSwitches({ idPrefix, features, bank, onChange }: FeatureSwitchesProps) {
  const t = useT(settingsMessages);
  return (
    <div className={styles.switches}>
      {FEATURE_NAMES.map((feature) => {
        const offForBank = bank !== undefined && !bank[feature];
        const on = !offForBank && features[feature];
        const nameId = `${idPrefix}-${feature}-name`;
        const noteId = `${idPrefix}-${feature}-note`;
        const stateId = `${idPrefix}-${feature}-state`;
        return (
          <div key={feature} className={styles.switchRow}>
            <div className={styles.switchText}>
              <span id={nameId} className={styles.switchName}>
                {t(FEATURE_TEXT[feature].name)}
              </span>
              <span id={noteId} className={styles.hint}>
                {t(FEATURE_TEXT[feature].note)}
              </span>
            </div>
            <span id={stateId} className={offForBank ? styles.stateMuted : styles.state}>
              {offForBank ? t('off_for_bank') : on ? t('on') : t('off')}
            </span>
            <input
              type="checkbox"
              role="switch"
              className={styles.switch}
              checked={on}
              aria-checked={on}
              disabled={offForBank}
              aria-labelledby={nameId}
              aria-describedby={`${noteId} ${stateId}`}
              onChange={(event) => onChange(feature, event.target.checked)}
            />
          </div>
        );
      })}
    </div>
  );
}
