import { AppLink } from '@/app/AppLink';
import { paths } from '@/app/paths';
import { listAwards } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useT } from '@/lib/i18n';
import { useNavigate, useSearchParam } from '@/lib/router';
import { Field, Page, Select, useMediaQuery } from '@/ui';
import AchievementsTab from './achievements';
import AwardsTab from './awards';
import ChallengesTab from './challenges';
import { rewardsMessages } from './messages';
import styles from './ParentRewards.module.css';
import SettingsTab from './settings';
import StreakRulesTab from './streaks';

const TABS = ['awards', 'streaks', 'challenges', 'achievements', 'settings'] as const;
type RewardsTab = (typeof TABS)[number];

const TAB_LABEL_KEY = {
  awards: 'tab_awards',
  streaks: 'tab_streaks',
  challenges: 'tab_challenges',
  achievements: 'tab_achievements',
  settings: 'tab_settings',
} as const;

/** The tab named in the address, or the waiting list when the address names none (or an unknown one). */
function tabFrom(value: string | null): RewardsTab {
  return TABS.find((tab) => tab === value) ?? 'awards';
}

/** The parent's Rewards screen: five sections chosen by `?tab=`, a tab bar on desktop and a select on phones. */
export default function ParentRewards() {
  const t = useT(rewardsMessages);
  const navigate = useNavigate();
  const tab = tabFrom(useSearchParam('tab'));
  const desktop = useMediaQuery('(min-width: 720px)');
  const waiting = useLoad(async (signal) => (await listAwards({ status: 'waiting' }, signal)).length, []);
  const waitingCount = waiting.data ?? 0;

  const labelFor = (name: RewardsTab): string => {
    const label = t(TAB_LABEL_KEY[name]);
    return name === 'awards' && waitingCount > 0
      ? t('tab_awards_count', { label, count: waitingCount })
      : label;
  };

  const tabControls = desktop ? (
    <nav aria-label={t('tabs_label')} className={styles.tabs}>
      {TABS.map((name) => (
        <AppLink
          key={name}
          to={paths.parentRewards(name)}
          current={name === tab}
          className={name === tab ? `${styles.tab} ${styles.currentTab}` : styles.tab}
        >
          {t(TAB_LABEL_KEY[name])}
          {name === 'awards' && waitingCount > 0 ? ' ' : null}
          {name === 'awards' && waitingCount > 0 ? (
            <span className={styles.count}>
              <span aria-hidden="true">{waitingCount}</span>
              <span className="sr-only">{t('tab_awards_waiting', { count: waitingCount })}</span>
            </span>
          ) : null}
        </AppLink>
      ))}
    </nav>
  ) : (
    <div className={styles.picker}>
      <Field label={t('tabs_label')}>
        <Select
          value={tab}
          options={TABS.map((name) => ({ value: name, label: labelFor(name) }))}
          onChange={(event) => navigate(paths.parentRewards(event.target.value))}
        />
      </Field>
    </div>
  );

  return (
    <Page title={t('title')}>
      {tabControls}
      {tab === 'awards' ? <AwardsTab onChanged={waiting.reload} /> : null}
      {tab === 'streaks' ? <StreakRulesTab /> : null}
      {tab === 'challenges' ? <ChallengesTab /> : null}
      {tab === 'achievements' ? <AchievementsTab /> : null}
      {tab === 'settings' ? <SettingsTab /> : null}
    </Page>
  );
}
