import { defineMessages } from '@/lib/i18n';

export const accountMessages = defineMessages({
  he: {
    title: 'החשבון שלי',
    details: 'פרטים',
    name: 'שם',
    username: 'שם משתמש',
    role: 'תפקיד',
    role_parent: 'הורה',
    role_kid: 'ילד/ה',
    language_hint: 'השפה נשמרת בחשבון והכיוון של המסך עוקב אחריה.',
    password: 'סיסמה',
    password_hint: 'אפשר לבחור סיסמה חדשה. היא נבדקת מול כללי הסיסמה.',
    change_password: 'החלפת סיסמה',
    sign_out_title: 'יציאה',
    sign_out_hint: 'סיום ההפעלה במכשיר הזה.',
  },
  en: {
    title: 'My account',
    details: 'Details',
    name: 'Name',
    username: 'Username',
    role: 'Role',
    role_parent: 'Parent',
    role_kid: 'Kid',
    language_hint: 'Your language is saved to your account and the screen direction follows it.',
    password: 'Password',
    password_hint: 'Choose a new password. It is checked against the password rules.',
    change_password: 'Change password',
    sign_out_title: 'Sign out',
    sign_out_hint: 'End the session on this device.',
  },
});
