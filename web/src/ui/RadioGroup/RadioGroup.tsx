import { type ComponentProps, useId } from 'react';
import { cx } from '../cx';
import styles from './RadioGroup.module.css';

export type RadioOption = { value: string; label: string; description?: string };

export type RadioGroupProps = Omit<ComponentProps<'div'>, 'onChange' | 'children'> & {
  legend: string;
  options: RadioOption[];
  value: string;
  onChange(value: string): void;
};

/** A bordered choice per option; the label row is the hit area, the description is read after the name. */
export function RadioGroup({ legend, options, value, onChange, className, ...rest }: RadioGroupProps) {
  const name = useId();
  const legendId = `${name}-legend`;
  return (
    <div {...rest} role="radiogroup" aria-labelledby={legendId} className={cx(styles.group, className)}>
      <div id={legendId} className={styles.legend}>
        {legend}
      </div>
      <div className={styles.options}>
        {options.map((option) => {
          const descriptionId = `${name}-${option.value}-description`;
          return (
            <div key={option.value} className={styles.card}>
              <label className={styles.option}>
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={option.value === value}
                  onChange={() => onChange(option.value)}
                  className={styles.radio}
                  {...(option.description ? { 'aria-describedby': descriptionId } : {})}
                />
                <span>{option.label}</span>
              </label>
              {option.description ? (
                <span id={descriptionId} className={styles.description}>
                  {option.description}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
