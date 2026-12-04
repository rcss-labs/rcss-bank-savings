import { defineMessages } from '@/lib/i18n';

export const notFoundMessages = defineMessages({
  he: {
    title: 'לא מצאנו את זה',
    body: 'הדף או התוכנית לא קיימים, או שהם לא שלך.',
    back_kid: 'חזרה לבית',
    back_parent: 'חזרה לסקירה',
    back_signed_out: 'לכניסה',
  },
  en: {
    title: "We can't find that",
    body: 'That page or plan does not exist, or it is not yours.',
    back_kid: 'Back to Home',
    back_parent: 'Back to Overview',
    back_signed_out: 'To sign in',
  },
});
