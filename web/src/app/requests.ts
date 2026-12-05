import { ReminderCard } from '@/features/kid-reminder';
import { MyRequests, PlanRequests } from '@/features/kid-requests';
import { OverviewRequests, PlanPending } from '@/features/parent-requests';
import { registerSlot } from './slots';

// Imported once from main.tsx: fills the five reserved areas of plan 4's screens.
registerSlot('kid-home-reminder', ReminderCard);
registerSlot('kid-plan-requests', PlanRequests);
registerSlot('kid-rewards-requests', MyRequests);
registerSlot('parent-overview-requests', OverviewRequests);
registerSlot('parent-plan-requests', PlanPending);
