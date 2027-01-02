import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { KidRewards, Recap } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { type Lang, type Message, translate } from '@/lib/i18n';
import { rewardMessages } from '@/rewards';
import { renderScreen, TEST_KID } from '@/test/render';
import KidRewardsScreen from '.';
import { kidRewardsMessages } from './messages';

const allOn = {
  streaks: true,
  challenges: true,
  achievements: true,
  forecast: true,
  simulator: true,
  earnings: true,
  recap: true,
  requests: true,
};

const rewards: KidRewards = {
  features: allOn,
  streaks: [
    {
      rule_id: 1,
      name: 'Steady saver',
      amount_agorot: 3000,
      months: 3,
      bonus_agorot: 1000,
      run: 2,
      completions: 0,
      repeats: true,
      month_so_far_agorot: 2000,
      needed_agorot: 1000,
    },
  ],
  challenges: {
    open: [
      {
        id: 5,
        name: 'Bike fund',
        description: 'Put 100 aside by the end of December',
        kind: 'deposit_total',
        ends_on: '2026-12-31',
        days_left: 27,
        current_agorot: 6000,
        target_agorot: 10000,
        bonus_agorot: 1500,
      },
    ],
    finished: [
      {
        id: 6,
        name: 'Save 50 in October',
        outcome: 'failed',
        ended_on: '2026-10-31',
        bonus_agorot: 0,
      },
    ],
  },
  achievements: [
    {
      id: 8,
      name: 'Interest starter',
      description: 'Earn at least one shekel of interest',
      icon: 'sprout',
      kind: 'interest_total',
      earned: false,
      earned_on: null,
      current: 52,
      target: 100,
      bonus_agorot: 500,
    },
    {
      id: 9,
      name: 'Garden day',
      description: 'A whole Friday in the garden',
      icon: 'gift',
      kind: 'parent_awarded',
      earned: true,
      earned_on: '2026-11-18',
      current: 0,
      target: 0,
      bonus_agorot: 2000,
    },
  ],
  awards: [
    {
      id: 21,
      title: 'Save 50 in November',
      source_kind: 'challenge',
      source_id: 5,
      earned_on: '2026-11-22',
      bonus_agorot: 1500,
      bonus_status: 'paid',
      bonus_reversed: false,
    },
    {
      id: 22,
      title: 'Helped Grandpa',
      source_kind: 'achievement',
      source_id: 9,
      earned_on: '2026-11-18',
      bonus_agorot: 2000,
      bonus_status: 'waiting',
      bonus_reversed: false,
    },
    {
      id: 23,
      title: 'First interest',
      source_kind: 'manual',
      source_id: 0,
      earned_on: '2026-07-01',
      bonus_agorot: 0,
      bonus_status: 'none',
      bonus_reversed: false,
    },
  ],
};

const novemberRecap: Recap = {
  month: '2026-11-01',
  seen: false,
  data: {
    pocket_money_deposited_agorot: 4000,
    other_deposited_agorot: 5000,
    interest_earned_agorot: 1740,
    bonuses_paid_agorot: 1500,
    streaks: [
      { rule_id: 1, name: 'Steady saver', run: 2, months: 3, qualified: true, completed: false },
      { rule_id: 2, name: 'Big saver', run: 0, months: 6, qualified: false, completed: false },
    ],
    challenges_completed: [{ id: 21, name: 'Save 50 in November', icon: 'flag', bonus_agorot: 1500 }],
    achievements_earned: [],
    goals: [
      {
        plan_id: 3,
        name: 'Bike',
        goal_amount_agorot: 90000,
        balance_agorot: 29350,
        remaining_agorot: 60650,
        reached: false,
      },
    ],
  },
};

const octoberRecap: Recap = {
  month: '2026-10-01',
  seen: true,
  data: {
    pocket_money_deposited_agorot: 4000,
    other_deposited_agorot: 0,
    interest_earned_agorot: 900,
    bonuses_paid_agorot: 0,
    streaks: [],
    challenges_completed: [],
    achievements_earned: [],
    goals: [],
  },
};

const rewardsApi = (body: KidRewards = rewards) => ({
  'GET /api/v1/kids/2/rewards': { body },
  'GET /api/v1/kids/2/recaps': { body: [octoberRecap, novemberRecap] },
});

