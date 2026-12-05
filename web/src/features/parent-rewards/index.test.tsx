import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderScreen, TEST_PARENT } from '@/test/render';
import { award, NOA, rewardSettings } from './fixtures';
import ParentRewards from './index';

const labels = ['Waiting bonuses', 'Streak rules', 'Challenges', 'Achievements', 'Settings'];

function api(waitingCount: number) {
  const awards = Array.from({ length: waitingCount }, (_, index) =>
    award({ id: index + 1, kid_id: NOA.id, status: 'waiting', waiting_reason: 'monthly_limit' }),
  );
  return {
    'GET /api/v1/rewards/awards': (request: { query: string }) => ({
      body: request.query.includes('status=waiting') ? awards : [],
    }),
    'GET /api/v1/rewards/settings': {
      body: rewardSettings([{ kid_id: NOA.id, monthly_bonus_limit_agorot: 5000 }]),
    },
    'GET /api/v1/users': { body: [TEST_PARENT, NOA] },
  };
}

describe('parent rewards shell', () => {
  it('shows five tabs and opens the one in the address', async () => {
    renderScreen(<ParentRewards />, { path: '/parent/rewards?tab=settings', lang: 'en', api: api(0) });
    const tabs = within(await screen.findByRole('navigation', { name: 'Rewards section' })).getAllByRole(
      'link',
    );
    expect(tabs.map((tab) => tab.textContent)).toEqual(labels);
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { name: 'Whole bank' })).toBeInTheDocument();
  });

  it('the phone and desktop tab controls list the same five', async () => {
    renderScreen(<ParentRewards />, { path: '/parent/rewards', lang: 'en', viewport: 'phone', api: api(0) });
    const select = await screen.findByRole('combobox', { name: 'Rewards section' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(labels);

    cleanup();
    renderScreen(<ParentRewards />, {
      path: '/parent/rewards',
      lang: 'en',
      viewport: 'desktop',
      api: api(0),
    });
    const tabs = within(await screen.findByRole('navigation', { name: 'Rewards section' })).getAllByRole(
      'link',
    );
    expect(tabs.map((tab) => tab.textContent)).toEqual(labels);
  });

  it('the desktop waiting pill is named in words', async () => {
    renderScreen(<ParentRewards />, {
      path: '/parent/rewards',
      lang: 'en',
      viewport: 'desktop',
      api: api(2),
    });
    expect(await screen.findByRole('link', { name: 'Waiting bonuses 2 waiting' })).toBeInTheDocument();
  });

  it('the waiting count is on the tab', async () => {
    renderScreen(<ParentRewards />, { path: '/parent/rewards', lang: 'en', viewport: 'phone', api: api(2) });
    const select = await screen.findByRole('combobox', { name: 'Rewards section' });
    expect(within(select).getByRole('option', { name: 'Waiting bonuses (2)' })).toBeInTheDocument();
  });
});
