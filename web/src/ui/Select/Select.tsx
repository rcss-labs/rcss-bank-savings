import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './Select.module.css';

export type SelectOption = { value: string; label: string };

export type SelectProps = Omit<ComponentProps<'select'>, 'children'> & { options: SelectOption[] };

/** The native select: the platform picker is the most accessible one on phones. */
export function Select({ options, className, ...rest }: SelectProps) {
  return (
    <select {...rest} className={cx(styles.select, className)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
