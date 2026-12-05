import { defineMessages } from '@/lib/i18n';

export const bonusFormMessages = defineMessages({
  he: {
    title: 'רישום בונוס',
    amount: 'סכום (₪)',
    note_label: 'הערה (לא חובה)',
    note_hint: 'הילד רואה את ההערה ליד התנועה. עד 500 תווים.',
    recorded_today: 'נרשם היום, {date}',
    notice_title: 'בונוס הוא כסף מהבנק',
    notice:
      'בונוס הוא כסף מהבנק. הוא נחשב רווח וחייב במס כשמוציאים אותו, ולא נספר במינימום החודשי, ברצפים, באתגרים או בתקרות ההפקדה. בונוס שנרשם ביד משולם מיד ונספר במגבלת הבונוס החודשית של {kid}.',
    notice_unnamed_kid: 'הילד',
    preview_empty: 'אחרי שמקלידים סכום תופיע כאן היתרה החדשה.',
    balance_today: 'יתרה היום',
    bonus: 'בונוס',
    new_balance: 'יתרה חדשה',
    confirm: 'אישור הבונוס',
    done: 'נרשם בונוס של {amount}.',
    plan_not_active: 'אפשר לרשום בונוס רק לתוכנית פעילה.',
  },
  en: {
    title: 'Record a bonus',
    amount: 'Amount (₪)',
    note_label: 'Note (optional)',
    note_hint: 'The kid sees this on the entry. Up to 500 characters.',
    recorded_today: 'Recorded today, {date}',
    notice_title: 'A bonus is money from the bank',
    notice:
      'A bonus is money from the bank. It counts as profit and is taxed when taken out, and it does not count toward the monthly minimum, streaks, challenges or deposit limits. A bonus recorded by hand is paid at once and counts toward the monthly bonus limit of {kid}.',
    notice_unnamed_kid: 'the kid',
    preview_empty: 'Type an amount to see the new balance here.',
    balance_today: 'Balance today',
    bonus: 'Bonus',
    new_balance: 'New balance',
    confirm: 'Confirm bonus',
    done: 'Recorded a bonus of {amount}.',
    plan_not_active: 'A bonus can be recorded only on an active plan.',
  },
});
