import { defineMessages } from '@/lib/i18n';

// The kid's monthly reminder on Home. The warning tone belongs to ask_last only; nothing here is an error.
export const kidReminderMessages = defineMessages({
  he: {
    ask_early: 'חסכו עוד {amount} החודש כדי להגיע לחיסכון החודשי שלכם.',
    ask_soon: {
      one: 'נשאר יום אחד החודש — בקשו {amount} כדי להגיע לחיסכון החודשי שלכם.',
      two: 'נשארו יומיים החודש — בקשו {amount} כדי להגיע לחיסכון החודשי שלכם.',
      other: 'נשארו {days} ימים החודש — בקשו {amount} כדי להגיע לחיסכון החודשי שלכם.',
    },
    ask_last: 'הזדמנות אחרונה החודש: בקשו {amount} היום.',
    waiting: 'ממתין להורה: {amount}. זה ייספר ברגע שיופקד.',
    plain: 'רוצים לחסוך משהו החודש?',
    ask_button: 'בקשו להפקיד',
  },
  en: {
    ask_early: 'Save {amount} more this month to reach your monthly saving.',
    ask_soon: {
      one: '{days} day left this month — ask for {amount} to reach your monthly saving.',
      other: '{days} days left this month — ask for {amount} to reach your monthly saving.',
    },
    ask_last: 'Last chance this month: ask for {amount} today.',
    waiting: "Waiting for a parent: {amount}. It counts once it's deposited.",
    plain: 'Want to save something this month?',
    ask_button: 'Ask to deposit',
  },
});
