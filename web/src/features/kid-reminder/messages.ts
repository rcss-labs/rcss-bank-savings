import { defineMessages } from '@/lib/i18n';

// The kid's monthly reminder on Home. The warning tone belongs to ask_last only; nothing here is an error.
export const kidReminderMessages = defineMessages({
  he: {
    ask_early: 'נשאר לחסוך {amount} החודש כדי להגיע לחיסכון החודשי שלך.',
    ask_soon: {
      one: 'נשאר יום אחד החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
      two: 'נשארו יומיים החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
      other: 'נשארו {days} ימים החודש — אפשר לבקש {amount} כדי להגיע לחיסכון החודשי שלך.',
    },
    ask_last: 'הזדמנות אחרונה החודש: אפשר לבקש {amount} היום.',
    waiting: 'מחכה להורה: {amount}. זה נספר אחרי שההפקדה נרשמת.',
    plain: 'רוצה לחסוך משהו החודש?',
    ask_button: 'לבקש הפקדה',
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
