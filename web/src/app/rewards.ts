import KidHomeStrip from '@/features/kid-home-strip';
import KidPlanExtras from '@/features/kid-plan-extras';
import { LiabilityBonuses, OverviewAwards, RecordBonusAction } from '@/features/parent-reward-slots';
import { registerSlot } from './slots';

// Imported once from main.tsx: fills the five reserved areas of plan 2's screens.
registerSlot('kid-home-strip', KidHomeStrip);
registerSlot('kid-plan-extras', KidPlanExtras);
registerSlot('parent-overview-extras', OverviewAwards);
registerSlot('parent-liability-extras', LiabilityBonuses);
registerSlot('parent-plan-actions', RecordBonusAction);
