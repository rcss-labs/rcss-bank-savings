import { readFileSync } from 'node:fs';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Lang, RequestOptions } from '@/lib/api';
import { type Message, translate } from '@/lib/i18n';
import { apiError, type mockApi } from '@/test/mockApi';
import { renderApp, TEST_KID } from '@/test/render';
import { bothSources, plan, request, summary } from './fixtures';
import { kidRequestsMessages } from './messages';

const OPTIONS = 'GET /api/v1/plans/7/deposit-request-options';

type Setup = {
  path?: string;
  options?: Partial<RequestOptions>;
  lang?: Lang;
  viewport?: 'phone' | 'desktop';
  api?: Parameters<typeof mockApi>[0];
};

function renderAsk(setup: Setup = {}) {
  return renderApp({
    path: setup.path ?? '/plans/7/ask',
    me: TEST_KID,
    lang: setup.lang ?? 'en',
    viewport: setup.viewport ?? 'desktop',
    api: {
      'GET /api/v1/plans/7': { body: plan },
      [OPTIONS]: { body: { ...bothSources, ...setup.options } },
      // The plan screen the form returns to.
      'GET /api/v1/plans/7/summary': { body: summary },
      'GET /api/v1/plans/7/entries': { body: [] },
      'GET /api/v1/plans/7/series': {
        body: { history: [{ date: '2026-06-05', balance: 8000 }], projection: [] },
      },
      ...setup.api,
    },
  });
}

const messageText = (message: Message) =>
  typeof message === 'string' ? message : Object.values(message).join(' ');
const t = (lang: Lang, key: keyof typeof kidRequestsMessages.en) => translate(kidRequestsMessages, lang, key);

const form = () => screen.findByLabelText('How much to deposit');
const amountField = () => screen.getByLabelText('How much to deposit');
const continueButton = () => screen.getByRole('button', { name: 'Continue to review' });
const sendButton = () => screen.getByRole('button', { name: 'Send the request' });
const posts = (api: ReturnType<typeof renderAsk>['api']) =>
  api.calls.filter((call) => call.method === 'POST');

/** Continue from the details step and wait for the review step. */
async function toReview(user: ReturnType<typeof renderAsk>['user']) {
  await user.click(continueButton());
  await screen.findByRole('heading', { level: 2, name: 'Check your request' });
}

