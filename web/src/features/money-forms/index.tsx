import { UnderConstruction } from '@/app/UnderConstruction';

export { DepositForm } from './DepositForm';
export { WithdrawalForm } from './WithdrawalForm';

export function PayoutForm() {
  return <UnderConstruction title="title_payout" />;
}

export function RolloverForm() {
  return <UnderConstruction title="title_rollover" />;
}

export function ReversalForm() {
  return <UnderConstruction title="title_reversal" />;
}
