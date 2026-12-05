import { useState } from 'react';
import {
  type BankRewardSettings,
  getRewardSettings,
  type KidRewardSettings,
  listUsers,
  type RewardSettings,
  type User,
} from '@/lib/api';
import { useLoad } from '@/lib/async';
import { common, errorMessage, errors, useT } from '@/lib/i18n';
import { ErrorState, LoadingState } from '@/ui';
import { BankCard } from './BankCard';
import { KidCard } from './KidCard';
import { settingsMessages } from './messages';
import styles from './Settings.module.css';
import { defaultKidSettings } from './values';

/** The Settings tab: the whole bank's switches and limits, then one card per kid. */
export default function SettingsTab() {
  const t = useT(settingsMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const state = useLoad(async (signal) => {
    const [settings, users] = await Promise.all([getRewardSettings(signal), listUsers(signal)]);
    return { settings, users };
  }, []);

  if (state.status === 'error' && state.error) {
    return (
      <ErrorState
        title={t('load_error')}
        detail={errorMessage(tErrors, state.error)}
        onRetry={state.reload}
        retryLabel={tCommon('retry')}
      />
    );
  }
  if (!state.data) return <LoadingState label={tCommon('loading')} />;
  return <SettingsSections settings={state.data.settings} users={state.data.users} />;
}

function SettingsSections({ settings, users }: { settings: RewardSettings; users: User[] }) {
  const t = useT(settingsMessages);
  // Each card reports what the server kept, so a change reaches the other cards at once.
  const [bank, setBank] = useState<BankRewardSettings>(settings.bank);
  const [kids, setKids] = useState<KidRewardSettings[]>(settings.kids);

  const replaceKid = (saved: KidRewardSettings) =>
    setKids((current) =>
      current.some((kid) => kid.kid_id === saved.kid_id)
        ? current.map((kid) => (kid.kid_id === saved.kid_id ? saved : kid))
        : [...current, saved],
    );

  const bankSaved = (saved: BankRewardSettings) => {
    setBank(saved);
    // Kid cards with no unsaved edits take the new default. A failed reload leaves the cards as they were.
    getRewardSettings()
      .then((fresh) => {
        setBank(fresh.bank);
        setKids(fresh.kids);
      })
      .catch(() => undefined);
  };

  return (
    <div className={styles.sections}>
      <BankCard bank={bank} onSaved={bankSaved} />
      <section className={styles.kidsSection} aria-labelledby="settings-kids-heading">
        <h2 id="settings-kids-heading" className={styles.heading}>
          {t('kids_heading')}
        </h2>
        <div className={styles.kidGrid}>
          {users
            .filter((user) => user.role === 'kid')
            .map((user) => {
              const kidSettings =
                kids.find((kid) => kid.kid_id === user.id) ?? defaultKidSettings(user.id, bank);
              return (
                <KidCard key={user.id} kid={user} settings={kidSettings} bank={bank} onSaved={replaceKid} />
              );
            })}
        </div>
      </section>
    </div>
  );
}