/** Continue is pressed and turned down: the reason is listed and nothing moves on or is sent. */
async function refusedAtDetails(user: ReturnType<typeof renderAsk>['user'], problem: string | RegExp) {
  await user.click(continueButton());
  const summary = await screen.findByRole('group', { name: 'One field needs fixing' });
  expect(within(summary).getByRole('button', { name: problem })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Check your request' })).toBeNull();
}

describe('AskForm', () => {
  it('parity: every message has a Hebrew and an English value, and only the right script', () => {
    const hebrew = /[֐-׿]/;
    expect(Object.keys(kidRequestsMessages.he).sort()).toEqual(Object.keys(kidRequestsMessages.en).sort());
    for (const [key, message] of Object.entries(kidRequestsMessages.he)) {
      expect(hebrew.test(messageText(message)), `he.${key}`).toBe(true);
    }
    for (const [key, message] of Object.entries(kidRequestsMessages.en)) {
      expect(hebrew.test(messageText(message)), `en.${key}`).toBe(false);
    }
  });

  it('speaks Hebrew', async () => {
    renderAsk({ lang: 'he' });
    expect(await screen.findByLabelText(t('he', 'amount_label'))).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: t('he', 'ask_title') })).toBeInTheDocument();
  });

  it('draws the stamp chosen for the plan', async () => {
    renderAsk({ api: { 'GET /api/v1/plans/7': { body: { ...plan, emblem: 'rocket' } } } });
    await form();
    expect(document.querySelector('svg[data-emblem="rocket"]')).toBeInTheDocument();
  });

  it('prefills the amount and the source from the address', async () => {
    renderAsk({ path: '/plans/7/ask?amount=2000&source=external' });
    await form();
    expect(amountField()).toHaveValue('20.00');
    expect(screen.getByRole('radio', { name: 'Gift money' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Pocket money' })).not.toBeChecked();
  });

  it('ignores a huge amount in the address', async () => {
    renderAsk({ path: '/plans/7/ask?amount=99999999999999999999&source=external' });
    await form();
    expect(amountField()).toHaveValue('');
  });

  it('asks for the source only when the plan accepts both', async () => {
    const { user, api } = renderAsk({
      options: { sources: ['external'] },
      api: { 'POST /api/v1/deposit-requests': { body: request() } },
    });
    await form();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await user.type(amountField(), '5');
    await toReview(user);
    await user.click(sendButton());
    await waitFor(() => expect(api.calls.some((call) => call.method === 'POST')).toBe(true));
    expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({ source: 'external' });
  });

  it('shows the up-to hint net of pending requests', async () => {
    renderAsk({ options: { max_agorot: 12000, pending_agorot: 4000 } });
    await form();
    expect(screen.getByText(/Room left to ask: .*120\.00/)).toBeInTheDocument();
  });

  it('has no up-to hint when the plan has no cap', async () => {
    renderAsk({ options: { max_agorot: null } });
    await form();
    expect(screen.queryByText(/up to/)).toBeNull();
  });

  it('says a parent has to approve and that it counts once deposited', async () => {
    renderAsk();
    await form();
    expect(
      screen.getByText('A parent has to approve this. It counts once it is deposited.'),
    ).toBeInTheDocument();
  });

  it('refuses an amount above the room, zero and an empty amount at the field', async () => {
    const { user, api } = renderAsk({
      options: { max_agorot: 12000 },
      path: '/plans/7/ask?source=pocket_money',
    });
    await form();
    await refusedAtDetails(user, 'Enter how much to deposit');

    await user.type(amountField(), '120.01');
    expect(await screen.findAllByText(/You can ask for up to .*120\.00$/)).not.toHaveLength(0);
    await refusedAtDetails(user, /You can ask for up to .*120\.00/);

    await user.clear(amountField());
    await user.type(amountField(), '0');
    expect(await screen.findAllByText('The amount must be more than zero')).not.toHaveLength(0);
    await refusedAtDetails(user, 'The amount must be more than zero');

    await user.clear(amountField());
    await refusedAtDetails(user, 'Enter how much to deposit');

    await user.type(amountField(), '120');
    await toReview(user);
    expect(sendButton()).toBeEnabled();
    expect(posts(api)).toHaveLength(0);
  });

  it('refuses a missing source', async () => {
    const { user, api } = renderAsk({ path: '/plans/7/ask?amount=1000' });
    await form();
    await refusedAtDetails(user, 'Choose which money');
    expect(posts(api)).toHaveLength(0);
  });

  it('refuses a note over 200 characters', async () => {
    const { user } = renderAsk({ path: '/plans/7/ask?amount=1000&source=pocket_money' });
    await form();
    const note = screen.getByLabelText('Note for a parent (optional)');
    expect(note).toHaveAttribute('maxlength', '200');
    fireEvent.change(note, { target: { value: 'x'.repeat(201) } });
    expect(await screen.findByText('The note can be up to 200 characters')).toBeInTheDocument();
    await refusedAtDetails(user, 'The note can be up to 200 characters');
    await user.clear(note);
    await toReview(user);
    expect(sendButton()).toBeEnabled();
  });

  it('names the plan under the title, without the kid, and shows its stamp', async () => {
    renderAsk();
    await form();
    const header = document.querySelector('[data-page] [data-surface="brand"]') as HTMLElement;
    expect(header).toHaveTextContent(/Into .?Bike.?(?!,)/);
    expect(header).not.toHaveTextContent(TEST_KID.display_name);
    expect(header.querySelector('svg[viewBox="0 0 60 72"]')).toBeInTheDocument();
  });

  it('puts the amount on the last line of the review slip', async () => {
    const { user } = renderAsk({ path: '/plans/7/ask?amount=1000&source=pocket_money' });
    await form();
    await toReview(user);
    expect([...document.querySelectorAll('main section dt')].at(-1)).toHaveTextContent('Amount');
  });

  it('sends nothing before the review is confirmed', async () => {
    const { user, api } = renderAsk({ path: '/plans/7/ask?amount=1000&source=pocket_money' });
    await form();
    await toReview(user);
    expect(screen.getByText('No note')).toBeInTheDocument();
    expect(posts(api)).toHaveLength(0);
  });

  it('sends plan, amount, source and note with an Idempotency-Key after review, and shows the sent receipt with the way back to the plan', async () => {
    const { user, api } = renderAsk({
      api: {
        'POST /api/v1/deposit-requests': {
          body: request({ amount_agorot: 2000, source: 'external', note: 'For the lock' }),
        },
      },
    });
    await form();
    await user.type(amountField(), '20');
    await user.click(screen.getByRole('radio', { name: 'Gift money' }));
    await user.type(screen.getByLabelText('Note for a parent (optional)'), 'For the lock');
    await toReview(user);
    await user.click(sendButton());

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Your request was sent' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Gift money')).toBeInTheDocument();
    expect(screen.getByText('For the lock')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send the request' })).toBeNull();
    expect(posts(api)).toHaveLength(1);
    const [post] = posts(api);
    expect(post?.body).toEqual({ plan_id: 7, amount_agorot: 2000, source: 'external', note: 'For the lock' });
    expect(post?.headers['idempotency-key']).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Back to the plan' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bike' })).toBeInTheDocument();
  });

  it('shows on the receipt what the server returned, not what was typed', async () => {
    const { user } = renderAsk({
      path: '/plans/7/ask?amount=1000&source=pocket_money',
      api: {
        'POST /api/v1/deposit-requests': {
          body: request({ amount_agorot: 900, source: 'external', note: 'As stored' }),
        },
      },
    });
    await form();
    await toReview(user);
    await user.click(sendButton());
    const heading = await screen.findByRole('heading', { level: 2, name: 'Your request was sent' });
    const receipt = heading.closest('section') as HTMLElement;
    expect(receipt).toHaveTextContent('9.00');
    expect(receipt).toHaveTextContent('Gift money');
    expect(receipt).toHaveTextContent('As stored');
    expect(receipt).not.toHaveTextContent('10.00');
  });

  it('reuses the key for a retry of the same input', async () => {
    let attempts = 0;
    const { user, api } = renderAsk({
      path: '/plans/7/ask?amount=1000&source=pocket_money',
      api: {
        'POST /api/v1/deposit-requests': () => {
          attempts += 1;
          return attempts === 1 ? 'network-error' : { body: request() };
        },
      },
    });
    await form();
    await toReview(user);
    await user.click(sendButton());
    expect(await screen.findByText(/it will not be sent twice/)).toBeInTheDocument();
    // Going back and through the review again without a change is still the same request.
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    await toReview(user);
    await user.click(sendButton());
    await screen.findByRole('heading', { level: 2, name: 'Your request was sent' });
    const keys = posts(api).map((call) => call.headers['idempotency-key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('a changed amount after going back gets a new key', async () => {
    let attempts = 0;
    const { user, api } = renderAsk({
      path: '/plans/7/ask?amount=1000&source=pocket_money',
      api: {
        'POST /api/v1/deposit-requests': () => {
          attempts += 1;
          return attempts === 1 ? 'network-error' : { body: request() };
        },
      },
    });
    await form();
    await toReview(user);
    await user.click(sendButton());
    await screen.findByText(/it will not be sent twice/);
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    await user.clear(amountField());
    await user.type(amountField(), '11');
    await toReview(user);
    await user.click(sendButton());
    await screen.findByRole('heading', { level: 2, name: 'Your request was sent' });
    const keys = posts(api).map((call) => call.headers['idempotency-key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('request_exceeds_cap reloads the room and explains', async () => {
    let calls = 0;
    const { user } = renderAsk({
      path: '/plans/7/ask?amount=10000&source=pocket_money',
      api: {
        [OPTIONS]: () => {
          calls += 1;
          return { body: { ...bothSources, max_agorot: calls === 1 ? 16000 : 6000 } };
        },
        'POST /api/v1/deposit-requests': apiError(409, 'request_exceeds_cap'),
      },
    });
    await form();
    expect(screen.getByText(/Room left to ask: .*160\.00/)).toBeInTheDocument();
    await toReview(user);
    await user.click(sendButton());
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(sendButton()).toBeDisabled());
    // The explanation stays although the amount is now over the new room.
    expect(screen.getByText(/more than you can ask for right now/)).toBeInTheDocument();
    // The slip still says what was refused, and what can be asked for now.
    expect(screen.getByText(/100\.00/)).toBeInTheDocument();
    expect(screen.getByText(/You can ask for up to .*60\.00/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    expect(screen.getByText(/more than you can ask for right now/)).toBeInTheDocument();
    expect(screen.getByText(/Room left to ask: .*60\.00/)).toBeInTheDocument();
    expect(screen.getByText(/You can ask for up to .*60\.00/)).toBeInTheDocument();
    await user.clear(amountField());
    await user.type(amountField(), '50');
    expect(screen.queryByText(/more than you can ask for right now/)).toBeNull();
  });

  it('offers the remaining source when the chosen one stops being accepted', async () => {
    let calls = 0;
    const { user } = renderAsk({
      path: '/plans/7/ask?amount=1000&source=pocket_money',
      api: {
        [OPTIONS]: () => {
          calls += 1;
          return { body: { ...bothSources, ...(calls === 1 ? {} : { sources: ['external'] }) } };
        },
        'POST /api/v1/deposit-requests': apiError(409, 'source_not_accepted'),
      },
    });
    await form();
    await toReview(user);
    await user.click(sendButton());
    await waitFor(() => expect(sendButton()).toBeDisabled());
    await user.click(screen.getByRole('button', { name: 'Back to details' }));
    await user.click(screen.getByRole('radio', { name: 'Gift money' }));
    await toReview(user);
    expect(sendButton()).toBeEnabled();
  });

  it('says the plan has ended when the server says so', async () => {
    const { user } = renderAsk({
      path: '/plans/7/ask?amount=1000&source=pocket_money',
      api: { 'POST /api/v1/deposit-requests': apiError(409, 'plan_not_active') },
    });
    await form();
    await toReview(user);
    await user.click(sendButton());
    expect(await screen.findByText('This plan has ended')).toBeInTheDocument();
  });

  it.each([
    ['feature_disabled', 'Asking to deposit is switched off right now.'],
    ['plan_not_active', 'This plan has ended'],
    ['no_source', 'This plan does not take pocket money or gift money, so there is nothing to ask for.'],
  ] as const)(
    'shows the reason instead of the form when the plan cannot be asked for (%s)',
    async (reason, text) => {
      renderAsk({ options: { can_ask: false, reason, sources: [], max_agorot: null } });
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByLabelText('How much to deposit')).toBeNull();
      expect(screen.getByRole('link', { name: 'Back to the plan' })).toHaveAttribute('href', '/plans/7');
    },
  );

  it('every control is at least 44 px tall at phone width', async () => {
    renderAsk({ viewport: 'phone' });
    await form();
    // jsdom computes no layout: each control must carry the ui class whose stylesheet sets the minimum.
    const css = (file: string) => readFileSync(`${import.meta.dirname}/../../ui/${file}`, 'utf8');
    const rule = (sheet: string, name: string) =>
      new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(sheet)?.[1] ?? '';
    const checks: [Element, string, string, RegExp][] = [
      [amountField(), 'MoneyInput/MoneyInput.module.css', 'input', /min-block-size:\s*var\(--target-min\)/],
      [
        screen.getByLabelText('Note for a parent (optional)'),
        'TextArea/TextArea.module.css',
        'textarea',
        /min-block-size:\s*var\(--target-min\)/,
      ],
      [continueButton(), 'Button/Button.module.css', 'button', /min-block-size:\s*var\(--target-min\)/],
      [
        screen.getByRole('radio', { name: 'Pocket money' }),
        'RadioGroup/RadioGroup.module.css',
        'radio',
        /block-size:\s*var\(--target-min\)/,
      ],
    ];
    for (const [element, file, className, pattern] of checks) {
      expect(element.classList.contains(className), `${className} class`).toBe(true);
      expect(rule(css(file), className)).toMatch(pattern);
    }
    const cancel = within(screen.getByRole('main')).getByRole('link', { name: 'Cancel' });
    expect(cancel.classList.contains('button')).toBe(true);
  });
});
