import type { ComponentProps } from 'react';
import { cx } from '../cx';
import styles from './TextInput.module.css';

export type TextInputProps = ComponentProps<'input'>;

export function TextInput({ className, type = 'text', ...rest }: TextInputProps) {
  return <input {...rest} type={type} className={cx(styles.input, className)} />;
}

/** Class for inputs that reuse the text-input look (date, number-like). */
export const inputClassName = styles.input as string;
export const numericClassName = styles.numeric as string;
