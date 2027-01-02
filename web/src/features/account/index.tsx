import { LanguageSwitch } from '@/app/LanguageSwitch';
import { paths } from '@/app/paths';
import { useMe, useSession } from '@/app/session';
import { type ApiError, setOwnLanguage } from '@/lib/api';
import { useAction } from '@/lib/async';
import { common, errorMessage, errors, type Lang, useLanguage, useT } from '@/lib/i18n';
import { Button, DefinitionList, LinkButton, Notice, Page, UserText } from '@/ui';
import styles from './account.module.css';
import { accountMessages } from './messages';

export default function Account() {
  const t = useT(accountMessages);
  const tCommon = useT(common);
  const tErrors = useT(errors);
  const me = useMe();
  const { signOut } = useSession();
  const { lang, setLang } = useLanguage();

  // The screen flips at once; if the server cannot save it, flip back and say so.
  const saveLanguage = useAction(async (next: Lang) => {
    const previous = lang;
    setLang(next);
    try {
      await setOwnLanguage(next);
    } catch (error) {
      setLang(previous);
      throw error;
    }
  });
  const leave = useAction(signOut);

  const failure: ApiError | undefined = saveLanguage.error ?? leave.error;

  return (
    <Page title={t('title')}>
      {failure ? (
        <Notice tone="error" className={styles.notice}>
          {errorMessage(tErrors, failure)}
        </Notice>
      ) : null}
      <div className={styles.column}>
        <section className={styles.section}>
          <h2>{t('details')}</h2>
          <DefinitionList
            items={[
              { term: t('name'), description: <UserText>{me.display_name}</UserText> },
              { term: t('username'), description: <bdi dir="ltr">{me.username}</bdi> },
              { term: t('role'), description: me.role === 'parent' ? t('role_parent') : t('role_kid') },
            ]}
          />
        </section>
        <section className={styles.section}>
          <h2>{tCommon('language')}</h2>
          <p className={styles.hint}>{t('language_hint')}</p>
          <LanguageSwitch value={lang} onChange={(next) => void saveLanguage.run(next)} />
        </section>
        <section className={styles.section}>
          <h2>{t('password')}</h2>
          <p className={styles.hint}>{t('password_hint')}</p>
          <div>
            <LinkButton to={paths.changePassword()} variant="secondary">
              {t('change_password')}
            </LinkButton>
          </div>
        </section>
        <section className={styles.section}>
          <h2>{t('sign_out_title')}</h2>
          <p className={styles.hint}>{t('sign_out_hint')}</p>
          <div>
            <Button variant="secondary" pending={leave.pending} onClick={() => void leave.run()}>
              {tCommon('sign_out')}
            </Button>
          </div>
        </section>
      </div>
    </Page>
  );
}
