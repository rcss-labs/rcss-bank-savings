import { type ReactNode, useId } from 'react';
import { CheckIcon } from '../icons';
import styles from './PictureChoice.module.css';

export type PictureOption = { value: string; label: string; picture: ReactNode };

export type PictureChoiceProps = {
  legend: string;
  options: PictureOption[];
  value: string;
  onChange(value: string): void;
  /** Id of a form the radios belong to, when they are rendered outside it. */
  form?: string;
};

/** A grid of tiles, each a picture with its name; the chosen tile gets a tick. */
export function PictureChoice({ legend, options, value, onChange, form }: PictureChoiceProps) {
  const name = useId();
  const legendId = `${name}-legend`;
  return (
    <div className={styles.picker}>
      <div className={styles.legend} id={legendId}>
        {legend}
      </div>
      <div className={styles.grid} role="radiogroup" aria-labelledby={legendId}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label key={option.value} className={styles.choice}>
              <input
                type="radio"
                name={name}
                form={form}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className={styles.radioInput}
              />
              {option.picture}
              <span>{option.label}</span>
              {checked ? (
                <span className={styles.tick}>
                  <CheckIcon />
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </div>
  );
}
