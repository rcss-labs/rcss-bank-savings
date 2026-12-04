import { useId } from 'react';
import styles from './RadioGroup.module.css';

export type RadioOption = { value: string; label: string; description?: string };

export type RadioGroupProps = {
  legend: string;
  options: RadioOption[];
  value: string;
  onChange(value: string): void;
  className?: string;
};

/** A bordered choice per option; the whole card is the hit area. */
export function RadioGroup({ legend, options, value, onChange, className }: RadioGroupProps) {
  const name = useId();
  const legendId = `${name}-legend`;
  return (
    <div
      role="radiogroup"
      aria-labelledby={legendId}
      className={className ? `${styles.group} ${className}` : styles.group}
    >
      <div id={legendId} className={styles.legend}>
        {legend}
      </div>
      <div className={styles.options}>
        {options.map((option) => (
          <label key={option.value} className={styles.option}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className={styles.radio}
            />
            <span>
              <span>{option.label}</span>
              {option.description ? <span className={styles.description}>{option.description}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
