import { readFileSync } from 'node:fs';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearSlots, registerSlot } from '@/app/slots';
import KidHome from '@/features/kid-home';
import type { Home, Reminder } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { type Lang, translate } from '@/lib/i18n';
import { renderScreen, TEST_KID, TEST_PARENT } from '@/test/render';
import { ReminderCard } from './index';
import { kidReminderMessages } from './messages';

const REMINDER_PATH = '/api/v1/kids/2/reminder';

const askEarly: Reminder = {
  show: true,
  state: 'ask',
  amount_agorot: 2000,
  urgency: 'early',
  days_left: 7,
  plan_id: 3,
  source: '',
};

// The DOM text has plain spaces (testing-library normalises whitespace); the formatter uses a no-break space.
const plainSpaces = (value: string) => value.replace(/\s/g, ' ');

afterEach(() => {
  clearSlots();
});

function mountCard(reminder: Reminder, options: { lang?: Lang; viewport?: 'phone' | 'desktop' } = {}) {
  return renderScreen(<ReminderCard />, {
    path: '/',
    me: TEST_KID,
    lang: options.lang ?? 'en',
    viewport: options.viewport ?? 'desktop',
    api: { [`GET ${REMINDER_PATH}`]: { body: reminder } },
  });
}

describe('kid reminder card', () => {
  it('renders nothing when the API says not to show', async () => {
    const { api } = mountCard({
      ...askEarly,
      show: false,
      state: '',
      urgency: '',
      plan_id: null,
      source: '',
    });

    await waitFor(() => expect(api.calls.some((call) => call.path === REMINDER_PATH)).toBe(true));
    expect(screen.queryByTestId('kid-home-reminder')).not.toBeInTheDocument();
  });

  it('renders nothing for a failed request', async () => {
    const { api } = renderScreen(<ReminderCard />, {
      path: '/',
      me: TEST_KID,
      lang: 'en',
      api: { [`GET ${REMINDER_PATH}`]: 'network-error' },
    });

    await waitFor(() => expect(api.calls.some((call) => call.path === REMINDER_PATH)).toBe(true));
    expect(screen.queryByTestId('kid-home-reminder')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders nothing for a parent, without asking for the reminder', async () => {
    const { api } = renderScreen(<ReminderCard />, {
      path: '/',
      me: TEST_PARENT,
      lang: 'en',
      api: { [`GET ${REMINDER_PATH}`]: { body: askEarly } },
    });

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(api.calls.some((call) => call.path === REMINDER_PATH)).toBe(false);
    expect(screen.queryByTestId('kid-home-reminder')).not.toBeInTheDocument();
  });

  type Row = {
    name: string;
    key: 'ask_early' | 'ask_soon' | 'ask_last' | 'waiting' | 'plain';
    reminder: Reminder;
    en: (amount: string) => string;
    hasButton: boolean;
    warning: boolean;
  };

  const rows: Row[] = [
    {
      name: 'ask, early',
      key: 'ask_early',
      reminder: askEarly,
      en: (amount) => `Save ${amount} more this month to reach your monthly saving.`,
      hasButton: true,
      warning: false,
    },
    {
      name: 'ask, soon',
      key: 'ask_soon',
      reminder: { ...askEarly, urgency: 'soon' },
      en: (amount) => `7 days left this month — ask for ${amount} to reach your monthly saving.`,
      hasButton: true,
      warning: false,
    },
    {
      name: 'ask, last',
      key: 'ask_last',
      reminder: { ...askEarly, urgency: 'last', days_left: 1 },
      en: (amount) => `Last chance this month: ask for ${amount} today.`,
      hasButton: true,
      warning: true,
    },
    {
      name: 'waiting',
      key: 'waiting',
      reminder: { ...askEarly, state: 'waiting', urgency: '' },
      en: (amount) => `Waiting for a parent: ${amount}. It counts once it's deposited.`,
      hasButton: false,
      warning: false,
    },
    {
      name: 'plain',
      key: 'plain',
      reminder: { ...askEarly, state: 'plain', urgency: '', amount_agorot: 0, days_left: 0 },
      en: () => 'Want to save something this month?',
      hasButton: true,
      warning: false,
    },
  ];

  describe.each(rows)('the $name row', (row) => {
    it('shows the English sentence', async () => {
      mountCard(row.reminder, { lang: 'en' });

      const card = await screen.findByTestId('kid-home-reminder');
      expect(card).toHaveTextContent(plainSpaces(row.en(formatMoney(2000, 'en'))));
    });

    it('shows the Hebrew sentence', async () => {
      mountCard(row.reminder, { lang: 'he' });

      const card = await screen.findByTestId('kid-home-reminder');
      const amount = formatMoney(2000, 'he');
      const sentence = translate(kidReminderMessages, 'he', row.key, {
        amount,
        days: row.reminder.days_left,
        count: row.reminder.days_left,
      });
      expect(card).toHaveTextContent(plainSpaces(sentence));
    });

    it(row.hasButton ? 'has the ask button' : 'has no ask button', async () => {
      mountCard(row.reminder, { lang: 'en' });

      await screen.findByTestId('kid-home-reminder');
      const button = screen.queryByRole('link', { name: 'Ask to deposit' });
      if (row.hasButton) expect(button).toBeInTheDocument();
      else expect(button).not.toBeInTheDocument();
    });
  });

  it('Hebrew uses the right plural for 1, 2 and 7 days', async () => {
    const forDays = (days: number) => ({ ...askEarly, urgency: 'soon' as const, days_left: days });

    mountCard(forDays(1), { lang: 'he' });
    expect(await screen.findByTestId('kid-home-reminder')).toHaveTextContent(
      'נשאר יום אחד החודש — אפשר לבקש',
    );
    cleanup();

    mountCard(forDays(2), { lang: 'he' });
    expect(await screen.findByTestId('kid-home-reminder')).toHaveTextContent(
      'נשארו יומיים החודש — אפשר לבקש',
    );
    cleanup();

    mountCard(forDays(7), { lang: 'he' });
    expect(await screen.findByTestId('kid-home-reminder')).toHaveTextContent(
      'נשארו 7 ימים החודש — אפשר לבקש',
    );
  });

  it('the Hebrew waiting sentence and button wording are pinned', async () => {
    mountCard(askEarly, { lang: 'he' });
    expect(await screen.findByRole('link', { name: 'לבקש הפקדה' })).toBeInTheDocument();
    cleanup();

    mountCard({ ...askEarly, state: 'waiting', urgency: '' }, { lang: 'he' });
    const card = await screen.findByTestId('kid-home-reminder');
    expect(card).toHaveTextContent(
      plainSpaces(`מחכה להורה: ${formatMoney(2000, 'he')}. זה נספר אחרי שההפקדה נרשמת.`),
    );
  });

  it('the last-chance card uses the warning tone and no error class', async () => {
    mountCard({ ...askEarly, urgency: 'last', days_left: 1 }, { lang: 'en' });

    const card = await screen.findByTestId('kid-home-reminder');
    expect(card).toHaveClass('warning');
    expect(card).not.toHaveClass('error');
  });

  it('the button opens the ask form with the suggested amount and plan', async () => {
    mountCard({ ...askEarly, source: 'pocket_money' }, { lang: 'en' });

    const button = await screen.findByRole('link', { name: 'Ask to deposit' });
    expect(button).toHaveAttribute('href', '/plans/3/ask?amount=2000&source=pocket_money');
  });

  it('the waiting card has no button', async () => {
    mountCard({ ...askEarly, state: 'waiting', urgency: '' }, { lang: 'en' });

    await screen.findByTestId('kid-home-reminder');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('the card and the strip both render on Home at 360 px without sideways scroll', async () => {
    registerSlot('kid-home-reminder', ReminderCard);
    registerSlot('kid-home-strip', () => <p data-testid="kid-home-strip">strip</p>);
    const home: Home = {
      total_saved: 41260,
      total_interest_earned: 5260,
      total_bonuses_earned: 0,
      plans: [],
    };
    renderScreen(<KidHome />, {
      path: '/',
      me: TEST_KID,
      lang: 'en',
      viewport: 'phone',
      api: {
        'GET /api/v1/home': { body: home },
        [`GET ${REMINDER_PATH}`]: { body: askEarly },
      },
    });

    expect(await screen.findByTestId('kid-home-reminder')).toBeInTheDocument();
    expect(screen.getByTestId('kid-home-strip')).toBeInTheDocument();

    // jsdom has no layout, so sideways scroll cannot be measured here: the card's CSS must not pin a pixel width.
    const css = readFileSync(`${import.meta.dirname}/kid-reminder.module.css`, 'utf8');
    expect(css).not.toMatch(/(^|[\s;{])(min-|max-)?width:\s*\d+px/);
  });
});
