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

function Harness() {
  const [draft, setDraft] = useState(EMPTY_TERMS_DRAFT);
  latest = draft;
  const parsed = draftToTerms(draft);
  const errors = 'errors' in parsed ? parsed.errors : {};
  return <TermsFields draft={draft} onChange={setDraft} errors={errors} />;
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

  it.each([
    { field: 'Monthly deposit limit', noCap: 'No monthly cap' },
    { field: 'Total deposit limit', noCap: 'No total cap' },
  ])('empties the $field when its no-cap box is ticked and unticked', async ({ field, noCap }) => {
    const user = userEvent.setup();
    renderWithLang(<Harness />, 'en');
    // A new draft starts with the box ticked, which disables the field; untick it to type.
    await user.click(screen.getByRole('checkbox', { name: noCap }));
    await user.type(screen.getByLabelText(field), 'abc');
    await user.click(screen.getByRole('checkbox', { name: noCap }));
    expect(screen.getByLabelText(field)).toHaveValue('');
    await user.click(screen.getByRole('checkbox', { name: noCap }));
    expect(screen.getByLabelText(field)).toHaveValue('');
  });

  it.each(['he', 'en'] as const)(
    'names the kind-of-plan group differently from the open-a-plan type group in %s',
    (lang) => {
      // TermsFields sits under the plan-type choice on the open-a-plan screen; one name for both is unreadable aloud.
      expect(planTypesMessages[lang].kind_legend).not.toBe(openPlanMessages[lang].type_legend);
    },
  );
});
