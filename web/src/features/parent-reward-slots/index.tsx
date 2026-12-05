import type { SlotProps } from '@/app/slots';

// Stubs for the three parent slots; a later task replaces each with the real component.

export function OverviewAwards(_props: SlotProps['parent-overview-extras']) {
  return null;
}

export function LiabilityBonuses(_props: SlotProps['parent-liability-extras']) {
  return null;
}

export function RecordBonusAction(_props: SlotProps['parent-plan-actions']) {
  return null;
}
