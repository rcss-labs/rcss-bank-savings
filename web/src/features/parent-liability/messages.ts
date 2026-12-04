import { defineMessages } from '@/lib/i18n';

export const liabilityMessages = defineMessages({
  he: {
    title: 'התחייבויות',
    subtitle: 'מה הבנק חייב היום ומה יהיה חייב בסוף כל תוכנית',
    owed_today: 'חוב היום',
    at_end_no_deposits: 'בסוף כל התוכניות, בלי הפקדות נוספות',
    at_end_with_deposits: 'בסוף כל התוכניות, עם הפקדות חודשיות',
    before_tax: 'לפני מס',
    after_tax: 'אחרי מס',
    explain:
      'המקרה הראשון מניח שלא תהיינה הפקדות נוספות. המקרה השני מניח הפקדה עד התקרה החודשית של כל תוכנית בכל חודש, מוגבלת בתקרה הכוללת שלה. המס נשאר בבנק, לכן הסכומים אחרי מס הם מה שהבנק היה משלם.',
    no_cap_warning:
      'לפחות לתוכנית אחת אין תקרה חודשית, ולכן הסכום "עם הפקדות חודשיות" הוא הנחה ולא מגבלה. בלי תקרה חודשית מניחים את דמי הכיס של הילד, אם התוכנית מקבלת דמי כיס, ואחרת לא מניחים הפקדה.',
    by_plan: 'לפי תוכנית',
    kid: 'ילד',
    plan: 'תוכנית',
    owed_today_col: 'היום',
    end_no_deposits_col: 'בסוף בלי הפקדות',
    end_with_deposits_col: 'בסוף עם הפקדות',
    note: 'הערה',
    no_monthly_cap: 'ללא תקרה חודשית',
    empty_title: 'אין תוכניות עדיין',
    empty_hint: 'כשייפתחו תוכניות לילדים, הן יופיעו כאן.',
  },
  en: {
    title: 'Liability',
    subtitle: 'What the bank owes today and will owe when each plan ends',
    owed_today: 'Owed today',
    at_end_no_deposits: 'When every plan ends, no more deposits',
    at_end_with_deposits: 'When every plan ends, monthly deposits continue',
    before_tax: 'Before tax',
    after_tax: 'After tax',
    explain:
      "The first case assumes no more deposits. The second case assumes a deposit up to each plan's monthly cap every month, limited by its total cap. Tax stays with the bank, so the after-tax figures are what it would pay out.",
    no_cap_warning:
      'At least one plan has no monthly cap, so the "monthly deposits continue" figure is an assumption, not a limit. Without a monthly cap, the kid\'s pocket money is assumed if the plan accepts it; otherwise no deposit is assumed.',
    by_plan: 'By plan',
    kid: 'Kid',
    plan: 'Plan',
    owed_today_col: 'Today',
    end_no_deposits_col: 'End without deposits',
    end_with_deposits_col: 'End with deposits',
    note: 'Note',
    no_monthly_cap: 'No monthly cap',
    empty_title: 'No plans yet',
    empty_hint: 'Plans opened for kids appear here.',
  },
});