function screenWith(
  body: KidRewards = rewards,
  options: { lang?: Lang; viewport?: 'phone' | 'desktop' } = {},
) {
  return renderScreen(<KidRewardsScreen />, {
    path: '/rewards',
    me: TEST_KID,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: rewardsApi(body),
  });
}

const messageText = (message: Message) =>
  typeof message === 'string' ? message : Object.values(message).join(' ');

const plainSpaces = (value: string) => value.replace(/\s/g, ' ');

const tx = (lang: Lang, key: keyof typeof rewardMessages.en) => translate(rewardMessages, lang, key);

const sectionNames: Record<Lang, string[]> = {
  he: ['רצפים', 'אתגרים', 'הישגים', 'מה הרווחתי', 'סיכומים חודשיים'],
  en: ['Streaks', 'Challenges', 'Achievements', 'What you earned', 'Monthly recaps'],
};

describe('kid rewards', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    expect(Object.keys(kidRewardsMessages.he).sort()).toEqual(Object.keys(kidRewardsMessages.en).sort());
    for (const [key, message] of Object.entries(kidRewardsMessages.he)) {
      expect(hebrew.test(messageText(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(kidRewardsMessages.en)) {
      expect(hebrew.test(messageText(message)), `en.${key}`).toBe(false);
    }
  });

  describe.each([
    ['he', 'phone'],
    ['he', 'desktop'],
    ['en', 'phone'],
    ['en', 'desktop'],
  ] as const)('in %s at %s', (lang, viewport) => {
    it('shows the heading and the five sections in order', async () => {
      screenWith(rewards, { lang, viewport });

      expect(
        await screen.findByRole('heading', { level: 1, name: lang === 'he' ? 'פרסים' : 'Rewards' }),
      ).toBeInTheDocument();
      const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
      expect(headings).toEqual(sectionNames[lang]);
    });

    it('lists awards with date, title, bonus and status', async () => {
      screenWith(rewards, { lang, viewport });

      expect(await screen.findByText('Save 50 in November')).toBeInTheDocument();
      // The earned section, not the achievement badges, which repeat a waiting status.
      const earned = screen.getByRole('region', {
        name: translate(kidRewardsMessages, lang, 'section_earned'),
      });
      expect(within(earned).getByText(formatDate('2026-11-22', lang))).toBeInTheDocument();
      expect(within(earned).getByText(plainSpaces(formatMoney(1500, lang)))).toBeInTheDocument();
      expect(within(earned).getByText(tx(lang, 'bonus_paid'))).toBeInTheDocument();
      expect(within(earned).getByText(tx(lang, 'bonus_waiting'))).toBeInTheDocument();
    });
  });

  describe.each([
    ['Streaks', 'streaks'],
    ['Challenges', 'challenges'],
    ['Achievements', 'achievements'],
    ['Monthly recaps', 'recap'],
  ] as const)('the %s section', (heading, feature) => {
    it('is not rendered when its feature is off', async () => {
      screenWith({ ...rewards, features: { ...allOn, [feature]: false } });

      expect(await screen.findByText('Save 50 in November')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { level: 2, name: heading })).not.toBeInTheDocument();
    });
  });

  it('hides what you earned when nothing is earned and streaks, challenges and achievements are all off', async () => {
    screenWith({
      ...rewards,
      awards: [],
      features: { ...allOn, streaks: false, challenges: false, achievements: false },
    });

    expect(await screen.findByRole('heading', { level: 2, name: 'Monthly recaps' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'What you earned' })).not.toBeInTheDocument();
  });

  it('shows what you earned whatever the switches say when there are earned entries', async () => {
    screenWith({
      ...rewards,
      features: { ...allOn, streaks: false, challenges: false, achievements: false, recap: false },
    });

    expect(await screen.findByRole('heading', { level: 2, name: 'What you earned' })).toBeInTheDocument();
    expect(screen.getByText('Save 50 in November')).toBeInTheDocument();
  });

  it('shows the all-off empty state and asks for nothing else when every feature is off and nothing is earned', async () => {
    const { api } = screenWith({
      ...rewards,
      awards: [],
      features: { ...allOn, streaks: false, challenges: false, achievements: false, recap: false },
    });

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Rewards are switched off right now' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('A parent can switch them on. Whatever was already earned is kept.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'What you earned' })).not.toBeInTheDocument();
    expect(api.calls.some((call) => call.path.endsWith('/recaps'))).toBe(false);
  });

  it('an earned achievement shows the bonus status of its own award, matched by source id', async () => {
    screenWith(rewards, { lang: 'en' });

    const badge = (await screen.findByText('Garden day')).closest('li') as HTMLElement;
    expect(within(badge).getByText('Earned')).toBeInTheDocument();
    expect(within(badge).getByText('Waiting for a parent')).toBeInTheDocument();
  });

  it('a finished challenge shows its outcome in words', async () => {
    screenWith(rewards, { lang: 'en' });

    expect(await screen.findByRole('heading', { level: 3, name: 'Finished' })).toBeInTheDocument();
    expect(screen.getByText('Not completed')).toBeInTheDocument();
  });

  it('an award with no bonus says so and shows no status', async () => {
    screenWith(rewards, { lang: 'en' });

    const row = (await screen.findByText('First interest')).closest('tr') ?? document.body;
    expect(within(row as HTMLElement).getByText('No bonus')).toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText(/None|Not paid/)).not.toBeInTheDocument();
  });

  it('the band counts the earned achievements', async () => {
    screenWith(rewards, { lang: 'en' });

    expect(await screen.findByText('1 of 2 achievements earned')).toBeInTheDocument();
  });

  it('achievements show the earned ones first', async () => {
    screenWith(rewards, { lang: 'en' });

    const earned = await screen.findByText('Garden day');
    const notYet = screen.getByText('Interest starter');
    expect(earned.compareDocumentPosition(notYet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('lists recaps newest first and opens one with its figures without marking it seen', async () => {
    const { api, user } = screenWith(rewards, { lang: 'en' });

    const openNovember = await screen.findByRole('button', { name: 'View the recap for November 2026' });
    const openOctober = screen.getByRole('button', { name: 'View the recap for October 2026' });
    expect(openNovember.compareDocumentPosition(openOctober) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(openNovember);
    const dialog = await screen.findByRole('dialog', { name: 'Your savings in November 2026' });
    expect(within(dialog).getByText('From pocket money')).toBeInTheDocument();
    expect(within(dialog).getByText(plainSpaces(formatMoney(4000, 'en')))).toBeInTheDocument();
    expect(
      within(dialog).getByText(plainSpaces(formatMoney(29350, 'en')), { exact: false }),
    ).toBeInTheDocument();
    expect(api.calls.some((call) => call.path.endsWith('/seen'))).toBe(false);
    expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('a streak whose count reset shows the sentence only, with no month marks', async () => {
    const { user } = screenWith(rewards, { lang: 'en' });

    await user.click(await screen.findByRole('button', { name: 'View the recap for November 2026' }));
    const dialog = await screen.findByRole('dialog', { name: 'Your savings in November 2026' });
    expect(
      within(dialog).getByText('November did not count. The count starts again, 0 of 6 months.'),
    ).toBeInTheDocument();
    expect(within(dialog).getAllByText('Month 1: counted')).toHaveLength(1);
    expect(within(dialog).queryByText('Month 4: still to go')).not.toBeInTheDocument();
  });

  it('renders no button or link that changes money', async () => {
    const { api, user } = screenWith(rewards, { lang: 'en' });

    await user.click(await screen.findByRole('button', { name: 'View the recap for November 2026' }));
    await screen.findByRole('dialog', { name: 'Your savings in November 2026' });
    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent);
    for (const name of names) {
      expect(name).toMatch(/^(View the recap for|Close|Got it|View$)/);
    }
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it("another kid's data is never requested", async () => {
    const { api } = screenWith(rewards, { lang: 'en' });

    await screen.findByRole('heading', { level: 1, name: 'Rewards' });
    const kidPaths = api.calls.map((call) => call.path).filter((path) => path.startsWith('/api/v1/kids/'));
    expect(kidPaths.length).toBeGreaterThan(0);
    for (const path of kidPaths) expect(path.startsWith(`/api/v1/kids/${TEST_KID.id}/`)).toBe(true);
  });
});
