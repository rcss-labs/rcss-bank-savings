import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithLang } from '@/test/render';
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
  return (
    <TermsFields
      draft={draft}
      onChange={setDraft}
      errors={'errors' in draftToTerms(draft) ? (draftToTerms(draft) as { errors: never }).errors : {}}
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
});
