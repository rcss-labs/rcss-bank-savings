import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorIcon } from '../icons';
import { TextInput } from '../TextInput/TextInput';
import { Field } from './Field';

describe('Field', () => {
  it('puts the hint after the control', () => {
    render(
      <Field label="Amount" hint="Whole shekels or agorot">
        <TextInput />
      </Field>,
    );
    const control = screen.getByLabelText('Amount');
    const hint = screen.getByText('Whole shekels or agorot');
    expect(control.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the error icon in the error line', () => {
    render(
      <Field label="Amount" error="Too much">
        <TextInput />
      </Field>,
    );
    const { container: iconHost } = render(<ErrorIcon />);
    const expectedPath = iconHost.querySelector('path')?.getAttribute('d');
    expect(screen.getByRole('alert').querySelector('svg path')?.getAttribute('d')).toBe(expectedPath);
  });

  it('links label, hint and error to the control', () => {
    render(
      <Field label="Amount" hint="Whole shekels or agorot" error="Too much">
        <TextInput />
      </Field>,
    );
    const input = screen.getByLabelText('Amount');
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    const ids = describedBy.split(' ');
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[0] ?? '')).toHaveTextContent('Whole shekels or agorot');
    expect(document.getElementById(ids[1] ?? '')).toHaveTextContent('Too much');
  });

  it('marks the control invalid when there is an error', () => {
    render(
      <Field label="Amount" error="Too much">
        <TextInput />
      </Field>,
    );
    expect(screen.getByLabelText('Amount')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Too much');
  });

  it('leaves the control valid and undescribed without hint or error', () => {
    render(
      <Field label="Amount">
        <TextInput />
      </Field>,
    );
    const input = screen.getByLabelText('Amount');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps an id the caller gave the control', () => {
    render(
      <Field label="Amount">
        <TextInput id="mine" />
      </Field>,
    );
    expect(screen.getByLabelText('Amount')).toHaveAttribute('id', 'mine');
  });
});
