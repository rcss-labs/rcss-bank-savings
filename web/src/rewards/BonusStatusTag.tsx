import type { KidBonusStatus } from '@/lib/api/types';
import { useT } from '@/lib/i18n';
import { Tag, type TagTone } from '@/ui';
import { rewardMessages } from './messages';

export type BonusStatusTagProps = {
  status: KidBonusStatus;
  /** A bonus that was paid and later reversed says so instead of its status. */
  reversed?: boolean;
};

const TONE: Record<Exclude<KidBonusStatus, 'none'>, TagTone> = {
  paid: 'positive',
  waiting: 'warning',
  declined: 'neutral',
};

/** The state of a reward's bonus, always in words; nothing at all when there is no bonus. */
export function BonusStatusTag({ status, reversed = false }: BonusStatusTagProps) {
  const t = useT(rewardMessages);
  if (status === 'none') return null;
  if (reversed) return <Tag tone="neutral">{t('bonus_reversed')}</Tag>;
  return <Tag tone={TONE[status]}>{t(`bonus_${status}`)}</Tag>;
}
