import { type FormEvent, useEffect, useRef, useState } from 'react';
import { LanguageSwitch } from '@/app/LanguageSwitch';
import { useSession } from '@/app/session';
import { useAction } from '@/lib/async';
import { common, errorMessage, errors, useLanguage, useT } from '@/lib/i18n';
import { Button, Field, Notice, Page, PasswordInput, TextInput } from '@/ui';
import { signInMessages } from './messages';
import styles from './sign-in.module.css';

export default function SignIn() {
  const t = useT(signInMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const { lang, setLang } = useLanguage();
  const { signIn, notice } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<HTMLInputElement>(null);
  const action = useAction(signIn);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await action.run(username.trim(), password);
  };

  // A failed attempt keeps the username and asks for the password again. On success this screen is replaced.
  const failure = action.error;
  useEffect(() => {
    if (!failure) return;
    setPassword('');
    passwordRef.current?.focus();
  }, [failure]);

  return (
    <div className={styles.screen}>
      <div className={styles.language}>
        <LanguageSwitch value={lang} onChange={setLang} />
      </div>
      <Page title={t('title')}>
        <form className={styles.form} onSubmit={submit} noValidate>
          {notice === 'expired' ? <Notice tone="warning">{t('expired')}</Notice> : null}
          {failure ? (
            <Notice tone="error">
              {failure.code === 'account_locked' ? t('locked') : errorMessage(tErrors, failure)}
            </Notice>
          ) : null}
          <Field label={t('username')}>
            <TextInput
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </Field>
          <Field label={t('password')}>
            <PasswordInput
              ref={passwordRef}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              showLabel={tCommon('show_password')}
              hideLabel={tCommon('hide_password')}
            />
          </Field>
          <Button type="submit" pending={action.pending}>
            {action.pending ? t('submitting') : t('submit')}
          </Button>
          <p className={styles.hint}>{t('forgot')}</p>
        </form>
      </Page>
    </div>
  );
}
