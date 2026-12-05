import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithLang } from '@/test/render';
import { openPlanMessages } from '../parent-open-plan/messages';
import { planTypesMessages } from './messages';
import { TermsFields } from './TermsFields';
import { draftToTerms, EMPTY_TERMS_DRAFT, type TermsDraft } from './termsForm';

let latest: TermsDraft = EMPTY_TERMS_DRAFT;

function Harness({
  disabledFields,
}: {
  disabledFields?: Parameters<typeof TermsFields>[0]['disabledFields'];
}) {
  const [draft, setDraft] = useState(EMPTY_TERMS_DRAFT);
  latest = draft;
  const parsed = draftToTerms(draft);
  const errors = 'errors' in parsed ? parsed.errors : {};
  return (
    <TermsFields
      draft={draft}
      onChange={setDraft}
      errors={errors}
      {...(disabledFields ? { disabledFields } : {})}
    />
  );
}

describe('TermsFields', () => {
  it('reports every edit as a new draft and shows the errors it is given', async () => {
    const user = userEvent.setup();
    renderWithLang(<Harness />, 'en');
    // The empty draft has no regular rate yet.
    expect(screen.getByLabelText('Regular rate (per year)')).toHaveAccessibleDescription(/Enter a value\./);
    await user.type(screen.getByLabelText('Regular rate (per year)'), '4.5');
    expect(latest.base_rate_bp).toBe('4.5');
    expect(screen.getByLabelText('Regular rate (per year)')).not.toHaveAccessibleDescription(/Enter a value/);
  });

  it('does not promise that an empty cap means no limit', () => {
    renderWithLang(<Harness />, 'en');
    expect(screen.getByLabelText('Monthly deposit limit')).toHaveAccessibleDescription(
      'The most that can be deposited each month.',
    );
    expect(screen.getByLabelText('Total deposit limit')).toHaveAccessibleDescription(
      'The most that can be deposited in total.',
    );
    expect(document.body.textContent).not.toMatch(/empty means no limit/i);
  });

  it('leaves the listed fields read-only', () => {
    renderWithLang(
      <Harness disabledFields={['base_rate_bp', 'term_months', 'monthly_cap_agorot', 'withdrawal_rule']} />,
      'en',
    );
    expect(screen.getByLabelText('Regular rate (per year)')).toBeDisabled();
    expect(screen.getByLabelText('Plan length (months)')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'No monthly cap' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Locked/ })).toBeDisabled();
    expect(screen.getByLabelText('Tax on profit')).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'No total cap' })).toBeEnabled();
  });

  it.each(['he', 'en'] as const)(
    'names the kind-of-plan group differently from the open-a-plan type group in %s',
    (lang) => {
      // TermsFields sits under the plan-type choice on the open-a-plan screen; one name for both is unreadable aloud.
      expect(planTypesMessages[lang].kind_legend).not.toBe(openPlanMessages[lang].type_legend);
    },
  );
});
