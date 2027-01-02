import { defineMessages } from '@/lib/i18n';

export const app = defineMessages({
  he: {
    app_name: 'הבנק המשפחתי',
    skip_to_content: 'דילוג לתוכן',
    main_navigation: 'ניווט ראשי',
    signed_in_as: 'החשבון המחובר:',
    more: 'עוד',
    nav_home: 'בית',
    nav_overview: 'סקירה',
    nav_plan_types: 'סוגי תוכניות',
    nav_liability: 'התחייבויות',
    nav_people: 'אנשים',
    nav_security: 'אבטחה',
    nav_rewards: 'פרסים',
    nav_account: 'החשבון שלי',
    password_changed: 'הסיסמה הוחלפה.',
    loading: 'טוען…',
    load_failed: 'לא הצלחנו לטעון את זה',
  },
  en: {
    app_name: 'Family Bank',
    skip_to_content: 'Skip to content',
    main_navigation: 'Main',
    signed_in_as: 'Signed in as',
    more: 'More',
    nav_home: 'Home',
    nav_overview: 'Overview',
    nav_plan_types: 'Plan types',
    nav_liability: 'Liability',
    nav_people: 'People',
    nav_security: 'Security',
    nav_rewards: 'Rewards',
    nav_account: 'Account',
    password_changed: 'Your password was changed.',
    loading: 'Loading…',
    load_failed: 'We could not load this',
  },
});

export type AppKey = keyof typeof app.en;
