import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type {
  AchievementView,
  Earnings,
  Features,
  KidRewards,
  Recap,
  RecapData,
  StreakView,
} from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { type Lang, translate } from '@/lib/i18n';
import { apiError } from '@/test/mockApi';
import { renderScreen, TEST_KID, TEST_PARENT } from '@/test/render';
import KidHomeStrip from './index';
import { kidHomeStripMessages } from './messages';

const allOn: Features = {
  streaks: true,
  challenges: true,
  achievements: true,
  forecast: true,
  simulator: true,
  earnings: true,
  recap: true,
  requests: true,
};
const allOff: Features = Object.fromEntries(Object.keys(allOn).map((name) => [name, false])) as Features;

const streak = (overrides: Partial<StreakView>): StreakView => ({
  rule_id: 1,
  name: 'Steady saver',
  amount_agorot: 3000,
  months: 3,
  bonus_agorot: 1000,
  run: 0,
  completions: 0,
  repeats: true,
  month_so_far_agorot: 0,
  needed_agorot: 3000,
  ...overrides,
});

const achievement = (overrides: Partial<AchievementView>): AchievementView => ({
  id: 1,
  name: 'First deposit',
  description: '',
  icon: 'sprout',
  kind: 'parent_awarded',
  earned: true,
  earned_on: '2026-10-01',
  current: 0,
  target: 0,
  bonus_agorot: 0,
  ...overrides,
});

const rewards = (overrides: Partial<KidRewards> = {}): KidRewards => ({
  features: allOn,
  streaks: [
    streak({
      rule_id: 1,
      name: 'Long haul',
      months: 6,
      run: 1,
      needed_agorot: 1000,
      month_so_far_agorot: 2000,
    }),
    streak({
      rule_id: 2,
      name: 'Steady saver',
      months: 3,
      run: 2,
      needed_agorot: 1000,
      month_so_far_agorot: 2000,
    }),
  ],
  challenges: {
    open: [
      {
        id: 1,
        name: 'Far challenge',
        description: '',
        kind: 'deposit_total',
        ends_on: '2026-12-30',
        days_left: 25,
        current_agorot: 0,
        target_agorot: 10000,
        bonus_agorot: 0,
      },
      {
        id: 2,
        name: 'Soon challenge',
        description: '',
        kind: 'deposit_total',
        ends_on: '2026-12-10',
        days_left: 5,
        current_agorot: 6000,
        target_agorot: 10000,
        bonus_agorot: 0,
      },
    ],
    finished: [],
  },
  achievements: [
    achievement({ id: 1, name: 'Old badge', earned_on: '2026-09-01' }),
    achievement({ id: 2, name: 'New badge', icon: 'trophy', earned_on: '2026-11-18' }),
    achievement({ id: 3, name: 'Not yet badge', earned: false, earned_on: null }),
  ],
  awards: [],
  ...overrides,
});

const earnings: Earnings = {
  interest_this_month: 1910,
  interest_total: 5000,
  interest_on_interest_total: 0,
  bonuses_total: 0,
  plans: [],
};

const recapData = (overrides: Partial<RecapData> = {}): RecapData => ({
  pocket_money_deposited_agorot: 4000,
  other_deposited_agorot: 5000,
  interest_earned_agorot: 1740,
  bonuses_paid_agorot: 1500,
  streaks: [
    { rule_id: 1, name: 'Counted streak', run: 2, months: 3, qualified: true, completed: false },
    { rule_id: 2, name: 'Reset streak', run: 0, months: 6, qualified: false, completed: false },
    { rule_id: 3, name: 'Done streak', run: 0, months: 2, qualified: true, completed: true },
  ],
  challenges_completed: [{ id: 1, name: 'Save fifty', icon: 'flag', bonus_agorot: 1500 }],
  achievements_earned: [{ id: 2, name: 'Helped Grandpa', icon: 'gift', bonus_agorot: 2000 }],
  goals: [
    {
      plan_id: 1,
      name: 'Bike',
      goal_amount_agorot: 90000,
      balance_agorot: 29350,
      remaining_agorot: 60650,
      reached: false,
    },
    {
      plan_id: 2,
      name: 'Headphones',
      goal_amount_agorot: 20000,
      balance_agorot: 20000,
      remaining_agorot: 0,
      reached: true,
    },
  ],
  ...overrides,
});

const recap = (month: string, seen: boolean, data = recapData()): Recap => ({ month, seen, data });

function mount(options: {
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  rewards?: KidRewards;
  recaps?: Recap[];
  earningsReply?: ReturnType<typeof apiError> | { body: unknown };
  extra?: Record<string, never> | Record<string, { status?: number; body?: unknown } | 'network-error'>;
}) {
  const view = renderScreen(
    <>
      <h1 tabIndex={-1}>Home</h1>
      <KidHomeStrip />
    </>,
    {
      path: '/',
      me: TEST_KID,
      lang: options.lang ?? 'en',
      viewport: options.viewport ?? 'desktop',
      api: {
        'GET /api/v1/kids/2/rewards': { body: options.rewards ?? rewards() },
        'GET /api/v1/kids/2/recaps': { body: options.recaps ?? [] },
        'GET /api/v1/kids/2/earnings': options.earningsReply ?? { body: earnings },
        ...options.extra,
      },
    },
  );
  return view;
}

