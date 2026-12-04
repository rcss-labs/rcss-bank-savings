import { type ComponentProps, useState } from 'react';
import { cx } from '../cx';
import { TextInput } from '../TextInput/TextInput';
import styles from './PasswordInput.module.css';

export type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Button text while the password is hidden, for example "Show password". */
  showLabel: string;
  /** Button text while the password is visible. */
  hideLabel: string;
};

export function PasswordInput({ showLabel, hideLabel, className, ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.wrap}>
      <TextInput {...rest} type={visible ? 'text' : 'password'} className={cx(styles.input, className)} />
      <button type="button" className={styles.toggle} onClick={() => setVisible((current) => !current)}>
        {visible ? hideLabel : showLabel}
      </button>
    </div>
  );
}
