import { type ComponentProps, useEffect, useState } from 'react';
import { cx } from '../cx';
import styles from './MoneyInput.module.css';

type AdornedNumberInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  /** Whole minor units (agorot or basis points), or null when empty or unreadable. */
  value: number | null;
  onChange(value: number | null, raw: string): void;
  /** Injected so ui/ does not depend on lib/format. */
  parse: (raw: string) => number | null;
  /** Injected for the same reason: the text a whole value is shown as, by string work. */
  toText: (minorUnits: number) => string;
  adornment: string;
};

/** Keeps the typed text as typed and reports what the parser makes of it. */
export function AdornedNumberInput({
  value,
  onChange,
  parse,
  toText,
  adornment,
  className,
  ...rest
}: AdornedNumberInputProps) {
  const [raw, setRaw] = useState(() => (value === null ? '' : toText(value)));

  // A value that changed from outside (a reset, a loaded record) replaces the text; our own echo does not.
  useEffect(() => {
    setRaw((current) => (parse(current) === value ? current : value === null ? '' : toText(value)));
  }, [value, parse, toText]);

  return (
    <div className={styles.wrap}>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={raw}
        className={cx(styles.input, className)}
        onChange={(event) => {
          setRaw(event.target.value);
          onChange(parse(event.target.value), event.target.value);
        }}
      />
      <span className={styles.adornment} aria-hidden="true">
        {adornment}
      </span>
    </div>
  );
}

export type MoneyInputProps = Omit<AdornedNumberInputProps, 'adornment'>;

/** An amount in shekels; reports whole agorot. */
export function MoneyInput(props: MoneyInputProps) {
  return <AdornedNumberInput {...props} adornment="₪" />;
}
