import { defineMessages } from '@/lib/i18n';

export const signInMessages = defineMessages({
  he: {
    title: 'כניסה',
    username: 'שם משתמש',
    password: 'סיסמה',
    submit: 'כניסה',
    submitting: 'נכנסים…',
    forgot: 'שכחת את הסיסמה? אפשר לבקש מהורה לאפס אותה.',
    expired: 'ההתחברות הסתיימה. צריך להתחבר שוב כדי להמשיך.',
    locked: 'החשבון ננעל לכמה דקות אחרי כמה ניסיונות כושלים. אפשר לנסות שוב בעוד כמה דקות.',
    art_line: 'בנק החיסכון שהמשפחה מנהלת בבית',
    art_text:
      'ההורים פותחים תוכניות, רושמים הפקדות ומאשרים בקשות. הילדים רואים את היתרה, כמה היא הרוויחה וכמה נשאר עד היעד.',
  },
  en: {
    title: 'Sign in',
    username: 'Username',
    password: 'Password',
    submit: 'Sign in',
    submitting: 'Signing in…',
    forgot: 'Forgot your password? Ask a parent to reset it.',
    expired: 'You were signed out. Sign in to continue.',
    locked:
      'This account is locked for a few minutes after too many failed attempts. Try again in a few minutes.',
    art_line: 'The savings bank our family runs at home',
    art_text:
      'Parents open plans, record deposits and approve requests. Kids see their balance, what it earned and how close their goal is.',
  },
});
