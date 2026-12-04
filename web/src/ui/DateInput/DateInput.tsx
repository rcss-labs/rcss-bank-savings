import type { ComponentProps } from 'react';
import { cx } from '../cx';
import { inputClassName } from '../TextInput/TextInput';

export type DateInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'min' | 'max'> & {
  /** yyyy-mm-dd, or an empty string. */
  value: string;
  min?: string;
  max?: string;
  onChange(value: string): void;
};

/** The native date picker: yyyy-mm-dd on the wire, the platform's own display for the person. */
export function DateInput({ value, min, max, onChange, className, ...rest }: DateInputProps) {
  return (
    <input
      {...rest}
      type="date"
      value={value}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      onChange={(event) => onChange(event.target.value)}
      className={cx(inputClassName, className)}
    />
  );
}
