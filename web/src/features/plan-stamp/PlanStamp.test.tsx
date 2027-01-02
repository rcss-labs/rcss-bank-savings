import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EMBLEMS, type Emblem } from '@/art';
import { ApiError } from '@/lib/api';
import { common, errors, type Lang, translate } from '@/lib/i18n';
import { renderScreen } from '@/test/render';
import { ChangeStamp, type ChangeStampProps } from './index';
import { planStampMessages } from './messages';

type Key = keyof typeof planStampMessages.en;
const t = (lang: Lang, key: Key) => translate(planStampMessages, lang, key);
const stampName = (lang: Lang, emblem: Emblem) => t(lang, `stamp_${emblem}` as Key);

const TRIP = { name: 'Trip', goal_name: null, is_goal: false };

function renderChange(plan: ChangeStampProps['plan'], onSave: ChangeStampProps['onSave'], lang: Lang = 'en') {
  return renderScreen(<ChangeStamp plan={plan} onSave={onSave} />, { lang }).user;
}

async function openDialog(user: UserEvent, lang: Lang = 'en') {
  await user.click(screen.getByRole('button', { name: t(lang, 'change') }));
}

describe('ChangeStamp', () => {
  describe.each(['en', 'he'] as const)('in %s', (lang) => {
    it('offers Automatic and the 20 stamps, in order', async () => {
      const user = renderChange({ ...TRIP, emblem: null }, vi.fn(), lang);
      await openDialog(user, lang);
      const group = screen.getByRole('radiogroup', { name: t(lang, 'legend') });
      const labels = within(group)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent);
      expect(labels).toEqual([t(lang, 'stamp_auto'), ...EMBLEMS.map((emblem) => stampName(lang, emblem))]);
    });
  });

  it('opens with the stored stamp checked', async () => {
    const user = renderChange({ ...TRIP, emblem: 'sprout' }, vi.fn());
    await openDialog(user);
    expect(screen.getByRole('radio', { name: 'Sprout' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Automatic' })).not.toBeChecked();
  });

  it('opens with Automatic checked when no stamp is stored, and shows the automatic stamp', async () => {
    const user = renderChange({ ...TRIP, emblem: null }, vi.fn());
    await openDialog(user);
    const automatic = screen.getByRole('radio', { name: 'Automatic' });
    expect(automatic).toBeChecked();
    expect(automatic.closest('label')?.querySelector('svg')).not.toBeNull();
  });

  it('saves the chosen stamp and closes', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = renderChange({ ...TRIP, emblem: null }, onSave);
    await openDialog(user);
    await user.click(screen.getByRole('radio', { name: 'Rocket' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith('rocket');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('saves null when Automatic is chosen', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = renderChange({ ...TRIP, emblem: 'rocket' }, onSave);
    await openDialog(user);
    await user.click(screen.getByRole('radio', { name: 'Automatic' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('keeps the dialog open with the choice and the message when a save is refused, then starts again on reopen', async () => {
    const onSave = vi.fn().mockRejectedValue(new ApiError(409, 'plan_not_active', 'closed'));
    const user = renderChange({ ...TRIP, emblem: 'sprout' }, onSave);
    await openDialog(user);
    await user.click(screen.getByRole('radio', { name: 'Rocket' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(translate(errors, 'en', 'plan_not_active'))).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Rocket' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: translate(common, 'en', 'cancel') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await openDialog(user);
    expect(screen.getByRole('radio', { name: 'Sprout' })).toBeChecked();
    expect(screen.queryByText(translate(errors, 'en', 'plan_not_active'))).toBeNull();
  });

  it('stays open while saving, so the answer is never missed', async () => {
    let refuse: (reason: ApiError) => void = () => {};
    const onSave = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    const user = renderChange({ ...TRIP, emblem: null }, onSave);
    await openDialog(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    refuse(new ApiError(409, 'plan_not_active', 'closed'));
    expect(await screen.findByText(translate(errors, 'en', 'plan_not_active'))).toBeInTheDocument();
  });
});
