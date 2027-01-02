import { amountText, parseMoney } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Field, MoneyInput, TextInput } from '@/ui';
import { moneyFormMessages } from './messages';
import type { FieldProblem } from './StepFlow';
import styles from './StepFlow.module.css';

export const NOTE_MAX = 500;

export type AmountState = { value: number | null; raw: string };

/** The field-level verdict on a typed amount: unreadable, zero, or above `max`. Nothing is said before anything is typed. */
export function useAmountError(
  amount: AmountState,
  max?: { agorot: number; message: string },
): string | undefined {
  const t = useT(moneyFormMessages);
  if (amount.raw.trim() === '') return undefined;
  if (amount.value === null) return t('amount_invalid');
  if (amount.value === 0) return t('amount_zero');
  if (max && amount.value > max.agorot) return max.message;
  return undefined;
}

export function AmountField({
  id,
  label,
  hint,
  amount,
  onChange,
  error,
}: {
  /** Where the problem list of a money flow sends the focus. */
  id?: string;
  label: string;
  hint?: string;
  amount: AmountState;
  onChange(amount: AmountState): void;
  error: string | undefined;
}) {
  return (
    <Field label={label} {...(hint ? { hint } : {})} {...(error ? { error } : {})}>
      <MoneyInput
        {...(id ? { id } : {})}
        value={amount.value}
        parse={parseMoney}
        toText={amountText}
        onChange={(value, raw) => onChange({ value, raw })}
      />
    </Field>
  );
}

export function NoteField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange(value: string): void;
  /** Replaces the default "Note (optional)". */
  label?: string;
}) {
  const t = useT(moneyFormMessages);
  return (
    <Field label={label ?? t('note_label')}>
      <TextInput value={value} maxLength={NOTE_MAX} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

/** The message under a choice that has no error slot of its own. The problem list announces it. */
export function ChoiceError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className={styles.choiceError}>
      {children}
    </p>
  );
}

/** The problems of a details step, from each field's id and its message, if it has one. */
export function listProblems(byId: Record<string, string | undefined>): FieldProblem[] {
  return Object.entries(byId).flatMap(([id, message]) => (message ? [{ id, message }] : []));
}
