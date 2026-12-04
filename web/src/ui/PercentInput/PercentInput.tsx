import { AdornedNumberInput, type MoneyInputProps } from '../MoneyInput/MoneyInput';

export type PercentInputProps = MoneyInputProps;

/** A rate in percent; reports whole basis points. */
export function PercentInput(props: PercentInputProps) {
  return <AdornedNumberInput {...props} adornment="%" />;
}