const tx = (
  lang: Lang,
  key: keyof typeof kidHomeStripMessages.en,
  params?: Record<string, string | number>,
) => translate(kidHomeStripMessages, lang, key, params);

const plain = (value: string) => value.replace(/\s/g, ' ');

async function settled(api: { calls: unknown[] }, count = 3) {
  await waitFor(() => expect(api.calls.length).toBeGreaterThanOrEqual(count));
  await new Promise((resolve) => setTimeout(resolve, 30));
}

describe('kid home strip', () => {
  it('the strip renders nothing when there is nothing to show', async () => {
    const { api } = mount({
      rewards: rewards({ features: allOff }),
      earningsReply: apiError(409, 'feature_disabled'),
    });
    await settled(api);
    expect(screen.queryByRole('heading', { name: 'Rewards' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All rewards' })).not.toBeInTheDocument();
  });

  it('the strip renders nothing for an empty kid with every feature on', async () => {
    const { api } = mount({
      rewards: rewards({
        streaks: [],
        challenges: { open: [], finished: [] },
        achievements: [],
      }),
      earningsReply: { body: { ...earnings, interest_this_month: 0 } },
    });
    await settled(api);
    expect(screen.queryByRole('heading', { name: 'Rewards' })).not.toBeInTheDocument();
  });

  it('shows the nearest streak, the soonest challenge and the newest achievement', async () => {
    mount({});
    const strip = await screen.findByRole('region', { name: 'Rewards' });
    expect(within(strip).getByText('Steady saver')).toBeInTheDocument();
    expect(within(strip).queryByText('Long haul')).not.toBeInTheDocument();
    expect(within(strip).getByText('Soon challenge')).toBeInTheDocument();
    expect(within(strip).queryByText('Far challenge')).not.toBeInTheDocument();
    expect(within(strip).getByText('New badge')).toBeInTheDocument();
    expect(within(strip).queryByText('Old badge')).not.toBeInTheDocument();
    expect(within(strip).queryByText('Not yet badge')).not.toBeInTheDocument();
    expect(within(strip).getByText(plain(formatMoney(1910, 'en')))).toBeInTheDocument();
    expect(within(strip).getByText(/Interest this month/)).toBeInTheDocument();
    expect(within(strip).getByRole('link', { name: 'All rewards' })).toHaveAttribute('href', '/rewards');
  });

  it('never picks a finished one-time streak as the nearest', async () => {
    mount({
      rewards: rewards({
        streaks: [
          streak({ rule_id: 7, name: 'Finished once', months: 3, run: 0, completions: 1, repeats: false }),
          streak({ rule_id: 8, name: 'Still going', months: 6, run: 1, needed_agorot: 1000 }),
        ],
      }),
    });
    const strip = await screen.findByRole('region', { name: 'Rewards' });
    expect(within(strip).getByText('Still going')).toBeInTheDocument();
    expect(within(strip).queryByText('Finished once')).not.toBeInTheDocument();
  });

  it('items of a switched-off feature are absent', async () => {
    mount({ rewards: rewards({ features: { ...allOn, streaks: false, achievements: false } }) });
    const strip = await screen.findByRole('region', { name: 'Rewards' });
    expect(within(strip).getByText('Soon challenge')).toBeInTheDocument();
    expect(within(strip).queryByText('Steady saver')).not.toBeInTheDocument();
    expect(within(strip).queryByText('New badge')).not.toBeInTheDocument();
  });

  it('a feature_disabled answer from earnings hides the interest line and nothing else', async () => {
    mount({ earningsReply: apiError(409, 'feature_disabled') });
    const strip = await screen.findByRole('region', { name: 'Rewards' });
    expect(within(strip).getByText('Steady saver')).toBeInTheDocument();
    expect(within(strip).getByText('Soon challenge')).toBeInTheDocument();
    expect(within(strip).getByText('New badge')).toBeInTheDocument();
    expect(within(strip).queryByText(/Interest this month/)).not.toBeInTheDocument();
  });

  it('shows nothing and asks for nothing when a parent is signed in', async () => {
    const { api } = renderScreen(<KidHomeStrip />, { path: '/', me: TEST_PARENT, api: {} });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(api.calls).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('monthly recap', () => {
  describe.each([
    ['he', 'phone'],
    ['he', 'desktop'],
    ['en', 'phone'],
    ['en', 'desktop'],
  ] as const)('in %s at %s', (lang, viewport) => {
    it('an unseen recap opens once the data has loaded', async () => {
      mount({ lang, viewport, recaps: [recap('2026-11-01', false)] });
      const dialog = await screen.findByRole('dialog');
      const month = new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-IL', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(Date.UTC(2026, 10, 1));
      expect(dialog).toHaveAccessibleName(tx(lang, 'recap_title', { month }));
      expect(within(dialog).getByRole('button', { name: tx(lang, 'recap_got_it') })).toBeInTheDocument();
    });
  });

  it('the recap shows deposits, interest, bonuses, streaks, challenges, achievements and goals', async () => {
    mount({ recaps: [recap('2026-11-01', false)] });
    const dialog = await screen.findByRole('dialog');
    const text = (value: number) => plain(formatMoney(value, 'en'));

    const putIn = within(dialog).getByRole('region', { name: 'What you put in' });
    expect(within(putIn).getByText(text(4000))).toBeInTheDocument();
    expect(within(putIn).getByText(text(5000))).toBeInTheDocument();

    const earned = within(dialog).getByRole('region', { name: 'What your money earned by itself' });
    expect(within(earned).getByText(text(1740))).toBeInTheDocument();
    expect(within(earned).getByText(text(1500))).toBeInTheDocument();

    const streaks = within(dialog).getByRole('region', { name: 'Streaks' });
    const counted = within(streaks).getByText('Counted streak').closest('li') as HTMLElement;
    expect(within(counted).getByText('November counted. 2 of 3 months.')).toBeInTheDocument();
    expect(within(counted).getAllByRole('listitem')).toHaveLength(3);
    const reset = within(streaks).getByText('Reset streak').closest('li') as HTMLElement;
    expect(
      within(reset).getByText('November did not count. The count starts again, 0 of 6 months.'),
    ).toBeInTheDocument();
    expect(within(reset).queryByRole('list')).not.toBeInTheDocument();
    const done = within(streaks).getByText('Done streak').closest('li') as HTMLElement;
    expect(within(done).getByText('Streak completed')).toBeInTheDocument();
    expect(within(done).getByText('2 of 2 months.')).toBeInTheDocument();

    const items = within(dialog).getByRole('region', { name: 'Challenges and achievements' });
    expect(within(items).getByText('Save fifty')).toBeInTheDocument();
    expect(within(items).getByText('Challenge completed')).toBeInTheDocument();
    expect(within(items).getByText('Helped Grandpa')).toBeInTheDocument();
    expect(within(items).getByText('New achievement')).toBeInTheDocument();
    expect(within(items).getByText(text(2000))).toBeInTheDocument();

    const goals = within(dialog).getByRole('region', { name: 'Distance to your goals' });
    expect(within(goals).getByText('Bike')).toBeInTheDocument();
    expect(within(goals).getByText(text(60650))).toBeInTheDocument();
    expect(within(goals).getByText('Headphones')).toBeInTheDocument();
    expect(within(goals).getByText('Goal reached')).toBeInTheDocument();
  });

  it('leaves out a section with nothing to say', async () => {
    mount({
      recaps: [
        recap(
          '2026-11-01',
          false,
          recapData({ streaks: [], challenges_completed: [], achievements_earned: [], goals: [] }),
        ),
      ],
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('region', { name: 'Streaks' })).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('region', { name: 'Challenges and achievements' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('region', { name: 'Distance to your goals' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'What you put in' })).toBeInTheDocument();
  });

  it.each([
    ['the Got it button', 'button'],
    ['the close control', 'close'],
    ['Escape', 'escape'],
  ])('dismissing with %s marks that month and older unseen months as seen', async (_name, how) => {
    const { api, user } = mount({
      recaps: [recap('2026-11-01', false), recap('2026-10-01', false), recap('2026-09-01', true)],
      extra: {
        'POST /api/v1/kids/2/recaps/2026-11/seen': { status: 204 },
        'POST /api/v1/kids/2/recaps/2026-10/seen': { status: 204 },
      },
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('November 2026');
    if (how === 'button') await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    else if (how === 'close') await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    else await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(api.calls.filter((call) => call.method === 'POST')).toHaveLength(2));
    expect(api.calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      '/api/v1/kids/2/recaps/2026-11/seen',
      '/api/v1/kids/2/recaps/2026-10/seen',
    ]);
  });

  it('a seen recap does not open', async () => {
    const { api } = mount({ recaps: [recap('2026-11-01', true)] });
    await settled(api);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a recap does not open when the recap feature is off', async () => {
    const { api } = mount({
      rewards: rewards({ features: { ...allOn, recap: false } }),
      recaps: [recap('2026-11-01', false)],
    });
    await settled(api);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a failed mark-seen is silent and the dialog still closes', async () => {
    const { api, user } = mount({
      recaps: [recap('2026-11-01', false)],
      extra: { 'POST /api/v1/kids/2/recaps/2026-11/seen': apiError(500, 'internal') },
    });
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(api.calls.some((call) => call.method === 'POST')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('focus returns to the page after the dialog closes', async () => {
    const { user } = mount({
      recaps: [recap('2026-11-01', false)],
      extra: { 'POST /api/v1/kids/2/recaps/2026-11/seen': { status: 204 } },
    });
    const heading = screen.getByRole('heading', { level: 1 });
    heading.focus();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(heading).toHaveFocus();
  });

  it('renders no control that changes money', async () => {
    mount({ recaps: [recap('2026-11-01', false)] });
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label') ?? button.textContent)
        .sort(),
    ).toEqual(['Close', 'Got it']);
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('spinbutton')).not.toBeInTheDocument();
  });
});
