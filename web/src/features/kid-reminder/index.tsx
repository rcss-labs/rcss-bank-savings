import { paths } from '@/app/paths';
import { useMe } from '@/app/session';
import { getReminder, type Reminder, type RequestSource } from '@/lib/api';
import { useLoad } from '@/lib/async';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Card, LinkButton } from '@/ui';
import styles from './kid-reminder.module.css';
import { kidReminderMessages } from './messages';

type ReminderKey = 'ask_early' | 'ask_soon' | 'ask_last' | 'waiting' | 'plain';

/** The sentence for the reminder's state and urgency; undefined when the state has no card. */
function reminderKey(reminder: Reminder): ReminderKey | undefined {
  if (reminder.state === 'waiting') return 'waiting';
  if (reminder.state === 'plain') return 'plain';
  if (reminder.state === 'ask') {
    if (reminder.urgency === 'last') return 'ask_last';
    if (reminder.urgency === 'soon') return 'ask_soon';
    return 'ask_early';
  }
  return undefined;
}

/** The ask form for an ask or plain reminder, prefilled with the suggested amount when there is one. */
function askFormHref(reminder: Reminder): string | undefined {
  if (reminder.plan_id === null) return undefined;
  if (reminder.state !== 'ask' && reminder.state !== 'plain') return undefined;
  const prefill: { amount?: number; source?: RequestSource } =
    reminder.state === 'plain' ? {} : { amount: reminder.amount_agorot };
  if (reminder.source) prefill.source = reminder.source;
  return paths.kidAsk(reminder.plan_id, prefill);
}

/** The kid's monthly reminder on Home. Only a kid sees it; any failure or a hidden reminder shows nothing. */
export function ReminderCard() {
  const me = useMe();
  return me.role === 'kid' ? <KidReminder kidId={me.id} /> : null;
}

function KidReminder({ kidId }: { kidId: number }) {
  const reminder = useLoad((signal) => getReminder(kidId, signal), [kidId]);
  if (reminder.status !== 'ready' || !reminder.data?.show) return null;
  const key = reminderKey(reminder.data);
  return key ? <ReminderView reminder={reminder.data} messageKey={key} /> : null;
}

function ReminderView({ reminder, messageKey }: { reminder: Reminder; messageKey: ReminderKey }) {
  const t = useT(kidReminderMessages);
  const format = useFormat();
  const isLastChance = messageKey === 'ask_last';

  const text = t(messageKey, {
    amount: format.money(reminder.amount_agorot),
    days: reminder.days_left,
    count: reminder.days_left,
  });

  // The ask form is prefilled in agorot; a plain reminder names no amount.
  const askHref = askFormHref(reminder);

  return (
    <Card
      className={isLastChance ? `${styles.reminder} ${styles.warning}` : styles.reminder}
      data-testid="kid-home-reminder"
    >
      <p className={styles.text}>{text}</p>
      {askHref ? (
        <LinkButton to={askHref} className={styles.action}>
          {t('ask_button')}
        </LinkButton>
      ) : null}
    </Card>
  );
}
